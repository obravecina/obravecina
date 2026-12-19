import { describe, expect, it } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  IdentidadEnMemoria,
  ProveedorClavesEnMemoria,
  RegistroCronEnMemoria,
  RelojFijo,
  RepositorioCapturasEnMemoria,
  RepositorioDetectoresEnMemoria,
  RepositorioGruposEnMemoria,
  RepositorioHuellasEnMemoria,
  RepositorioOpinionesEnMemoria,
  RepositorioPaginaPublicaEnMemoria,
  RepositorioPuntosEnMemoria,
  RepositorioReducidasEnMemoria,
  RepositorioResultadosEnMemoria,
  RepositorioTemasEnMemoria,
  crearOrigenPedidoLocal,
} from '@obravecina/adapters-local';
import type { RepositorioPanel } from '@obravecina/ports';
import { crearApp } from './app.js';
import { opcionesDeArranque } from './arranque.js';
import type { Contenedor } from './contenedor.js';
import { ReductorImagenesFalso } from './publica/reductor-sharp.js';

/** 007 T038, D-104, D-96: el arranque monta la página pública solo si el contenedor la ofrece. */
const SECRETO = 'secreto-de-prueba-no-real-0123456789abcdef';
const AHORA = new Date('2026-12-19T15:00:00Z');

function contenedor(conPublica: boolean): Contenedor {
  const paginaPublica = new RepositorioPaginaPublicaEnMemoria();
  const reducidas = new RepositorioReducidasEnMemoria();
  const reductor = new ReductorImagenesFalso();
  const reloj = new RelojFijo(AHORA);
  const datos = { reiniciarDemostracion: async () => 0 } as unknown as RepositorioPanel;
  const base = {
    eleccion: { nube: 'aws', datos: 'amplify', ia: 'bedrock' },
    identidad: () => new IdentidadEnMemoria({ ahora: () => AHORA, duracionSesionSegundos: 43_200 }),
    repositorioPanel: () => datos,
    repositorioPuntos: () => new RepositorioPuntosEnMemoria(),
    repositorioCapturas: () => new RepositorioCapturasEnMemoria(),
    repositorioDetectores: () => new RepositorioDetectoresEnMemoria(),
    repositorioTemas: () => new RepositorioTemasEnMemoria(),
    repositorioOpiniones: () => new RepositorioOpinionesEnMemoria(),
    repositorioResultados: () =>
      new RepositorioResultadosEnMemoria(new RepositorioOpinionesEnMemoria(), [], [], reloj),
    repositorioHuellas: () => new RepositorioHuellasEnMemoria(),
    repositorioGrupos: () => new RepositorioGruposEnMemoria(),
    origenPedido: () => crearOrigenPedidoLocal(),
    proveedorClaves: () => new ProveedorClavesEnMemoria(),
    registroCron: () => new RegistroCronEnMemoria(),
    almacenFotos: () => new AlmacenFotosEnMemoria(),
    llm: () => {
      throw new Error('sin IA en esta prueba');
    },
    reloj: () => reloj,
  };
  return (conPublica
    ? {
        ...base,
        repositorioPaginaPublica: () => paginaPublica,
        repositorioReducidas: () => reducidas,
        reductorImagenes: () => reductor,
      }
    : base) as unknown as Contenedor;
}

const ENTORNO = { OBRAVECINA_NUBE: 'aws', CRON_SECRET: SECRETO };

describe('T038 arranque con la página pública (D-104, D-96)', () => {
  it('con los repositorios: v1 y panel los reciben y las rutas públicas existen', async () => {
    const c = contenedor(true);
    const { opciones } = opcionesDeArranque(ENTORNO, () => c);
    expect(opciones.v1?.paginaPublica).toBeDefined();
    expect(opciones.v1?.reducidas).toBeDefined();
    expect(opciones.v1?.reductor).toBeDefined();
    expect(opciones.panel?.paginaPublica).toBe(opciones.v1?.paginaPublica);
    expect(opciones.panel?.reducidas).toBe(opciones.v1?.reducidas);
    expect(opciones.panel?.reductor).toBe(opciones.v1?.reductor);

    const app = crearApp(opciones);
    const obra = await app.request('/api/v1/publica/obras/DEMO-0001?lang=es');
    expect(obra.status).toBe(404);
    expect(await obra.json()).toMatchObject({ codigo: 'obra_no_encontrada' });
    const imagen = await app.request(`/api/v1/publica/imagenes/${'A'.repeat(22)}-480.webp`);
    expect(imagen.status).toBe(404);

    const cron = await app.request('/api/cron', {
      method: 'POST',
      headers: { 'X-Cron-Secret': SECRETO },
    });
    const { tareas } = (await cron.json()) as { tareas: { tarea: string }[] };
    expect(tareas.map((t) => t.tarea)).toContain('reducidas');
  });

  it('sin los repositorios: no hay rutas públicas ni tarea reducidas y la API sigue igual', async () => {
    const { opciones } = opcionesDeArranque(ENTORNO, () => contenedor(false));
    expect(opciones.v1?.paginaPublica).toBeUndefined();
    expect(opciones.v1?.reducidas).toBeUndefined();
    expect(opciones.panel?.paginaPublica).toBeUndefined();
    expect(opciones.panel?.reductor).toBeUndefined();

    const app = crearApp(opciones);
    const obra = await app.request('/api/v1/publica/obras/DEMO-0001?lang=es');
    expect(obra.status).toBe(404);
    expect(await obra.json()).toMatchObject({ codigo: 'no_encontrado' });
    expect((await app.request('/api/salud')).status).toBe(200);
    const cron = await app.request('/api/cron', {
      method: 'POST',
      headers: { 'X-Cron-Secret': SECRETO },
    });
    const { tareas } = (await cron.json()) as { tareas: { tarea: string }[] };
    expect(tareas.map((t) => t.tarea)).not.toContain('reducidas');
  });
});

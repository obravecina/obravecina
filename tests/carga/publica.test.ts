import { describe, expect, it } from 'vitest';
import {
  RelojFijo,
  RepositorioPaginaPublicaEnMemoria,
} from '../../packages/adapters-local/src/index.js';
import { regenerarInstantanea } from '../../server/src/publica/regenerar.js';
import { crearApp } from '../../server/src/app.js';

/**
 * T059 (SC-002, FR-009): 10 000 pedidos a `GET /publica/obras/DEMO-0001` en una hora simulada.
 * La ruta nunca llama a un puerto de fuente oficial (la 008 todavía no crea ese puerto: el doble de
 * dependencias solo tiene los repositorios de la 007 y un centinela que lanza si se toca algo más),
 * el repositorio recibe como mucho una lectura por pedido y no regenera si no hay cambios.
 */
const PEDIDOS = 10_000;
const HORA_MS = 3_600_000;
const OBRA = '00000000-0000-4000-8000-000000000100';

function centinela<T extends object>(nombre: string): T {
  return new Proxy({} as T, {
    get(_, propiedad) {
      throw new Error(`La ruta pública tocó ${nombre}.${String(propiedad)}`);
    },
  });
}

describe('T059 carga de la ruta pública (SC-002, FR-009)', () => {
  it('10 000 pedidos en una hora: sin fuentes oficiales, una lectura por pedido y sin regenerar', async () => {
    const reloj = new RelojFijo(new Date('2026-12-19T15:00:00Z'));
    const paginaPublica = new RepositorioPaginaPublicaEnMemoria();
    paginaPublica.sembrarObra(OBRA, 'DEMO-0001', 'activa', {
      obra: { cui: 'DEMO-0001', nombre: 'Obra', estado: 'activa', municipalidad: 'Muni' },
      ficha: null,
      resultados: {
        obra: { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null },
        puntos: {},
      },
      temas: [],
      puntos: [],
      fotos: [],
      respuestas: [],
      preguntasFrecuentes: [],
    });
    await regenerarInstantanea({ paginaPublica, reloj }, OBRA);
    let regeneraciones = 0;
    const original = paginaPublica.entradaInstantanea.bind(paginaPublica);
    paginaPublica.entradaInstantanea = async (id) => {
      regeneraciones++;
      return original(id);
    };
    const lecturasAntes = paginaPublica.lecturas;

    const app = crearApp({
      v1: {
        // Cualquier otro puerto (fichas oficiales, casos, opiniones…) es un centinela.
        puntos: centinela('puntos'),
        capturas: centinela('capturas'),
        claves: centinela('claves'),
        almacen: centinela('almacen'),
        reloj,
        paginaPublica,
        // Solo monta las rutas; la de la obra no lo toca (sirve imágenes, no la página).
        reducidas: centinela('reducidas'),
      },
    });

    const paso = HORA_MS / PEDIDOS;
    let ok = 0;
    for (let i = 0; i < PEDIDOS; i++) {
      const r = await app.request('/api/v1/publica/obras/DEMO-0001?lang=es');
      if (r.status === 200) ok++;
      reloj.avanzar(paso);
    }
    expect(ok).toBe(PEDIDOS);
    expect(paginaPublica.lecturas - lecturasAntes).toBeLessThanOrEqual(PEDIDOS);
    expect(regeneraciones).toBe(0);
  }, 60_000);
});

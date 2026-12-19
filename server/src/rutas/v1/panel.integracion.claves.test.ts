import { randomInt, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  crearMemoriaWebhooks,
  crearOrigenPedidoLocal,
  IdentidadEnMemoria,
  ProveedorClavesEnMemoria,
  RelojFijo,
  RepositorioCapturasEnMemoria,
  RepositorioPuntosEnMemoria,
} from '@obravecina/adapters-local';
import type {
  ActividadPanel,
  EntradaAuditoriaNueva,
  PerfilPanel,
  RepositorioPanel,
} from '@obravecina/ports';
import { crearApp } from '../../app.js';
import { MUNICIPALIDAD_ID } from './prueba-apoyo.js';
import { perfil } from './prueba-panel-casos.js';

/**
 * 008 T066: gestión de claves de la API en el panel. FR-021 (rotar y revocar desde el panel),
 * FR-023 (alcances), FR-025 (la clave sale una vez; queda en la auditoría).
 */

const AHORA = new Date('2026-12-19T15:00:00Z');
const OBRA = {
  nombre: 'Parque de demostración',
  descripcion: 'Mejoramiento del parque de ejemplo con veredas y juegos.',
  ejecutor: 'Consorcio Ejemplo S. A. (demostración)',
  monto: { valor: 1250000, moneda: 'PEN' },
  plazo: { inicio: '2026-03-01', fin: '2027-02-28' },
  avance_pct: 42.5,
  estado: 'activa',
  area: {
    type: 'Polygon',
    coordinates: [
      [
        [-77.031, -12.0995],
        [-77.029, -12.0995],
        [-77.029, -12.1015],
        [-77.031, -12.1015],
        [-77.031, -12.0995],
      ],
    ],
  },
};

interface ClaveVista {
  id: string;
  nombre: string;
  prefijo: string;
  alcances: string[];
  estado: string;
  clave?: string;
}

function montar() {
  const reloj = new RelojFijo(AHORA);
  const memoria = crearMemoriaWebhooks({ reloj });
  const identidad = new IdentidadEnMemoria({ ahora: () => AHORA, duracionSesionSegundos: 43200 });
  const perfiles = new Map<string, PerfilPanel>([
    ['admin', perfil('admin', 'administracion')],
    ['mod', perfil('mod', 'moderacion')],
    ['lect', perfil('lect', 'lectura')],
    ['demo', { ...perfil('demo', 'administracion'), cuentaDemo: true, municipioDemo: true }],
  ]);
  const contrasena = randomUUID();
  const codigos = new Map<string, string>();
  for (const id of perfiles.keys()) {
    const codigo = String(randomInt(100000, 1000000));
    codigos.set(id, codigo);
    identidad.registrar({
      id,
      correo: `${id}@example.test`,
      nombre: id,
      contrasena,
      ...(id === 'demo' ? { demostracion: true } : { codigo }),
    });
  }
  const actividad = new Map<string, ActividadPanel>();
  const auditoria: EntradaAuditoriaNueva[] = [];
  const datos = {
    perfil: async (id: string) => perfiles.get(id) ?? null,
    actividad: async (id: string) => actividad.get(id) ?? null,
    registrar: async (id: string, valor: ActividadPanel) => void actividad.set(id, valor),
    activar: async () => {},
    auditar: async (e: EntradaAuditoriaNueva) => void auditoria.push(e),
  } as unknown as RepositorioPanel;

  // Cuenta las llamadas a `desactivarDeClave` sin cambiar lo que hace.
  const desactivadas: string[] = [];
  const original = memoria.webhooks.desactivarDeClave.bind(memoria.webhooks);
  memoria.webhooks.desactivarDeClave = async (id) => {
    desactivadas.push(id);
    return original(id);
  };

  const app = crearApp({
    panel: { identidad, reloj, datos, clavesApi: memoria.claves, webhooks: memoria.webhooks },
    v1: {
      puntos: new RepositorioPuntosEnMemoria([]),
      capturas: new RepositorioCapturasEnMemoria(),
      claves: new ProveedorClavesEnMemoria(),
      almacen: new AlmacenFotosEnMemoria(),
      reloj,
      origen: crearOrigenPedidoLocal(),
      clavesApi: memoria.claves,
      obrasApi: memoria.obras,
      contadorLimites: memoria.contadores,
    },
  });
  async function cookieDe(id: string) {
    // La demostración entra con su botón, sin credenciales.
    const r =
      id === 'demo'
        ? await app.request('/api/v1/panel/sesion/demostracion', { method: 'POST' })
        : await app.request('/api/v1/panel/sesion', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              correo: `${id}@example.test`,
              contrasena,
              codigo: codigos.get(id),
            }),
          });
    expect(r.status).toBe(200);
    return (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  }
  async function enviar(id: string, ruta: string, cuerpo?: unknown, metodo = 'POST') {
    const cookie = await cookieDe(id);
    return app.request(`/api/v1/panel/integracion/claves${ruta}`, {
      method: metodo,
      headers: { cookie, 'content-type': 'application/json' },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
    });
  }
  const listar = async (id = 'admin') =>
    (await (await enviar(id, '', undefined, 'GET')).json()) as ClaveVista[];
  const crear = async (id = 'admin', alcances = ['obras:escribir']) => {
    const r = await enviar(id, '', { nombre: 'Sistema de obras', alcances });
    return { r, vista: (await r.json()) as ClaveVista };
  };
  const putObra = (clave: string, cui: string) =>
    app.request(`/api/v1/obras/${cui}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(OBRA),
    });
  return { memoria, auditoria, desactivadas, enviar, listar, crear, putObra };
}

describe('claves de la API en el panel (T066)', () => {
  it('FR-023, FR-025: administración crea una clave con los alcances elegidos y la recibe una vez', async () => {
    const m = montar();
    const { r, vista } = await m.crear('admin', ['obras:escribir', 'webhooks:suscribir']);
    expect(r.status).toBe(201);
    expect(vista.clave).toMatch(/^ovk_prod_/);
    expect(vista.alcances).toEqual(['obras:escribir', 'webhooks:suscribir']);
    // La lista solo trae el prefijo, nunca la clave ni su hash.
    const texto = await (await m.enviar('admin', '', undefined, 'GET')).text();
    expect(texto).toContain(vista.prefijo);
    expect(texto).not.toContain(vista.clave as string);
    expect(texto).not.toMatch(/hash/i);
    const [fila] = JSON.parse(texto) as ClaveVista[];
    expect(fila).toMatchObject({ id: vista.id, nombre: 'Sistema de obras', estado: 'activa' });
    expect(fila).not.toHaveProperty('clave');
  });

  it('FR-021: rotar crea otra con los mismos alcances, revoca la anterior y devuelve la nueva una vez', async () => {
    const m = montar();
    const { vista } = await m.crear('admin', ['webhooks:suscribir']);
    const r = await m.enviar('admin', `/${vista.id}/rotar`);
    expect(r.status).toBe(200);
    const nueva = (await r.json()) as ClaveVista;
    expect(nueva.clave).toBeDefined();
    expect(nueva.clave).not.toBe(vista.clave);
    expect(nueva.alcances).toEqual(['webhooks:suscribir']);
    const lista = await m.listar();
    expect(lista.find((k) => k.id === vista.id)?.estado).toBe('revocada');
    expect(lista.find((k) => k.id === nueva.id)?.estado).toBe('activa');
    expect(lista.every((k) => !('clave' in k))).toBe(true);
    // Rotar una clave que ya está revocada no existe.
    expect((await m.enviar('admin', `/${vista.id}/rotar`)).status).toBe(404);
  });

  it('FR-021, SC-008: revocar deja de funcionar en el siguiente PUT', async () => {
    const m = montar();
    const { vista } = await m.crear('admin');
    const clave = vista.clave as string;
    // Una clave real alcanza CUI del país: aún no existe y la ruta la deja crear.
    expect((await m.putObra(clave, '1234567')).status).toBe(201);
    expect((await m.enviar('admin', `/${vista.id}/revocar`)).status).toBe(204);
    const despues = await m.putObra(clave, '1234567');
    expect(despues.status).toBe(401);
    expect(((await despues.json()) as { codigo: string }).codigo).toBe('clave_revocada');
    expect((await m.enviar('admin', `/${vista.id}/revocar`)).status).toBe(404);
  });

  it('FR-025: la auditoría guarda clave_api.creada, clave_api.rotada y clave_api.revocada', async () => {
    const m = montar();
    const { vista } = await m.crear();
    const rotada = (await (await m.enviar('admin', `/${vista.id}/rotar`)).json()) as ClaveVista;
    await m.enviar('admin', `/${rotada.id}/revocar`);
    expect(m.auditoria.map((a) => a.accion)).toEqual([
      'clave_api.creada',
      'clave_api.rotada',
      'clave_api.revocada',
    ]);
    expect(m.auditoria.every((a) => a.municipalidad_id === MUNICIPALIDAD_ID)).toBe(true);
    // Nunca la clave en claro.
    const todo = JSON.stringify(m.auditoria);
    expect(todo).not.toContain(vista.clave as string);
    expect(todo).not.toContain(rotada.clave as string);
  });

  it('FR-021: revocar desactiva las suscripciones que creó la clave', async () => {
    const m = montar();
    const { vista } = await m.crear('admin', ['webhooks:suscribir']);
    expect((await m.enviar('admin', `/${vista.id}/revocar`)).status).toBe(204);
    expect(m.desactivadas).toEqual([vista.id]);
  });

  it('FR-023: otro rol da 403 en las cuatro rutas', async () => {
    const m = montar();
    const { vista } = await m.crear();
    for (const rol of ['mod', 'lect']) {
      expect((await m.enviar(rol, '', undefined, 'GET')).status).toBe(403);
      expect((await m.enviar(rol, '', { nombre: 'x', alcances: ['obras:escribir'] })).status).toBe(
        403,
      );
      expect((await m.enviar(rol, `/${vista.id}/rotar`)).status).toBe(403);
      expect((await m.enviar(rol, `/${vista.id}/revocar`)).status).toBe(403);
    }
    expect((await m.listar()).every((k) => k.estado === 'activa')).toBe(true);
  });

  it('un nombre vacío o un alcance desconocido da 422 y no crea nada', async () => {
    const m = montar();
    const malo = (cuerpo: unknown) => m.enviar('admin', '', cuerpo);
    expect((await malo({ nombre: ' ', alcances: ['obras:escribir'] })).status).toBe(422);
    expect((await malo({ nombre: 'a', alcances: ['todo'] })).status).toBe(422);
    expect((await malo({ nombre: 'a', alcances: [] })).status).toBe(422);
    expect(await m.memoria.claves.listar(MUNICIPALIDAD_ID)).toHaveLength(0);
  });

  it('la demostración crea ovk_demo_… y solo alcanza obras demo', async () => {
    const m = montar();
    const { r, vista } = await m.crear('demo');
    expect(r.status).toBe(201);
    expect(vista.clave).toMatch(/^ovk_demo_/);
    expect((await m.putObra(vista.clave as string, 'DEMO-0002')).status).toBe(201);
    const real = await m.putObra(vista.clave as string, '1234567');
    expect(real.status).toBe(400);
    expect(((await real.json()) as { codigo: string }).codigo).toBe('cui_invalido');
  });
});

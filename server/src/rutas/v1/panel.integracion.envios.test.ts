import { randomInt, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  ColaDeEnviosMemoria,
  IdentidadEnMemoria,
  RelojFijo,
  crearMemoriaWebhooks,
} from '@obravecina/adapters-local';
import { cifrarSecreto, generarSecretoWebhook } from '@obravecina/domain';
import type {
  ActividadPanel,
  EmisorWebhook,
  EntradaAuditoriaNueva,
  PerfilPanel,
  RepositorioPanel,
  ResultadoEnvioWebhook,
} from '@obravecina/ports';
import { crearApp } from '../../app.js';
import { despachar } from '../../webhooks/despachador.js';
import { MUNICIPALIDAD_ID } from './prueba-apoyo.js';
import { perfil } from './prueba-panel-casos.js';

/**
 * 008 T082: la pantalla de suscripciones y envíos fallidos del panel. FR-011 (fallidos con motivo,
 * reintento a mano) y FR-021 (solo administración de la municipalidad; sin secretos).
 */

const AHORA = new Date('2026-12-19T15:00:00Z');
const OTRA_MUNI = '00000000-0000-4000-8000-0000000000bb';
const CLAVE_CIFRADO = new Uint8Array(32).fill(9);
const SUSCRIPCION = '00000000-0000-4000-8000-0000000000e1';
const SUSCRIPCION_AJENA = '00000000-0000-4000-8000-0000000000e2';
const CLAVE_ID = '00000000-0000-4000-8000-0000000000f1';

interface VistaSuscripcion {
  id: string;
  url: string;
  tipos: string[];
  estado: string;
  rotacionHasta: string | null;
}
interface VistaFallido {
  id: string;
  eventoId: string;
  tipo: string;
  intentos: number;
  ultimoMotivo: string | null;
  ultimoCodigo: number | null;
}

async function montar() {
  const reloj = new RelojFijo(AHORA);
  const memoria = crearMemoriaWebhooks({ reloj });
  const identidad = new IdentidadEnMemoria({ ahora: () => AHORA, duracionSesionSegundos: 43200 });
  const perfiles = new Map<string, PerfilPanel>([
    ['admin', perfil('admin', 'administracion')],
    ['mod', perfil('mod', 'moderacion')],
    ['lect', perfil('lect', 'lectura')],
    ['otra', { ...perfil('otra', 'administracion'), municipalidadId: OTRA_MUNI }],
  ]);
  const contrasena = randomUUID();
  const codigos = new Map<string, string>();
  for (const id of perfiles.keys()) {
    const codigo = String(randomInt(100000, 1000000));
    codigos.set(id, codigo);
    identidad.registrar({ id, correo: `${id}@example.test`, nombre: id, contrasena, codigo });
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

  // La cola drena de verdad con el despachador y un receptor falso que responde lo que se le diga.
  const respuestas: ResultadoEnvioWebhook[] = [];
  const enviados: string[] = [];
  const emisor: EmisorWebhook = {
    enviar: async (p) => {
      enviados.push(p.host);
      return respuestas.shift() ?? { codigo: 200 };
    },
  };
  const cola = new ColaDeEnviosMemoria(
    (pedido) =>
      despachar(
        {
          webhooks: memoria.webhooks,
          dns: { resolver: async () => ['93.184.216.34'] },
          emisor,
          claveCifrado: CLAVE_CIFRADO,
          reloj,
          parametros: {
            timeoutEnvioSeg: 10,
            reintentosMaxHoras: 24,
            conservacionAuditoriaAnios: 5,
          },
          auditar: async () => {},
          azar: () => 0.5,
        },
        pedido,
      ),
    { reloj, presupuestoMs: 10_000 },
  );

  const app = crearApp({
    panel: {
      identidad,
      reloj,
      datos,
      clavesApi: memoria.claves,
      webhooks: memoria.webhooks,
      colaDeEnvios: cola,
    },
  });
  async function cookieDe(id: string) {
    const r = await app.request('/api/v1/panel/sesion', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ correo: `${id}@example.test`, contrasena, codigo: codigos.get(id) }),
    });
    expect(r.status).toBe(200);
    return (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  }
  async function llamar(id: string, ruta: string, metodo = 'GET') {
    const cookie = await cookieDe(id);
    return app.request(`/api/v1/panel/integracion${ruta}`, {
      method: metodo,
      headers: { cookie },
    });
  }

  async function suscripcion(id: string, municipalidadId: string, url: string) {
    await memoria.webhooks.crearSuscripcion({
      id,
      municipalidadId,
      claveId: CLAVE_ID,
      url,
      tipos: ['captura.aprobada', 'punto.sin_fotos'],
      secretoCifrado: await cifrarSecreto(CLAVE_CIFRADO, id, generarSecretoWebhook()),
      creadaEn: AHORA,
    });
  }
  /** Un evento expandido a un envío de esa suscripción, ya fallido por `motivo`. */
  async function envioFallido(
    municipalidadId: string,
    clave: string,
    motivo: string,
    codigo: number | null,
  ) {
    const evento = memoria.almacen.agregarEvento(municipalidadId, 'captura.aprobada', clave, {
      schema_version: 1,
      id: 'relleno',
      tipo: 'captura.aprobada',
    });
    await memoria.webhooks.expandir(100);
    const envio = [...memoria.almacen.envios.values()].find((e) => e.eventoId === evento.id);
    if (!envio) throw new Error('el evento no se expandió');
    Object.assign(envio, {
      estado: 'fallido',
      ultimoMotivo: motivo,
      ultimoCodigo: codigo,
      intentos: 5,
    });
    return { evento, envio };
  }
  return { memoria, auditoria, enviados, respuestas, llamar, suscripcion, envioFallido };
}

describe('GET /integracion/suscripciones (FR-021)', () => {
  it('administración ve las de su municipalidad, sin secretos; otra municipalidad no ve las ajenas', async () => {
    const m = await montar();
    await m.suscripcion(SUSCRIPCION, MUNICIPALIDAD_ID, 'https://receptor.example/hook');
    await m.suscripcion(SUSCRIPCION_AJENA, OTRA_MUNI, 'https://otra.example/hook');

    const r = await m.llamar('admin', '/suscripciones');
    expect(r.status).toBe(200);
    const texto = await r.text();
    const lista = JSON.parse(texto) as VistaSuscripcion[];
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({
      id: SUSCRIPCION,
      url: 'https://receptor.example/hook',
      tipos: ['captura.aprobada', 'punto.sin_fotos'],
      estado: 'activa',
      rotacionHasta: null,
    });
    expect(texto).not.toMatch(/secret|whsec_|v1\./i);
    expect(texto).not.toContain('otra.example');

    const ajena = (await (await m.llamar('otra', '/suscripciones')).json()) as VistaSuscripcion[];
    expect(ajena.map((s) => s.id)).toEqual([SUSCRIPCION_AJENA]);
  });

  it('solo administración: moderación y lectura reciben 403', async () => {
    const m = await montar();
    for (const rol of ['mod', 'lect']) {
      expect((await m.llamar(rol, '/suscripciones')).status).toBe(403);
      expect((await m.llamar(rol, '/envios-fallidos')).status).toBe(403);
      expect((await m.llamar(rol, `/suscripciones/${SUSCRIPCION}/desactivar`, 'POST')).status).toBe(
        403,
      );
    }
  });
});

describe('POST /integracion/suscripciones/:id/desactivar (FR-021)', () => {
  it('desactiva, deja sus envíos pendientes como fallidos y lo audita', async () => {
    const m = await montar();
    await m.suscripcion(SUSCRIPCION, MUNICIPALIDAD_ID, 'https://receptor.example/hook');
    m.memoria.almacen.agregarEvento(MUNICIPALIDAD_ID, 'captura.aprobada', 'captura:1:aprobada', {
      schema_version: 1,
    });
    await m.memoria.webhooks.expandir(10);

    const r = await m.llamar('admin', `/suscripciones/${SUSCRIPCION}/desactivar`, 'POST');
    expect(r.status).toBe(204);
    expect(m.memoria.almacen.suscripciones.get(SUSCRIPCION)?.datos.estado).toBe('desactivada');
    expect([...m.memoria.almacen.envios.values()][0]).toMatchObject({
      estado: 'fallido',
      ultimoMotivo: 'suscripcion_desactivada',
    });
    expect(m.auditoria.at(-1)).toMatchObject({
      accion: 'suscripcion.desactivada',
      elemento_id: SUSCRIPCION,
      municipalidad_id: MUNICIPALIDAD_ID,
    });
    // Ya desactivada: no se puede desactivar de nuevo.
    expect(
      (await m.llamar('admin', `/suscripciones/${SUSCRIPCION}/desactivar`, 'POST')).status,
    ).toBe(404);
  });

  it('una suscripción de otra municipalidad responde 404 y no cambia', async () => {
    const m = await montar();
    await m.suscripcion(SUSCRIPCION_AJENA, OTRA_MUNI, 'https://otra.example/hook');
    const r = await m.llamar('admin', `/suscripciones/${SUSCRIPCION_AJENA}/desactivar`, 'POST');
    expect(r.status).toBe(404);
    expect(m.memoria.almacen.suscripciones.get(SUSCRIPCION_AJENA)?.datos.estado).toBe('activa');
    expect((await m.llamar('admin', '/suscripciones/no-es-uuid/desactivar', 'POST')).status).toBe(
      404,
    );
  });
});

describe('envíos fallidos y reintento (FR-011)', () => {
  it('lista los fallidos de la municipalidad con tipo, intentos y motivo, sin cuerpo ni secretos', async () => {
    const m = await montar();
    await m.suscripcion(SUSCRIPCION, MUNICIPALIDAD_ID, 'https://receptor.example/hook');
    await m.suscripcion(SUSCRIPCION_AJENA, OTRA_MUNI, 'https://otra.example/hook');
    const mio = await m.envioFallido(MUNICIPALIDAD_ID, 'captura:1:aprobada', 'http_500', 500);
    await m.envioFallido(OTRA_MUNI, 'captura:2:aprobada', 'tiempo', null);

    const r = await m.llamar('admin', '/envios-fallidos');
    expect(r.status).toBe(200);
    const texto = await r.text();
    const lista = JSON.parse(texto) as VistaFallido[];
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({
      id: mio.envio.id,
      eventoId: mio.evento.id,
      tipo: 'captura.aprobada',
      intentos: 5,
      ultimoMotivo: 'http_500',
      ultimoCodigo: 500,
    });
    expect(texto).not.toMatch(/cuerpo|schema_version|whsec_/);
  });

  it('reintentar vuelve el envío a pendiente, lo drena y lo audita', async () => {
    const m = await montar();
    await m.suscripcion(SUSCRIPCION, MUNICIPALIDAD_ID, 'https://receptor.example/hook');
    const { envio } = await m.envioFallido(MUNICIPALIDAD_ID, 'captura:1:aprobada', 'http_500', 500);

    const r = await m.llamar('admin', `/envios/${envio.id}/reintentar`, 'POST');
    expect(r.status).toBe(204);
    // La cola lo sacó en el mismo pedido: el receptor ya lo recibió y el envío quedó entregado.
    expect(m.enviados).toEqual(['receptor.example']);
    expect(m.memoria.almacen.envios.get(envio.id)).toMatchObject({ estado: 'entregado' });
    expect(m.auditoria.at(-1)).toMatchObject({
      accion: 'envio.reintentado',
      elemento_id: envio.id,
      municipalidad_id: MUNICIPALIDAD_ID,
    });
    expect(((await (await m.llamar('admin', '/envios-fallidos')).json()) as unknown[]).length).toBe(
      0,
    );
  });

  it('si el reintento vuelve a fallar queda pendiente para el cron; la respuesta sigue bien', async () => {
    const m = await montar();
    await m.suscripcion(SUSCRIPCION, MUNICIPALIDAD_ID, 'https://receptor.example/hook');
    const { envio } = await m.envioFallido(MUNICIPALIDAD_ID, 'captura:1:aprobada', 'tiempo', null);
    m.respuestas.push({ codigo: 503 });
    expect((await m.llamar('admin', `/envios/${envio.id}/reintentar`, 'POST')).status).toBe(204);
    expect(m.memoria.almacen.envios.get(envio.id)).toMatchObject({
      estado: 'pendiente',
      ultimoMotivo: 'http_503',
    });
  });

  it('un envío de otra municipalidad o que no está fallido responde 404', async () => {
    const m = await montar();
    await m.suscripcion(SUSCRIPCION_AJENA, OTRA_MUNI, 'https://otra.example/hook');
    const ajeno = await m.envioFallido(OTRA_MUNI, 'captura:9:aprobada', 'red', null);
    expect((await m.llamar('admin', `/envios/${ajeno.envio.id}/reintentar`, 'POST')).status).toBe(
      404,
    );
    expect(m.memoria.almacen.envios.get(ajeno.envio.id)?.estado).toBe('fallido');
    expect((await m.llamar('admin', `/envios/${randomUUID()}/reintentar`, 'POST')).status).toBe(
      404,
    );
    expect(m.enviados).toHaveLength(0);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generarClaveCliente, hashClave, prefijoClave } from '@obravecina/domain';
import {
  AlmacenFotosEnMemoria,
  crearMemoriaWebhooks,
  crearOrigenPedidoLocal,
  ProveedorClavesEnMemoria,
  RelojFijo,
  RepositorioCapturasEnMemoria,
  RepositorioPaginaPublicaEnMemoria,
  RepositorioPuntosEnMemoria,
} from '@obravecina/adapters-local';
import type { AlcanceClaveApi } from '@obravecina/ports';
import { crearApp } from '../../app.js';

/**
 * 008 T065: `PUT /api/v1/obras/{cui}` con una clave de cliente. FR-002 (alta o cambio por CUI),
 * FR-003 (validación completa), FR-008 (idempotencia y concurrencia), FR-023 a FR-025 (claves) y
 * SC-008 (una clave ajena o revocada no escribe nada).
 */

const AHORA = new Date('2026-12-19T15:00:00Z');
const MUNI = '00000000-0000-4000-8000-0000000000aa';
const OTRA_MUNI = '00000000-0000-4000-8000-0000000000bb';
const CUI = 'DEMO-0002';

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

interface Problema {
  type: string;
  title: string;
  status: number;
  codigo: string;
  errors?: { puntero: string; codigo: string }[];
}

const aHex = (b: Uint8Array) => Buffer.from(b).toString('hex');

function montar() {
  const reloj = new RelojFijo(AHORA);
  const memoria = crearMemoriaWebhooks({ reloj });
  const paginaPublica = new RepositorioPaginaPublicaEnMemoria();
  const app = crearApp({
    v1: {
      puntos: new RepositorioPuntosEnMemoria([]),
      capturas: new RepositorioCapturasEnMemoria(),
      claves: new ProveedorClavesEnMemoria(),
      almacen: new AlmacenFotosEnMemoria(),
      reloj,
      origen: crearOrigenPedidoLocal(),
      paginaPublica,
      clavesApi: memoria.claves,
      obrasApi: memoria.obras,
      contadorLimites: memoria.contadores,
    },
  });
  async function crearClave(
    alcances: AlcanceClaveApi[] = ['obras:escribir'],
    municipalidadId = MUNI,
    entorno: 'demo' | 'prod' = 'demo',
  ) {
    const clave = generarClaveCliente(entorno);
    const fila = await memoria.claves.crear({
      municipalidadId,
      nombre: 'Clave de prueba',
      prefijo: prefijoClave(clave) as string,
      hashHex: aHex(await hashClave(clave)),
      alcances,
      creadaPor: 'funcionario-1',
      creadaEn: AHORA,
    });
    return { clave, id: fila.id };
  }
  const put = (
    clave: string | null,
    cui = CUI,
    cuerpo: unknown = OBRA,
    extra: Record<string, string> = {},
  ) =>
    app.request(`/api/v1/obras/${cui}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(clave && { Authorization: `Bearer ${clave}` }),
        ...extra,
      },
      body: JSON.stringify(cuerpo),
    });
  return { app, memoria, paginaPublica, crearClave, put };
}

describe('PUT /api/v1/obras/{cui} (T065)', () => {
  let m: ReturnType<typeof montar>;
  let clave: string;
  beforeEach(async () => {
    m = montar();
    clave = (await m.crearClave()).clave;
  });

  it('FR-002: una obra nueva da 201 con ETag "1", Location y el ResultadoGuardar', async () => {
    const res = await m.put(clave);
    expect(res.status).toBe(201);
    expect(res.headers.get('etag')).toBe('"1"');
    expect(res.headers.get('location')).toBe(`/api/v1/obras/${CUI}`);
    expect(await res.json()).toEqual({ cui: CUI, resultado: 'creada', version: 1 });
    expect(m.memoria.obras.leer(CUI)?.municipalidadId).toBe(MUNI);
  });

  it('FR-008: repetir el mismo contenido da 200 sin_cambios y no sube la versión', async () => {
    await m.put(clave);
    const res = await m.put(clave);
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe('"1"');
    expect(await res.json()).toEqual({ cui: CUI, resultado: 'sin_cambios', version: 1 });
  });

  it('FR-008: un cambio con If-Match "1" da 200 actualizada y ETag "2"', async () => {
    await m.put(clave);
    const res = await m.put(clave, CUI, { ...OBRA, avance_pct: 60 }, { 'If-Match': '"1"' });
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe('"2"');
    expect(await res.json()).toEqual({ cui: CUI, resultado: 'actualizada', version: 2 });
    expect(m.memoria.obras.leer(CUI)?.version).toBe(2);
  });

  it('FR-008: un If-Match viejo da 412 version_distinta y no cambia nada', async () => {
    await m.put(clave);
    await m.put(clave, CUI, { ...OBRA, avance_pct: 60 }, { 'If-Match': '"1"' });
    const res = await m.put(clave, CUI, { ...OBRA, avance_pct: 90 }, { 'If-Match': '"1"' });
    expect(res.status).toBe(412);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    expect(((await res.json()) as Problema).codigo).toBe('version_distinta');
    expect(m.memoria.obras.leer(CUI)?.datos).toMatchObject({ avance_pct: 60 });
  });

  it('FR-008: If-None-Match: * sobre una obra existente da 412; sobre una nueva, 201', async () => {
    const nueva = await m.put(clave, CUI, OBRA, { 'If-None-Match': '*' });
    expect(nueva.status).toBe(201);
    const existente = await m.put(
      clave,
      CUI,
      { ...OBRA, avance_pct: 70 },
      { 'If-None-Match': '*' },
    );
    expect(existente.status).toBe(412);
    expect(((await existente.json()) as Problema).codigo).toBe('version_distinta');
    expect(m.memoria.obras.leer(CUI)?.datos).toMatchObject({ avance_pct: 42.5 });
  });

  it('FR-008: un If-Match mal formado da 400 cabecera_invalida', async () => {
    const res = await m.put(clave, CUI, OBRA, { 'If-Match': 'uno' });
    expect(res.status).toBe(400);
    expect(((await res.json()) as Problema).codigo).toBe('cabecera_invalida');
  });

  it('FR-003: datos inválidos dan 422 con todos los errores y no guardan nada', async () => {
    const res = await m.put(clave, CUI, {
      ...OBRA,
      nombre: '',
      avance_pct: 140,
      plazo: { inicio: '2027-03-01', fin: '2026-03-01' },
      extra: 1,
    });
    expect(res.status).toBe(422);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    const p = (await res.json()) as Problema;
    expect(p.codigo).toBe('datos_invalidos');
    const punteros = (p.errors ?? []).map((e) => e.puntero);
    expect(punteros).toEqual(
      expect.arrayContaining(['/nombre', '/avance_pct', '/plazo/fin', '/extra']),
    );
    expect(m.memoria.obras.leer(CUI)).toBeNull();
  });

  it('FR-003: un CUI con formato inválido da 400 cui_invalido', async () => {
    const res = await m.put(clave, 'DEMO-12');
    expect(res.status).toBe(400);
    expect(((await res.json()) as Problema).codigo).toBe('cui_invalido');
  });

  it('FR-023: una clave demo no alcanza un CUI que no es demo', async () => {
    const res = await m.put(clave, '1234567');
    expect(res.status).toBe(400);
    expect(((await res.json()) as Problema).codigo).toBe('cui_invalido');
    expect(m.memoria.obras.leer('1234567')).toBeNull();
  });

  it('SC-008: un CUI de otra municipalidad da un 404 genérico y no cambia nada', async () => {
    const ajena = await m.crearClave(['obras:escribir'], OTRA_MUNI);
    expect((await m.put(ajena.clave, 'DEMO-0003')).status).toBe(201);
    const res = await m.put(clave, 'DEMO-0003', { ...OBRA, nombre: 'Intento' });
    expect(res.status).toBe(404);
    const p = (await res.json()) as Problema;
    expect(p.codigo).toBe('no_encontrado');
    expect(JSON.stringify(p)).not.toContain(OTRA_MUNI);
    expect(m.memoria.obras.leer('DEMO-0003')?.datos).toMatchObject({ nombre: OBRA.nombre });
    // Y es el mismo 404 de cualquier ruta que no existe.
    const otro = await m.app.request('/api/v1/obras/DEMO-0099/no-existe');
    expect(otro.status).toBe(404);
    expect(((await otro.json()) as Problema).codigo).toBe(p.codigo);
  });

  it('FR-003: sin application/json da 415 tipo_no_admitido', async () => {
    const res = await m.app.request(`/api/v1/obras/${CUI}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'text/plain' },
      body: JSON.stringify(OBRA),
    });
    expect(res.status).toBe(415);
    expect(((await res.json()) as Problema).codigo).toBe('tipo_no_admitido');
  });

  it('FR-003: un cuerpo que no es JSON da 422 y no guarda nada', async () => {
    const res = await m.app.request(`/api/v1/obras/${CUI}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
      body: '{no es json',
    });
    expect(res.status).toBe(422);
    expect(m.memoria.obras.leer(CUI)).toBeNull();
  });

  describe('claves (T059 en esta ruta; FR-023, FR-024, FR-025)', () => {
    it('sin Authorization: 401 sin_credencial con WWW-Authenticate', async () => {
      const res = await m.put(null);
      expect(res.status).toBe(401);
      expect(res.headers.get('www-authenticate')).toMatch(/^Bearer/);
      expect(((await res.json()) as Problema).codigo).toBe('sin_credencial');
    });

    it('una clave revocada da 401 clave_revocada y no escribe', async () => {
      const { clave: c2, id } = await m.crearClave();
      await m.memoria.claves.revocar(MUNI, id, AHORA);
      const res = await m.put(c2);
      expect(res.status).toBe(401);
      expect(((await res.json()) as Problema).codigo).toBe('clave_revocada');
      expect(m.memoria.obras.leer(CUI)).toBeNull();
    });

    it('una clave sin el alcance obras:escribir da 403 sin_alcance', async () => {
      const { clave: c2 } = await m.crearClave(['webhooks:suscribir']);
      const res = await m.put(c2);
      expect(res.status).toBe(403);
      expect(((await res.json()) as Problema).codigo).toBe('sin_alcance');
    });

    it('una clave en la URL da 400 clave_en_url', async () => {
      const res = await m.app.request(`/api/v1/obras/${CUI}?api_key=${clave}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(OBRA),
      });
      expect(res.status).toBe(400);
      expect(((await res.json()) as Problema).codigo).toBe('clave_en_url');
    });

    it('la respuesta lleva los encabezados RateLimit', async () => {
      const res = await m.put(clave);
      expect(res.headers.get('ratelimit-policy')).toMatch(/^"default";q=\d+;w=60$/);
      expect(res.headers.get('ratelimit')).toMatch(/^"default";r=\d+;t=\d+$/);
    });
  });

  describe('instantánea pública (007)', () => {
    const entrada = {
      obra: { cui: CUI, nombre: 'Parque', estado: 'activa' as const, municipalidad: 'Muni' },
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
    };

    it('tras crear o actualizar se regenera la instantánea de la obra', async () => {
      m.paginaPublica.sembrarObra('obra-1', CUI, 'activa', entrada);
      expect(await m.paginaPublica.leer(CUI)).toBeUndefined();
      expect((await m.put(clave)).status).toBe(201);
      expect(await m.paginaPublica.leer(CUI)).toBeDefined();
    });

    it('si la regeneración falla, el pedido sigue dando 201', async () => {
      vi.spyOn(m.paginaPublica, 'obraDeCui').mockRejectedValue(new Error('sin base'));
      const res = await m.put(clave);
      expect(res.status).toBe(201);
      expect(m.memoria.obras.leer(CUI)?.version).toBe(1);
    });
  });
});

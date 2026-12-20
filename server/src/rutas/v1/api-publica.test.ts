import { describe, expect, it } from 'vitest';
import { numeroVigente } from '@obravecina/domain';
import { CODIGO, CUI, montarApiPublica } from './prueba-api-publica.js';

/**
 * 008 US2: `GET /api/v1/obras/{cui}/resumen` y `…/puntos/{codigo}/time-lapse`. FR-004 (lectura por
 * CUI), FR-006 (solo la instantánea), FR-007 (límites con y sin clave) y FR-018 (sin trato especial).
 */

const RESUMEN = `/${CUI}/resumen`;
const TIME_LAPSE = `/${CUI}/puntos/${CODIGO}/time-lapse`;

describe('lecturas públicas de la API (T073)', () => {
  it('FR-004: resumen y time-lapse dan 200 sin sesión ni cookie, y problem+json en los errores', async () => {
    const m = await montarApiPublica();
    const resumen = await m.leer(RESUMEN);
    expect(resumen.status).toBe(200);
    expect(resumen.headers.get('set-cookie')).toBeNull();
    expect(resumen.headers.get('content-type')).toContain('application/json');
    const cuerpoResumen = await resumen.json();
    expect(cuerpoResumen).toMatchObject({ cui: CUI, animo: { pocas_opiniones: true } });
    // 010 FR-020: la API de integración no cambia; `demostracion` es solo de la página pública.
    expect(cuerpoResumen).not.toHaveProperty('demostracion');

    const tl = await m.leer(TIME_LAPSE);
    expect(tl.status).toBe(200);
    expect(tl.headers.get('set-cookie')).toBeNull();
    const cuerpo = (await tl.json()) as { fotos: { fecha: string }[] };
    expect(cuerpo.fotos).toHaveLength(3);
    const fechas = cuerpo.fotos.map((f) => Date.parse(f.fecha));
    expect([...fechas].sort((a, b) => a - b)).toEqual(fechas);

    const error = await m.leer('/DEMO-9999/resumen');
    expect(error.headers.get('content-type')).toContain('application/problem+json');
    expect(error.headers.get('set-cookie')).toBeNull();
  });

  it('FR-006: solo llama a RepositorioPaginaPublica.leer (ningún otro puerto ni fuente oficial)', async () => {
    const m = await montarApiPublica();
    m.llamadas.length = 0; // lo que hizo la siembra no cuenta
    // Los puertos de puntos, capturas y almacén fallan si se usan.
    expect((await m.leer(RESUMEN)).status).toBe(200);
    expect((await m.leer(TIME_LAPSE)).status).toBe(200);
    expect(new Set(m.llamadas)).toEqual(new Set(['leer']));
  });

  it('FR-004: ETag y 304 con If-None-Match; Cache-Control y Vary como la página pública', async () => {
    const m = await montarApiPublica();
    for (const ruta of [RESUMEN, TIME_LAPSE]) {
      const r = await m.leer(ruta);
      const etag = r.headers.get('etag') ?? '';
      expect(etag).toMatch(/^"\d+-es"$/);
      expect(r.headers.get('cache-control')).toMatch(/^public, max-age=\d+, s-maxage=\d+/);
      expect(r.headers.get('vary')?.toLowerCase()).toContain('accept-language');
      const igual = await m.leer(ruta, { 'If-None-Match': etag });
      expect(igual.status).toBe(304);
      expect(await igual.text()).toBe('');
      expect(igual.headers.get('etag')).toBe(etag);
      expect((await m.leer(ruta, { 'If-None-Match': '"otro"' })).status).toBe(200);
    }
  });

  it('el idioma de Accept-Language cambia el ETag y el cuerpo, no se mezclan en caché', async () => {
    const m = await montarApiPublica();
    const es = await m.leer(RESUMEN, { 'Accept-Language': 'es-PE' });
    const en = await m.leer(RESUMEN, { 'Accept-Language': 'en' });
    expect(es.headers.get('etag')).not.toBe(en.headers.get('etag'));
    const sinEn = await m.leer(RESUMEN, {
      'Accept-Language': 'en',
      'If-None-Match': es.headers.get('etag') ?? '',
    });
    expect(sinEn.status).toBe(200);
  });

  it('CORS: cualquier origen puede leer; el preflight se responde sin clave ni límite', async () => {
    const m = await montarApiPublica();
    const r = await m.leer(RESUMEN);
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    expect(r.headers.get('access-control-allow-credentials')).toBeNull();
    expect(r.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(r.headers.get('access-control-expose-headers')).toContain('ETag');
    const pre = await m.app.request(`/api/v1/obras${TIME_LAPSE}`, { method: 'OPTIONS' });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-origin')).toBe('*');
    expect(pre.headers.get('access-control-allow-headers')).toContain('Authorization');
    expect(pre.headers.get('set-cookie')).toBeNull();
  });

  it('FR-001: CUI inexistente, obra inactiva y punto que no es de la obra dan 404; un CUI mal formado, 400', async () => {
    const m = await montarApiPublica();
    const inexistente = await m.leer('/DEMO-9999/resumen');
    expect(inexistente.status).toBe(404);
    expect(await inexistente.json()).toMatchObject({ status: 404, codigo: 'no_encontrado' });
    expect((await m.leer('/DEMO-9999/puntos/K7MPQ2RX/time-lapse')).status).toBe(404);
    expect((await m.leer(`/${CUI}/puntos/ZZZZZZZZ/time-lapse`)).status).toBe(404);
    expect((await m.leer(`/${CUI}/puntos/corto/time-lapse`)).status).toBe(404);
    const malo = await m.leer('/DEMO-1/resumen');
    expect(malo.status).toBe(400);
    expect(await malo.json()).toMatchObject({ codigo: 'cui_invalido' });
    m.paginaPublica.cambiarEstadoObra('00000000-0000-4000-8000-000000000100', 'inactiva');
    expect((await m.leer(RESUMEN)).status).toBe(404);
    expect((await m.leer(TIME_LAPSE)).status).toBe(404);
  });

  it('FR-007: con Bearer válido el cuerpo es idéntico byte a byte y solo cambia RateLimit-Policy', async () => {
    const m = await montarApiPublica();
    const clave = await m.crearClave();
    for (const ruta of [RESUMEN, TIME_LAPSE]) {
      const anonimo = await m.leer(ruta);
      const conClave = await m.leer(ruta, { Authorization: `Bearer ${clave}` });
      expect(conClave.status).toBe(200);
      expect(await conClave.text()).toBe(await anonimo.text());
      expect(conClave.headers.get('etag')).toBe(anonimo.headers.get('etag'));
      expect(conClave.headers.get('cache-control')).toBe(anonimo.headers.get('cache-control'));
      expect(anonimo.headers.get('ratelimit-policy')).toContain(
        `q=${numeroVigente('api.limite_sin_clave_por_min')}`,
      );
      expect(conClave.headers.get('ratelimit-policy')).toContain(
        `q=${numeroVigente('api.limite_con_clave_por_min')}`,
      );
    }
  });

  it('FR-007: una clave inválida o revocada da 401; la clave en la URL, 400', async () => {
    const m = await montarApiPublica();
    const mala = await m.leer(RESUMEN, { Authorization: 'Bearer ovk_demo_no-existe' });
    expect(mala.status).toBe(401);
    expect(mala.headers.get('content-type')).toContain('application/problem+json');
    const enUrl = await m.leer(`${RESUMEN}?clave=ovk_demo_x`);
    expect(enUrl.status).toBe(400);
  });

  it('FR-007: al superar el límite sin clave, 429 con Retry-After; la clave tiene su propio cupo', async () => {
    const m = await montarApiPublica();
    const clave = await m.crearClave();
    const limite = numeroVigente('api.limite_sin_clave_por_min');
    for (let i = 0; i < limite; i++) expect((await m.leer(RESUMEN)).status).toBe(200);
    const excedido = await m.leer(RESUMEN);
    expect(excedido.status).toBe(429);
    expect(Number(excedido.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(excedido.headers.get('content-type')).toContain('application/problem+json');
    expect(await excedido.json()).toMatchObject({ codigo: 'demasiados_pedidos' });
    // El límite es de la IP, no de la ruta: el time-lapse también se cuenta.
    expect((await m.leer(TIME_LAPSE)).status).toBe(429);
    expect((await m.leer(RESUMEN, { Authorization: `Bearer ${clave}` })).status).toBe(200);
  });

  it('FR-018: no hay rutas ni límites especiales para ningún cliente', async () => {
    const m = await montarApiPublica();
    // Ni por origen, ni por User-Agent, ni por cabeceras propias: el pedido pesa igual.
    const a = await m.leer(RESUMEN, {
      'User-Agent': 'otra-plataforma/1.0',
      Origin: 'https://otro.example',
    });
    const b = await m.leer(RESUMEN);
    expect(a.headers.get('ratelimit-policy')).toBe(b.headers.get('ratelimit-policy'));
    expect(await a.text()).toBe(await b.text());
  });
});

import { describe, expect, it } from 'vitest';
import { CAP_A, CUI, OBRA_ID, prepararPublica } from './prueba-panel-publica.js';

/** 007 FR-009, FR-010, FR-011, SC-003: caché, ETag y regeneración al leer (D-94, D-100). */
const URL = `/api/v1/publica/obras/${CUI}?lang=es`;
const MIN_MS = 60_000;

describe('T056 caché de la ruta pública', () => {
  it('FR-009: el 200 lleva Cache-Control y ETag = version, y responde 304 con If-None-Match', async () => {
    const t = prepararPublica();
    await t.fotoPublicada(CAP_A);
    const r = await t.app.request(URL);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe(
      'public, max-age=60, s-maxage=240, stale-if-error=86400',
    );
    const version = (await t.paginaPublica.leer(CUI))?.version;
    expect(r.headers.get('etag')).toBe(`"${version}"`);
    const r304 = await t.app.request(URL, { headers: { 'If-None-Match': `"${version}"` } });
    expect(r304.status).toBe(304);
    expect(r304.headers.get('etag')).toBe(`"${version}"`);
    expect(await r304.text()).toBe('');
    const otra = await t.app.request(URL, { headers: { 'If-None-Match': '"999"' } });
    expect(otra.status).toBe(200);
  });

  it('FR-009: los cuadros y las imágenes también llevan ETag y responden 304', async () => {
    const t = prepararPublica();
    await t.fotoPublicada(CAP_A);
    const cuadros = await t.app.request(`/api/v1/publica/obras/${CUI}/puntos/K7MPQ2RX/cuadros`);
    expect(cuadros.status).toBe(200);
    const etag = cuadros.headers.get('etag') ?? '';
    expect(etag).toMatch(/^"\d+"$/);
    expect(
      (
        await t.app.request(`/api/v1/publica/obras/${CUI}/puntos/K7MPQ2RX/cuadros`, {
          headers: { 'If-None-Match': etag },
        })
      ).status,
    ).toBe(304);
    const clave = (await t.reducidas.deCaptura(CAP_A))?.clave ?? '';
    const imagen = await t.app.request(`/api/v1/publica/imagenes/${clave}-480.webp`);
    const etagImagen = imagen.headers.get('etag') ?? '';
    expect(etagImagen).not.toBe('');
    const r = await t.app.request(`/api/v1/publica/imagenes/${clave}-480.webp`, {
      headers: { 'If-None-Match': etagImagen },
    });
    expect(r.status).toBe(304);
    expect(r.headers.get('cache-control')).toContain('max-age=60');
  });

  it('FR-011: con el repositorio fallando responde la última instantánea con su generadaEn', async () => {
    const t = prepararPublica();
    await t.fotoPublicada(CAP_A);
    const buena = (await (await t.app.request(URL)).json()) as { generadaEn: string };
    t.paginaPublica.leer = async () => {
      throw new Error('base caída');
    };
    const r = await t.app.request(URL);
    expect(r.status).toBe(200);
    expect(((await r.json()) as { generadaEn: string }).generadaEn).toBe(buena.generadaEn);
  });

  it('FR-011: sin ninguna instantánea guardada y con el repositorio caído, 503', async () => {
    const t = prepararPublica();
    t.paginaPublica.leer = async () => {
      throw new Error('base caída');
    };
    expect((await t.app.request(URL)).status).toBe(503);
  });

  it('FR-010: sin instantánea para una obra visible, el primer pedido la crea', async () => {
    const t = prepararPublica();
    expect(await t.paginaPublica.leer(CUI)).toBeUndefined();
    const r = await t.app.request(URL);
    expect(r.status).toBe(200);
    expect((await t.paginaPublica.leer(CUI))?.version).toBe(1);
    // El segundo pedido no regenera.
    await t.app.request(URL);
    expect((await t.paginaPublica.leer(CUI))?.version).toBe(1);
  });

  it('D-94: leer antes de maxMin no regenera y después sí, una sola vez', async () => {
    const t = prepararPublica();
    await t.app.request(URL);
    await t.paginaPublica.marcarSucia(OBRA_ID, t.reloj.ahora());
    t.reloj.avanzar(4 * MIN_MS);
    await t.app.request(URL);
    expect((await t.paginaPublica.leer(CUI))?.version).toBe(1);
    t.reloj.avanzar(2 * MIN_MS);
    await t.app.request(URL);
    expect(await t.paginaPublica.leer(CUI)).toMatchObject({ version: 2, sucia: false });
    await t.app.request(URL);
    expect((await t.paginaPublica.leer(CUI))?.version).toBe(2);
  });

  it('D-94: dos lecturas simultáneas de una instantánea sucia suben la versión una sola vez (CAS)', async () => {
    const t = prepararPublica();
    await t.app.request(URL);
    await t.paginaPublica.marcarSucia(OBRA_ID, t.reloj.ahora());
    t.reloj.avanzar(10 * MIN_MS);
    const respuestas = await Promise.all([t.app.request(URL), t.app.request(URL)]);
    expect(respuestas.map((r) => r.status)).toEqual([200, 200]);
    expect((await t.paginaPublica.leer(CUI))?.version).toBe(2);
  });

  it('FR-010: una obra inactiva no se crea ni se sirve', async () => {
    const t = prepararPublica();
    t.paginaPublica.cambiarEstadoObra(OBRA_ID, 'inactiva');
    expect((await t.app.request(URL)).status).toBe(404);
    expect(await t.paginaPublica.leer(CUI)).toBeUndefined();
  });
});

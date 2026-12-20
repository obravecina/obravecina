import { describe, expect, it } from 'vitest';
import { armarInstantanea } from '@obravecina/domain';
import { CAP_A, CAP_B, CUI, OBRA_ID, prepararPublica } from './prueba-panel-publica.js';

/** 007 FR-001, FR-002, FR-018: rutas públicas de la página de la obra, sin sesión ni cookies. */
async function conDosFotos() {
  const t = prepararPublica();
  await t.fotoPublicada(CAP_A, new Date('2026-12-01T15:00:00Z'));
  await t.fotoPublicada(CAP_B, new Date('2026-12-08T15:00:00Z'));
  const claveA = (await t.reducidas.deCaptura(CAP_A))?.clave ?? '';
  const claveB = (await t.reducidas.deCaptura(CAP_B))?.clave ?? '';
  return { t, claveA, claveB };
}

describe('T026 rutas públicas (FR-001, FR-002, FR-018)', () => {
  it('FR-001: la obra responde 200 sin cookie ni sesión, con el último cuadro y el total', async () => {
    const { t, claveB } = await conDosFotos();
    const r = await t.app.request(`/api/v1/publica/obras/${CUI}?lang=es`);
    expect(r.status).toBe(200);
    expect(r.headers.get('set-cookie')).toBeNull();
    const cuerpo = (await r.json()) as {
      obra: { cui: string };
      puntos: { codigo: string; total: number; ultimo: { clave: string } | null }[];
    };
    expect(cuerpo.obra.cui).toBe(CUI);
    expect(cuerpo.puntos[0]).toMatchObject({ total: 2, ultimo: { clave: claveB } });
    expect(cuerpo.puntos[0]).not.toHaveProperty('cuadros');
  });

  it('FR-001: sin lang o con un idioma que no es es|en, 400', async () => {
    const { t } = await conDosFotos();
    expect((await t.app.request(`/api/v1/publica/obras/${CUI}`)).status).toBe(400);
    expect((await t.app.request(`/api/v1/publica/obras/${CUI}?lang=fr`)).status).toBe(400);
  });

  it('FR-001: un CUI inexistente o una obra inactiva dan 404 obra_no_encontrada', async () => {
    const { t } = await conDosFotos();
    const inexistente = await t.app.request('/api/v1/publica/obras/NO-EXISTE?lang=es');
    expect(inexistente.status).toBe(404);
    expect(await inexistente.json()).toMatchObject({ codigo: 'obra_no_encontrada' });
    t.paginaPublica.cambiarEstadoObra('00000000-0000-4000-8000-000000000100', 'inactiva');
    const inactiva = await t.app.request(`/api/v1/publica/obras/${CUI}?lang=es`);
    expect(inactiva.status).toBe(404);
    expect(await inactiva.json()).toMatchObject({ codigo: 'obra_no_encontrada' });
  });

  it('FR-002: los cuadros de un punto vienen del más reciente al más antiguo, con total', async () => {
    const { t, claveA, claveB } = await conDosFotos();
    const r = await t.app.request(`/api/v1/publica/obras/${CUI}/puntos/K7MPQ2RX/cuadros`);
    expect(r.status).toBe(200);
    const cuerpo = (await r.json()) as {
      total: number;
      cuadros: { clave: string; capturadaEn: string }[];
    };
    expect(cuerpo.total).toBe(2);
    expect(cuerpo.cuadros.map((q) => q.clave)).toEqual([claveB, claveA]);
    expect(cuerpo.cuadros[0]?.capturadaEn).toBe('2026-12-08T15:00:00.000Z');
    expect(r.headers.get('set-cookie')).toBeNull();
  });

  it('FR-002: un código que no es de la obra o mal formado da 404', async () => {
    const { t } = await conDosFotos();
    expect(
      (await t.app.request(`/api/v1/publica/obras/${CUI}/puntos/ZZZZZZZZ/cuadros`)).status,
    ).toBe(404);
    expect((await t.app.request(`/api/v1/publica/obras/${CUI}/puntos/abc/cuadros`)).status).toBe(
      404,
    );
  });

  it('FR-018: la imagen se sirve con caché derivada del catálogo y CORP cruzada', async () => {
    const { t, claveA } = await conDosFotos();
    for (const ancho of [480, 1280]) {
      const r = await t.app.request(`/api/v1/publica/imagenes/${claveA}-${ancho}.webp`);
      expect(r.status).toBe(200);
      expect(r.headers.get('content-type')).toBe('image/webp');
      // publica.actualizacion_max_min = 5 → 60, 240 y 86400 s.
      expect(r.headers.get('cache-control')).toBe(
        'public, max-age=60, s-maxage=240, stale-if-error=86400',
      );
      expect(r.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
      expect(r.headers.get('set-cookie')).toBeNull();
    }
  });

  it('FR-018: una clave que no está en versiones_reducidas o un nombre fuera del patrón dan 404', async () => {
    const { t, claveA } = await conDosFotos();
    const sinFila = `${'A'.repeat(22)}-480.webp`;
    expect((await t.app.request(`/api/v1/publica/imagenes/${sinFila}`)).status).toBe(404);
    for (const malo of [
      `${claveA}-640.webp`,
      `${claveA}-480.png`,
      `${claveA}.webp`,
      `${claveA.slice(1)}-480.webp`,
      `${claveA}A-480.webp`,
      '..%2Fx-480.webp',
    ]) {
      expect((await t.app.request(`/api/v1/publica/imagenes/${malo}`)).status).toBe(404);
    }
  });

  it('las rutas públicas no existen sin la página pública ni las versiones livianas', async () => {
    const { crearApp } = await import('../../app.js');
    expect((await crearApp().request(`/api/v1/publica/obras/${CUI}?lang=es`)).status).toBe(404);
  });
});

describe('010 FR-017: obra.demostracion en la vista pública', () => {
  const PARAMS = { minimoPublicar: 10, rachaMinSemanas: 2 };
  const AHORA = new Date('2026-12-20T15:00:00Z');
  const SIN = { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null };
  const entrada = (demostracion?: boolean) => ({
    obra: {
      cui: CUI,
      nombre: 'Obra',
      estado: 'activa' as const,
      municipalidad: 'Muni',
      ...(demostracion !== undefined && { demostracion }),
    },
    ficha: null,
    resultados: { obra: SIN, puntos: {} },
    temas: [],
    puntos: [],
    fotos: [],
    respuestas: [],
    preguntasFrecuentes: [],
  });
  async function demostracionDe(t: ReturnType<typeof prepararPublica>) {
    const r = await t.app.request(`/api/v1/publica/obras/${CUI}?lang=es`);
    expect(r.status).toBe(200);
    return ((await r.json()) as { obra: { demostracion: boolean } }).obra.demostracion;
  }

  it('es true para la municipalidad de demostración y false para otra', async () => {
    const t = prepararPublica();
    t.paginaPublica.cambiarEntrada(OBRA_ID, entrada(true));
    expect(await demostracionDe(t)).toBe(true);
    const otra = prepararPublica();
    otra.paginaPublica.cambiarEntrada(OBRA_ID, entrada(false));
    expect(await demostracionDe(otra)).toBe(false);
  });

  it('es false en una instantánea guardada antes de la 010 (sin el campo)', async () => {
    const t = prepararPublica();
    const inst = armarInstantanea(entrada(), AHORA, PARAMS);
    const obra: { demostracion?: boolean } = { ...inst.obra };
    delete obra.demostracion;
    await t.paginaPublica.guardar(OBRA_ID, CUI, { ...inst, obra } as typeof inst, null);
    expect(await demostracionDe(t)).toBe(false);
  });
});

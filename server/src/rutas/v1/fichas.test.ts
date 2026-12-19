import { describe, expect, it } from 'vitest';
import type { ObraParaCaso } from '@obravecina/ports';
import { montar, OBRA_CUI, OBRA_SIN_FICHA_CUI, PUNTO } from './prueba-apoyo.js';

/** T043: ficha oficial de la obra con caché de la última versión leída (006 FR-004, M4). */

describe('GET /api/v1/obras/:cui/ficha', () => {
  it('FR-004: obra sin ficha responde null y obra desconocida 404', async () => {
    const m = montar();
    const sin = await m.app.request(`/api/v1/obras/${OBRA_SIN_FICHA_CUI}/ficha`);
    expect(sin.status).toBe(200);
    expect(await sin.json()).toBeNull();
    expect((await m.app.request('/api/v1/obras/9999999/ficha')).status).toBe(404);
  });

  it('FR-004: si la lectura falla devuelve la última ficha leída, con su fecha', async () => {
    const m = montar();
    const ok = await m.app.request(`/api/v1/obras/${OBRA_CUI}/ficha`);
    const antes = (await ok.json()) as { datosAl: string };
    expect(ok.headers.get('cache-control')).toContain('max-age');
    m.casos.obraParaCaso = (async (): Promise<ObraParaCaso | undefined> => {
      throw new Error('fuente caída');
    }) as typeof m.casos.obraParaCaso;
    const caida = await m.app.request(`/api/v1/obras/${OBRA_CUI}/ficha`);
    expect(caida.status).toBe(200);
    expect(((await caida.json()) as { datosAl: string }).datosAl).toBe(antes.datosAl);
  });

  it('FR-004: si falla y nunca se leyó, responde null', async () => {
    const m = montar();
    m.casos.obraParaCaso = (async () => {
      throw new Error('fuente caída');
    }) as typeof m.casos.obraParaCaso;
    const res = await m.app.request(`/api/v1/obras/${OBRA_CUI}/ficha`);
    expect(res.status).toBe(200);
    expect(await res.json()).toBeNull();
  });
});

describe('GET /api/v1/obras/:cui/preguntas-frecuentes', () => {
  const ACTOR = { funcionarioId: 'func-1' };
  let n = 0;

  async function publicar(m: ReturnType<typeof montar>, textoEn?: 'propuesta' | 'aprobada') {
    const caso = m.casos.sembrarCaso({
      obraId: PUNTO.obraId,
      codigoHash: `h${n++}`.padEnd(43, 'x'),
    });
    await m.casos.responder(ACTOR, caso.id, {
      texto: 'R',
      idioma: 'es',
      origen: 'persona',
      borradorId: null,
    });
    const f = await m.casos.publicarDesdeCaso(
      ACTOR,
      caso.id,
      '¿Cuándo termina?',
      'En marzo de 2027.',
    );
    if (typeof f === 'string') throw new Error(f);
    if (textoEn) {
      await m.casos.guardarTextoEn(
        ACTOR,
        m.municipalidadId,
        f.id,
        { preguntaEn: 'When does it end?', respuestaEn: 'In March 2027.' },
        textoEn,
      );
    }
    return f;
  }

  it('FR-025: devuelve solo las publicadas, y no deja ver el caso de origen', async () => {
    const m = montar();
    const f = await publicar(m);
    const retirada = await publicar(m);
    await m.casos.retirar(ACTOR, m.municipalidadId, retirada.id);
    const res = await m.app.request(`/api/v1/obras/${OBRA_CUI}/preguntas-frecuentes`);
    expect(res.status).toBe(200);
    const lista = (await res.json()) as Record<string, unknown>[];
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ pregunta: '¿Cuándo termina?', idioma: 'es' });
    expect(JSON.stringify(lista)).not.toMatch(/caso|codigo/i);
    expect(JSON.stringify(lista)).not.toContain(retirada.id);
    expect(f.id).toBeTruthy();
  });

  it('FR-025: en inglés, con traducción aprobada la muestra marcada; sin ella, en español y avisando', async () => {
    const m = montar();
    await publicar(m, 'aprobada');
    await publicar(m);
    await publicar(m, 'propuesta');
    const res = await m.app.request(`/api/v1/obras/${OBRA_CUI}/preguntas-frecuentes?lang=en`);
    const lista = (await res.json()) as {
      pregunta: string;
      idioma: string;
      traduccionAprobada?: boolean;
      publicadaEnEspanol?: boolean;
    }[];
    const aprobada = lista.filter((x) => x.idioma === 'en');
    expect(aprobada).toHaveLength(1);
    expect(aprobada[0]).toMatchObject({ pregunta: 'When does it end?', traduccionAprobada: true });
    const enEspanol = lista.filter((x) => x.idioma === 'es');
    expect(enEspanol).toHaveLength(2);
    expect(enEspanol.every((x) => x.publicadaEnEspanol === true)).toBe(true);
  });

  it('FR-025: una obra que no existe da 404 y el idioma raro se rechaza', async () => {
    const m = montar();
    expect((await m.app.request('/api/v1/obras/9999999/preguntas-frecuentes')).status).toBe(404);
    expect(
      (await m.app.request(`/api/v1/obras/${OBRA_CUI}/preguntas-frecuentes?lang=fr`)).status,
    ).toBe(400);
  });
});

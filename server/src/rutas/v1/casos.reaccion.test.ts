import { describe, expect, it } from 'vitest';
import { hashCodigoCaso, normalizarCodigoCaso } from '@obravecina/domain';
import type { ActorPanel } from '@obravecina/ports';
import { montar, OBRA_CUI, TOKEN } from './prueba-apoyo.js';
import { prepararCasos } from './prueba-panel-casos.js';

/** T071: "Me sirvió" / "No me sirvió" y la pregunta anterior (006 FR-010, FR-012, D-89). */

const RESPUESTA_ID = '00000000-0000-4000-8000-0000000000b1';
const ACTOR = { funcionarioId: 'f1' } as unknown as ActorPanel;
const hashDe = async (codigo: string) => {
  const normal = normalizarCodigoCaso(codigo);
  if (!normal) throw new Error('código mal formado');
  return hashCodigoCaso(normal);
};

async function casoRespondido() {
  const m = montar();
  const creado = (await (
    await m.post('/api/v1/casos', {
      obraCui: OBRA_CUI,
      via: 'consulta',
      pregunta: '¿Hasta cuándo estará cerrada la calle?',
      tokenDispositivo: TOKEN,
    })
  ).json()) as { codigo: string };
  const caso = m.casos.casoPorHash(await hashDe(creado.codigo));
  if (!caso) throw new Error('caso no creado');
  const responder = () =>
    m.casos.responder(ACTOR, caso.id, {
      texto: 'Hasta fin de mes.',
      idioma: 'es',
      origen: 'persona',
      borradorId: null,
    });
  await responder();
  const reaccionar = (reaccion: unknown, extra: Record<string, unknown> = {}) =>
    m.post('/api/v1/casos/reaccion', { codigo: creado.codigo, reaccion, ...extra });
  return { m, caso, codigo: creado.codigo, responder, reaccionar };
}

describe('POST /api/v1/casos/reaccion', () => {
  it('FR-010 FR-012: "No me sirvió" vuelve a atención personal y la segunda respuesta admite otra reacción', async () => {
    const t = await casoRespondido();
    const r = await t.reaccionar('no_me_sirvio');
    expect(r.status).toBe(200);
    expect(((await r.json()) as { estado: string }).estado).toBe('atencion_personal');
    expect(t.caso.requierePersona).toBe(true);

    await t.responder();
    expect(t.caso.estado).toBe('respondido');
    const otra = await t.reaccionar('no_me_sirvio');
    expect(otra.status).toBe(200);
    expect(t.caso.estado).toBe('atencion_personal');
  });

  it('FR-010: "Me sirvió" cierra el caso y fija la fecha de borrado', async () => {
    const t = await casoRespondido();
    const r = await t.reaccionar('me_sirvio');
    expect(r.status).toBe(200);
    expect(((await r.json()) as { estado: string }).estado).toBe('cerrado');
    expect(t.caso.estado).toBe('cerrado');
    expect(t.caso.borrarEn).not.toBeNull();
  });

  it('FR-012: un caso cerrado, o una respuesta ya reaccionada, responde 409 no_disponible', async () => {
    const t = await casoRespondido();
    await t.reaccionar('me_sirvio');
    const r = await t.reaccionar('no_me_sirvio');
    expect(r.status).toBe(409);
    expect(((await r.json()) as { codigo?: string }).codigo).toBe('no_disponible');
  });

  it('FR-012: un código inexistente o un caso aún sin responder responde igual, 409', async () => {
    const t = await casoRespondido();
    const inexistente = await t.m.post('/api/v1/casos/reaccion', {
      codigo: 'ZZZZ-ZZZZ-ZZZZ',
      reaccion: 'me_sirvio',
    });
    expect(inexistente.status).toBe(409);
    const otro = (await (
      await t.m.post('/api/v1/casos', {
        obraCui: OBRA_CUI,
        via: 'consulta',
        pregunta: 'Otra pregunta sin responder',
        tokenDispositivo: TOKEN,
      })
    ).json()) as { codigo: string };
    const sinResponder = await t.m.post('/api/v1/casos/reaccion', {
      codigo: otro.codigo,
      reaccion: 'me_sirvio',
    });
    expect(sinResponder.status).toBe(409);
  });

  it('FR-010: una reacción desconocida o un campo que sobra se rechaza con 400', async () => {
    const t = await casoRespondido();
    expect((await t.reaccionar('quizas')).status).toBe(400);
    expect((await t.reaccionar('me_sirvio', { correo: 'a@b.pe' })).status).toBe(400);
    expect(t.caso.estado).toBe('respondido');
  });

  it('FR-012: tras "No me sirvió", responder con borrador en el panel responde 409', async () => {
    const t = prepararCasos();
    const respondida = t.sembrar({ estado: 'respondido', ultimaRespuestaEn: t.reloj.ahora() });
    respondida.respuestas.push({
      id: RESPUESTA_ID,
      texto: 'Primera respuesta.',
      idioma: 'es',
      origen: 'persona',
      borradorId: null,
      aprobadaPor: 'f1',
      aprobadaEn: t.reloj.ahora(),
      reaccion: null,
    });
    expect(await t.casos.reaccionar(respondida.codigoHash, RESPUESTA_ID, 'no_me_sirvio')).toBe(
      'ok',
    );
    const r = await t.enviar('mod', `/casos/${respondida.id}/responder`, {
      texto: 'Con borrador.',
      borradorId: '00000000-0000-4000-8000-0000000000aa',
    });
    expect(r.status).toBe(409);
  });
});

describe('POST /api/v1/casos con casoAnteriorCodigo', () => {
  const pedido = (extra: Record<string, unknown>) => ({
    obraCui: OBRA_CUI,
    via: 'consulta',
    pregunta: 'Una pregunta nueva sobre la obra',
    tokenDispositivo: TOKEN,
    ...extra,
  });

  it('FR-012 D-89: un código anterior válido guarda el enlace', async () => {
    const t = await casoRespondido();
    await t.reaccionar('me_sirvio');
    const r = await t.m.post('/api/v1/casos', pedido({ casoAnteriorCodigo: t.codigo }));
    expect(r.status).toBe(201);
    const nuevo = (await r.json()) as { codigo: string };
    const guardado = t.m.casos.casoPorHash(await hashDe(nuevo.codigo));
    expect(guardado?.casoAnteriorId).toBe(t.caso.id);
  });

  it('FR-012 D-89: un código anterior inválido responde igual y no guarda enlace', async () => {
    const t = await casoRespondido();
    const r = await t.m.post('/api/v1/casos', pedido({ casoAnteriorCodigo: 'ZZZZ-ZZZZ-ZZZZ' }));
    expect(r.status).toBe(201);
    const nuevo = (await r.json()) as { codigo: string };
    expect(t.m.casos.casoPorHash(await hashDe(nuevo.codigo))?.casoAnteriorId).toBeNull();
  });
});

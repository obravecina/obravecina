import { describe, expect, it } from 'vitest';
import { MUNICIPALIDAD_ID } from './prueba-apoyo.js';
import { errorLlm, OBRA_ID, prepararCasos } from './prueba-panel-casos.js';

/**
 * T065: publicar una pregunta frecuente sin vínculo con el caso, con inglés aprobado por una
 * persona (006 FR-023, FR-024, FR-025, SC-008; D-85, D-87).
 */

type Montaje = ReturnType<typeof prepararCasos>;

interface Frecuente {
  id: string;
  preguntaEs: string;
  respuestaEs: string;
  textoEnEstado: string;
  estado: string;
}

const TRADUCCION = JSON.stringify({
  pregunta: 'When does the work end?',
  respuesta: 'In March 2027, according to the official record.',
});

async function responder(t: Montaje, casoId: string) {
  const r = await t.enviar('mod', `/casos/${casoId}/responder`, {
    texto: 'La obra termina en marzo.',
  });
  expect(r.status).toBe(200);
}

async function publicar(t: Montaje, casoId: string, rol = 'mod') {
  return t.enviar(rol, `/casos/${casoId}/publicar-frecuente`, {
    preguntaEs: '¿Hasta cuándo dura la obra?',
    respuestaEs: 'Hasta marzo de 2027.',
  });
}

describe('FR-023 FR-024 SC-008: publicar sin vínculo con el caso', () => {
  it('FR-023: publica desde un caso respondido y el registro no trae `caso_id`', async () => {
    const t = prepararCasos();
    await responder(t, t.consulta.id);
    const r = await publicar(t, t.consulta.id);
    expect(r.status).toBe(201);
    const f = (await r.json()) as Frecuente;
    expect(f).toMatchObject({ estado: 'publicada', textoEnEstado: 'ausente' });
    expect(JSON.stringify(f)).not.toContain(t.consulta.id);
    expect(Object.keys(f).join()).not.toMatch(/caso|codigo/i);
  });

  it('SC-008: las dos entradas de auditoría no contienen el id de la otra', async () => {
    const t = prepararCasos();
    await responder(t, t.consulta.id);
    const f = (await (await publicar(t, t.consulta.id)).json()) as Frecuente;
    const delCaso = t.auditoria.find((a) => a.accion === 'caso.publicado_frecuente');
    const delFrecuente = t.auditoria.find((a) => a.accion === 'pregunta_frecuente.publicada');
    expect(delCaso?.elemento_tipo).toBe('caso');
    expect(delFrecuente?.elemento_tipo).toBe('pregunta_frecuente');
    expect(delCaso?.elemento_id).not.toBe(f.id);
    expect(JSON.stringify(delCaso?.detalle)).not.toContain(f.id);
    expect(delFrecuente?.elemento_id).not.toBe(t.consulta.id);
    expect(JSON.stringify(delFrecuente?.detalle)).not.toContain(t.consulta.id);
    for (const a of [delCaso, delFrecuente])
      expect(JSON.stringify(a)).not.toMatch(/Hasta marzo|dura la obra/);
  });

  it('FR-024: cerrar y borrar el caso deja la pregunta frecuente publicada', async () => {
    const t = prepararCasos();
    await responder(t, t.consulta.id);
    await publicar(t, t.consulta.id);
    const caso = t.casos.casoPorHash(t.consulta.codigoHash);
    const respuestaId = caso?.respuestas[0]?.id ?? '';
    expect(await t.casos.reaccionar(t.consulta.codigoHash, respuestaId, 'me_sirvio')).toBe('ok');
    expect(await t.casos.borrarVencidos(new Date('2100-01-01T00:00:00Z'))).toBe(1);
    expect(t.casos.casoPorHash(t.consulta.codigoHash)).toBeUndefined();
    const lista = (await (
      await t.leer('mod', `/obras/${OBRA_ID}/preguntas-frecuentes`)
    ).json()) as Frecuente[];
    expect(lista).toHaveLength(1);
    expect(lista[0]?.estado).toBe('publicada');
  });

  it('D-85: un caso sensible, de denuncia, archivado o sin respuesta da 409', async () => {
    const t = prepararCasos();
    expect((await publicar(t, t.consulta.id)).status).toBe(409);
    expect((await publicar(t, t.sensible.id)).status).toBe(409);
    expect((await publicar(t, t.denuncia.id)).status).toBe(409);
    const otro = t.sembrar({ pregunta: 'Otra consulta' });
    const archiva = await t.enviar('mod', `/casos/${otro.id}/archivar`, { motivo: 'spam' });
    expect(archiva.status).toBe(200);
    expect((await publicar(t, otro.id)).status).toBe(409);
    expect(t.auditoria.map((a) => a.accion)).not.toContain('pregunta_frecuente.publicada');
  });

  it('FR-023: lectura no publica, un caso que no existe da 404 y el cuerpo con campos de más 400', async () => {
    const t = prepararCasos();
    await responder(t, t.consulta.id);
    expect((await publicar(t, t.consulta.id, 'lect')).status).toBe(403);
    expect((await publicar(t, '00000000-0000-4000-8000-0000000000ff')).status).toBe(404);
    const r = await t.enviar('mod', `/casos/${t.consulta.id}/publicar-frecuente`, {
      preguntaEs: 'P',
      respuestaEs: 'R',
      casoId: t.consulta.id,
    });
    expect(r.status).toBe(400);
    const vacio = await t.enviar('mod', `/casos/${t.consulta.id}/publicar-frecuente`, {
      preguntaEs: '  ',
      respuestaEs: 'R',
    });
    expect(vacio.status).toBe(400);
  });
});

describe('FR-025: inglés con aprobación de una persona', () => {
  async function conFrecuente() {
    const t = prepararCasos();
    t.llm.respuesta = TRADUCCION;
    await responder(t, t.consulta.id);
    const f = (await (await publicar(t, t.consulta.id)).json()) as Frecuente;
    return { t, f };
  }

  it('FR-025 SC-008: la IA propone el inglés, cuenta en el consumo y no se muestra sin aprobar', async () => {
    const { t, f } = await conFrecuente();
    const antes = t.llm.pedidos.length;
    const r = await t.enviar('mod', `/preguntas-frecuentes/${f.id}/traducir`);
    expect(r.status).toBe(200);
    expect(((await r.json()) as Frecuente).textoEnEstado).toBe('propuesta');
    expect(t.llm.pedidos).toHaveLength(antes + 1);
    expect(await t.casos.consumoIaMes(MUNICIPALIDAD_ID, '2026-12-01')).toBeGreaterThan(0);
    const publicas = await t.casos.publicadas('1234567');
    expect(publicas[0]?.preguntaEn).toBeNull();
  });

  it('FR-025: con la aprobación, el inglés queda publicado y auditado', async () => {
    const { t, f } = await conFrecuente();
    await t.enviar('mod', `/preguntas-frecuentes/${f.id}/traducir`);
    const r = await t.enviar('mod', `/preguntas-frecuentes/${f.id}/aprobar-ingles`);
    expect(r.status).toBe(200);
    expect(((await r.json()) as Frecuente).textoEnEstado).toBe('aprobada');
    expect((await t.casos.publicadas('1234567'))[0]?.preguntaEn).toBe('When does the work end?');
    expect(t.auditoria.map((a) => a.accion)).toContain('pregunta_frecuente.ingles_aprobado');
  });

  it('FR-025: aprobar sin propuesta previa da 422', async () => {
    const { t, f } = await conFrecuente();
    const r = await t.enviar('mod', `/preguntas-frecuentes/${f.id}/aprobar-ingles`);
    expect(r.status).toBe(422);
  });

  it('FR-025: si la IA falla o contesta algo inválido, 502 y sigue en español', async () => {
    const { t, f } = await conFrecuente();
    t.llm.respuesta = errorLlm('proveedor');
    expect((await t.enviar('mod', `/preguntas-frecuentes/${f.id}/traducir`)).status).toBe(502);
    t.llm.respuesta = 'esto no es JSON';
    expect((await t.enviar('mod', `/preguntas-frecuentes/${f.id}/traducir`)).status).toBe(502);
    expect((await t.casos.publicadas('1234567'))[0]?.preguntaEn).toBeNull();
  });

  it('FR-025: sin IA configurada, traducir da 422 y lectura no traduce ni aprueba', async () => {
    const t = prepararCasos({ conIa: false });
    await responder(t, t.consulta.id);
    const f = (await (await publicar(t, t.consulta.id)).json()) as Frecuente;
    expect((await t.enviar('mod', `/preguntas-frecuentes/${f.id}/traducir`)).status).toBe(422);
    expect((await t.enviar('lect', `/preguntas-frecuentes/${f.id}/traducir`)).status).toBe(403);
    expect((await t.enviar('lect', `/preguntas-frecuentes/${f.id}/aprobar-ingles`)).status).toBe(
      403,
    );
  });

  it('FR-025: retirar la saca de la página y queda auditado', async () => {
    const { t, f } = await conFrecuente();
    const r = await t.enviar('mod', `/preguntas-frecuentes/${f.id}/retirar`);
    expect(r.status).toBe(200);
    expect(await t.casos.publicadas('1234567')).toEqual([]);
    expect(t.auditoria.map((a) => a.accion)).toContain('pregunta_frecuente.retirada');
    expect((await t.enviar('mod', `/preguntas-frecuentes/${f.id}/retirar`)).status).toBe(404);
  });
});

describe('007 FR-010: la página pública se actualiza en la misma acción', () => {
  it('FR-010: publicar, aprobar el inglés y retirar una pregunta frecuente suben la versión', async () => {
    const t = prepararCasos();
    t.llm.respuesta = TRADUCCION;
    const version = async () => (await t.paginaPublica.leer('DEMO-0001'))?.version;
    await responder(t, t.consulta.id);
    const f = (await (await publicar(t, t.consulta.id)).json()) as Frecuente;
    expect(await version()).toBe(1);

    await t.enviar('mod', `/preguntas-frecuentes/${f.id}/traducir`);
    expect(await version()).toBe(1);
    await t.enviar('mod', `/preguntas-frecuentes/${f.id}/aprobar-ingles`);
    expect(await version()).toBe(2);

    const r = await t.enviar('mod', `/preguntas-frecuentes/${f.id}/retirar`);
    expect(r.status).toBe(200);
    expect(await version()).toBe(3);
  });

  it('FR-010: si la regeneración falla, la acción queda hecha y la fila queda sucia', async () => {
    const t = prepararCasos();
    await responder(t, t.consulta.id);
    const f = (await (await publicar(t, t.consulta.id)).json()) as Frecuente;
    t.paginaPublica.entradaInstantanea = async () => {
      throw new Error('base caída');
    };
    const r = await t.enviar('mod', `/preguntas-frecuentes/${f.id}/retirar`);
    expect(r.status).toBe(200);
    expect(await t.casos.publicadas('1234567')).toEqual([]);
    expect(await t.paginaPublica.leer('DEMO-0001')).toMatchObject({ version: 1, sucia: true });
  });
});

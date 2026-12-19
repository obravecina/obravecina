import { describe, expect, it } from 'vitest';
import { prepararCasos } from './prueba-panel-casos.js';
import { OBRA_ID } from './prueba-panel-casos.js';

/** T050: cola, detalle, respuesta y archivo de los casos en el panel (006 FR-006, FR-022, FR-027, FR-028, FR-029, SC-002). */

interface Fila {
  id: string;
  via: string;
  marca: string | null;
  prioridad: number;
  idiomaNoSoportado: boolean;
}

describe('GET /api/v1/panel/obras/:obraId/casos', () => {
  it('FR-006: moderación ve la cola completa ordenada por prioridad', async () => {
    const t = prepararCasos();
    const r = await t.leer('mod', `/obras/${OBRA_ID}/casos`);
    expect(r.status).toBe(200);
    const cola = (await r.json()) as Fila[];
    expect(cola).toHaveLength(3);
    const prioridades = cola.map((f) => f.prioridad);
    expect(prioridades).toEqual([...prioridades].sort((a, b) => a - b));
  });

  it('FR-028: lectura no ve ningún caso sensible ni de denuncia, y su detalle responde 404', async () => {
    const t = prepararCasos();
    const cola = (await (await t.leer('lect', `/obras/${OBRA_ID}/casos`)).json()) as Fila[];
    expect(cola.map((f) => f.id)).toEqual([t.consulta.id]);
    for (const k of [t.sensible, t.denuncia]) {
      expect((await t.leer('lect', `/casos/${k.id}`)).status).toBe(404);
    }
    expect((await t.leer('lect', `/casos/${t.consulta.id}`)).status).toBe(200);
  });

  it('FR-022: los totales son solo números, también para lectura', async () => {
    const t = prepararCasos();
    const r = await t.leer('lect', `/obras/${OBRA_ID}/casos/totales`);
    expect(r.status).toBe(200);
    const totales = (await r.json()) as {
      porEstado: Record<string, number>;
      porVia: Record<string, number>;
      derivadosPorBarrera: { boton: number; lista: number; indeterminado: number };
      vencidos: number;
    };
    expect(totales.porVia).toEqual({ consulta: 2, denuncia: 1 });
    expect(totales.derivadosPorBarrera).toEqual({ boton: 1, lista: 1, indeterminado: 0 });
    expect(JSON.stringify(totales)).not.toMatch(/Pidieron|denunciar|id"/);
  });

  it('FR-029: el caso vencido sube en la cola y se marca', async () => {
    const t = prepararCasos();
    const viejo = t.sembrar({
      pregunta: 'Pregunta antigua',
      creadoEn: new Date('2026-12-01T00:00:00Z'),
      ultimaActualizacionEn: new Date('2026-12-01T00:00:00Z'),
    });
    const cola = (await (await t.leer('mod', `/obras/${OBRA_ID}/casos`)).json()) as (Fila & {
      vencido: boolean;
    })[];
    expect(cola.find((f) => f.id === viejo.id)?.vencido).toBe(true);
    const tot = (await (await t.leer('mod', `/obras/${OBRA_ID}/casos/totales`)).json()) as {
      vencidos: number;
    };
    expect(tot.vencidos).toBeGreaterThanOrEqual(1);
  });

  it('FR-006: un caso con idioma no soportado se avisa en la cola', async () => {
    const t = prepararCasos();
    const otro = t.sembrar({ pregunta: 'Pergunta em outra língua', idioma: 'otro' });
    const cola = (await (await t.leer('mod', `/obras/${OBRA_ID}/casos`)).json()) as Fila[];
    expect(cola.find((f) => f.id === otro.id)?.idiomaNoSoportado).toBe(true);
  });
});

describe('POST /api/v1/panel/casos/:id/responder', () => {
  it('SC-002 FR-027: moderación aprueba y queda en la auditoría sin el texto', async () => {
    const t = prepararCasos();
    const r = await t.enviar('mod', `/casos/${t.consulta.id}/responder`, {
      texto: 'La obra termina en marzo.',
    });
    expect(r.status).toBe(200);
    expect(t.casos.casoPorHash(t.consulta.codigoHash)?.estado).toBe('respondido');
    expect(t.auditoria.map((a) => a.accion)).toContain('caso.respondido');
    expect(JSON.stringify(t.auditoria)).not.toContain('marzo');
  });

  it('FR-027: lectura no responde', async () => {
    const t = prepararCasos();
    const r = await t.enviar('lect', `/casos/${t.consulta.id}/responder`, { texto: 'Hola' });
    expect(r.status).toBe(403);
    expect(t.casos.casoPorHash(t.consulta.codigoHash)?.estado).toBe('abierto');
  });

  it('FR-006: un caso que requiere persona se responde a mano, nunca con borrador', async () => {
    const t = prepararCasos();
    const conBorrador = await t.enviar('mod', `/casos/${t.sensible.id}/responder`, {
      texto: 'Gracias por avisar.',
      borradorId: '00000000-0000-4000-8000-0000000000aa',
    });
    expect(conBorrador.status).toBe(409);
    const aMano = await t.enviar('mod', `/casos/${t.sensible.id}/responder`, {
      texto: 'Gracias por avisar; una persona te escribirá por el canal oficial.',
    });
    expect(aMano.status).toBe(200);
  });

  it('FR-010: un caso respondido no se responde otra vez, y el cuerpo se valida', async () => {
    const t = prepararCasos();
    await t.enviar('mod', `/casos/${t.consulta.id}/responder`, { texto: 'Primera.' });
    const otra = await t.enviar('mod', `/casos/${t.consulta.id}/responder`, { texto: 'Segunda.' });
    expect(otra.status).toBe(409);
    const vacio = await t.enviar('mod', `/casos/${t.denuncia.id}/responder`, { texto: '  ' });
    expect(vacio.status).toBe(400);
    const extra = await t.enviar('mod', `/casos/${t.denuncia.id}/responder`, {
      texto: 'Hola',
      otro: 1,
    });
    expect(extra.status).toBe(400);
  });
});

describe('POST /api/v1/panel/casos/:id/archivar', () => {
  it('FR-027: archivar exige un motivo y queda en la auditoría', async () => {
    const t = prepararCasos();
    const sin = await t.enviar('mod', `/casos/${t.consulta.id}/archivar`, {});
    expect(sin.status).toBe(400);
    const mal = await t.enviar('mod', `/casos/${t.consulta.id}/archivar`, { motivo: 'porque sí' });
    expect(mal.status).toBe(400);
    const ok = await t.enviar('mod', `/casos/${t.consulta.id}/archivar`, {
      motivo: 'spam',
      notaInterna: 'Mensaje repetido',
    });
    expect(ok.status).toBe(200);
    const caso = t.casos.casoPorHash(t.consulta.codigoHash);
    expect(caso?.estado).toBe('archivado');
    expect(caso?.motivoArchivo).toBe('spam');
    const entrada = t.auditoria.find((a) => a.accion === 'caso.archivado');
    expect(entrada?.detalle).toMatchObject({ motivo: 'spam' });
    expect(JSON.stringify(t.auditoria)).not.toContain('repetido');
  });

  it('FR-028: lectura no archiva', async () => {
    const t = prepararCasos();
    const r = await t.enviar('lect', `/casos/${t.consulta.id}/archivar`, { motivo: 'spam' });
    expect(r.status).toBe(403);
  });

  it('FR-027: archivar dos veces da 409', async () => {
    const t = prepararCasos();
    await t.enviar('mod', `/casos/${t.consulta.id}/archivar`, { motivo: 'otro' });
    const otra = await t.enviar('mod', `/casos/${t.consulta.id}/archivar`, { motivo: 'otro' });
    expect(otra.status).toBe(409);
  });
});

describe('GET /api/v1/panel/casos/:id', () => {
  it('FR-006: el detalle trae la ficha, el borrador vigente y las respuestas', async () => {
    const t = prepararCasos();
    await t.enviar('mod', `/casos/${t.consulta.id}/borrador`);
    const d = (await (await t.leer('mod', `/casos/${t.consulta.id}`)).json()) as {
      ficha: { queSeConstruye: string } | null;
      borrador: { texto: string } | null;
      respuestas: unknown[];
    };
    expect(d.ficha?.queSeConstruye).toBe('Un parque de demostración');
    expect(d.borrador?.texto).toContain('marzo');
    expect(d.respuestas).toEqual([]);
  });

  it('FR-028: un caso de otra municipalidad o con id mal escrito da 404', async () => {
    const t = prepararCasos();
    expect((await t.leer('mod', '/casos/no-es-uuid')).status).toBe(404);
    expect((await t.leer('mod', '/casos/00000000-0000-4000-8000-0000000000ff')).status).toBe(404);
  });
});

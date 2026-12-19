import { describe, expect, it } from 'vitest';
import { errorLlm, MODELO, prepararCasos } from './prueba-panel-casos.js';

/** T049: el borrador de la IA se prepara al abrir el caso, nunca antes (006 FR-005, FR-007, FR-010, FR-018, SC-004, D-77, D-79). */

interface Respuesta {
  borrador: { id: string; texto: string; fueraDeTema: boolean; idiomaNoSoportado: boolean } | null;
  sinBorradorPor?: string;
}

describe('POST /api/v1/panel/casos/:id/borrador', () => {
  it('FR-005: prepara el borrador al abrir el caso y el caso pasa a en_revision', async () => {
    const t = prepararCasos();
    const r = await t.enviar('mod', `/casos/${t.consulta.id}/borrador`);
    expect(r.status).toBe(200);
    const cuerpo = (await r.json()) as Respuesta;
    expect(cuerpo.borrador?.texto).toContain('marzo de 2027');
    expect(t.llm.pedidos).toHaveLength(1);
    expect(t.casos.casoPorHash(t.consulta.codigoHash)?.estado).toBe('en_revision');
  });

  it('FR-005: la pregunta va solo en los datos, nunca en las instrucciones, y la IA usa el traductor configurado', async () => {
    const t = prepararCasos();
    await t.enviar('mod', `/casos/${t.consulta.id}/borrador`);
    const [pedido] = t.llm.pedidos;
    expect(pedido?.modelo).toBe(MODELO);
    expect(pedido?.datos[0]).toContain('¿Hasta cuándo dura la obra?');
    expect(pedido?.instrucciones).not.toContain('Hasta cuándo');
  });

  it('D-77: abrir el caso otra vez no llama a la IA ni gasta de nuevo', async () => {
    const t = prepararCasos();
    await t.enviar('mod', `/casos/${t.consulta.id}/borrador`);
    const segunda = await t.enviar('mod', `/casos/${t.consulta.id}/borrador`);
    expect(segunda.status).toBe(200);
    expect(((await segunda.json()) as Respuesta).borrador?.texto).toContain('marzo');
    expect(t.llm.pedidos).toHaveLength(1);
  });

  it('FR-018: un caso sensible o de denuncia no tiene borrador y la IA no se llama', async () => {
    const t = prepararCasos();
    for (const k of [t.sensible, t.denuncia]) {
      const r = await t.enviar('mod', `/casos/${k.id}/borrador`);
      expect(r.status).toBe(409);
      expect(((await r.json()) as { codigo: string }).codigo).toBe('borrador_no_permitido');
    }
    expect(t.llm.pedidos).toHaveLength(0);
  });

  it('FR-006: la lectura no prepara borradores', async () => {
    const t = prepararCasos();
    const r = await t.enviar('lect', `/casos/${t.consulta.id}/borrador`);
    expect(r.status).toBe(403);
    expect(t.llm.pedidos).toHaveLength(0);
  });

  it('D-79: con el tope mensual alcanzado no hay borrador y no se llama a la IA', async () => {
    const t = prepararCasos();
    await t.casos.sumarConsumoIa('00000000-0000-4000-8000-000000000001', '2026-12-01', 10);
    const r = await t.enviar('mod', `/casos/${t.consulta.id}/borrador`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ borrador: null, sinBorradorPor: 'ia_tope' });
    expect(t.llm.pedidos).toHaveLength(0);
  });

  it('D-79: el gasto estimado del borrador se suma al mes', async () => {
    const t = prepararCasos();
    await t.enviar('mod', `/casos/${t.consulta.id}/borrador`);
    const gasto = await t.casos.consumoIaMes('00000000-0000-4000-8000-000000000001', '2026-12-01');
    expect(gasto).toBeGreaterThan(0);
    expect(gasto).toBeLessThan(0.01);
  });

  it('FR-005: si la IA falla o tarda, no hay borrador y el caso sigue abierto', async () => {
    for (const [tipo, motivo] of [
      ['tiempo', 'ia_tiempo'],
      ['proveedor', 'ia_fallo'],
      ['cuota', 'ia_fallo'],
    ] as const) {
      const t = prepararCasos();
      t.llm.respuesta = errorLlm(tipo);
      const r = await t.enviar('mod', `/casos/${t.consulta.id}/borrador`);
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({ borrador: null, sinBorradorPor: motivo });
      expect(t.casos.casoPorHash(t.consulta.codigoHash)?.estado).toBe('abierto');
    }
  });

  it('FR-007: un borrador que inventa un enlace o un teléfono se descarta', async () => {
    const t = prepararCasos();
    t.llm.respuesta = JSON.stringify({
      respuesta: 'Escribe a https://estafa.example o llama al 999 888 777 para saber más.',
      fuera_de_tema: false,
    });
    const r = await t.enviar('mod', `/casos/${t.consulta.id}/borrador`);
    expect(await r.json()).toEqual({ borrador: null, sinBorradorPor: 'invalido' });
  });

  it('SC-004: una respuesta fuera de tema queda marcada en el borrador', async () => {
    const t = prepararCasos();
    t.llm.respuesta = JSON.stringify({
      respuesta: 'Esa pregunta no trata de la obra y no podemos responderla aquí.',
      fuera_de_tema: true,
    });
    const r = await t.enviar('mod', `/casos/${t.consulta.id}/borrador`);
    expect(((await r.json()) as Respuesta).borrador?.fueraDeTema).toBe(true);
  });

  it('FR-005: sin IA configurada, el panel sigue y dice que no hay borrador', async () => {
    const t = prepararCasos({ conIa: false });
    const r = await t.enviar('mod', `/casos/${t.consulta.id}/borrador`);
    expect(await r.json()).toEqual({ borrador: null, sinBorradorPor: 'ia_fallo' });
  });

  it('FR-010: el borrador no llega al vecino hasta que una persona lo aprueba', async () => {
    const t = prepararCasos();
    const b = (
      (await (await t.enviar('mod', `/casos/${t.consulta.id}/borrador`)).json()) as Respuesta
    ).borrador;
    expect(t.casos.casoPorHash(t.consulta.codigoHash)?.respuestas).toHaveLength(0);
    const r = await t.enviar('mod', `/casos/${t.consulta.id}/responder`, {
      texto: 'La obra termina en marzo de 2027.',
      borradorId: b?.id,
    });
    expect(r.status).toBe(200);
    expect(t.casos.casoPorHash(t.consulta.codigoHash)?.estado).toBe('respondido');
  });

  it('FR-005: la auditoría no guarda el texto de la pregunta ni del borrador', async () => {
    const t = prepararCasos();
    await t.enviar('mod', `/casos/${t.consulta.id}/borrador`);
    const texto = JSON.stringify(t.auditoria);
    expect(texto).not.toContain('Hasta cuándo');
    expect(texto).not.toContain('marzo de 2027');
  });
});

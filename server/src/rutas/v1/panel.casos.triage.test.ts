import { it, expect } from 'vitest';
import { OBRA_ID, prepararCasos } from './prueba-panel-casos.js';

it('FR-012 SC-005 conserva el orden y solo comunica el estado del borrador', async () => {
  const t = prepararCasos();
  const listar = async () =>
    (await (await t.leer('mod', `/obras/${OBRA_ID}/casos`)).json()) as {
      id: string;
      borrador: string;
      venceEn: string | null;
    }[];
  const antes = await listar();
  expect(antes.find((c) => c.id === t.consulta.id)).toMatchObject({
    borrador: 'ficha_disponible',
    venceEn: expect.stringMatching(/T.*Z$/),
  });
  expect(antes.find((c) => c.id === t.sensible.id)?.borrador).toBe('sin');
  await t.enviar('mod', `/casos/${t.consulta.id}/borrador`);
  const despues = await listar();
  expect(despues.map((c) => c.id)).toEqual(antes.map((c) => c.id));
  expect(despues.find((c) => c.id === t.consulta.id)?.borrador).toBe('listo');
  expect(JSON.stringify(despues)).not.toContain('marzo');
  await t.enviar('mod', `/casos/${t.consulta.id}/responder`, { texto: 'Respuesta demo' });
  expect((await listar()).find((c) => c.id === t.consulta.id)).toMatchObject({
    venceEn: null,
    borrador: 'sin',
  });
});

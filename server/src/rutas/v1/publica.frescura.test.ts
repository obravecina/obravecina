import { describe, expect, it } from 'vitest';
import { CAP_A, CAP_B, CUI, OBRA_ID, prepararPublica } from './prueba-panel-publica.js';

/**
 * 007 FR-010, SC-003: cada acción del funcionario que cambia lo público sube `version` en la misma
 * acción. Las respuestas, las preguntas frecuentes y los puntos se prueban junto a sus rutas
 * (`panel.respuestas`, `panel.preguntas-frecuentes` y `panel.propuestas`); aquí las fotos.
 */
const version = async (t: ReturnType<typeof prepararPublica>) =>
  (await t.paginaPublica.leer(CUI))?.version;

describe('T057 frescura de la página pública (fotos)', () => {
  it('FR-010, SC-003: aprobar y retirar una foto suben la versión en la misma acción', async () => {
    const t = prepararPublica();
    await t.fotoPublicada(CAP_A);
    expect(await version(t)).toBe(1);
    await t.fotoPublicada(CAP_B);
    expect(await version(t)).toBe(2);
    const r = await t.enviar('mod', `/fotos/${CAP_B}/retirar`, { motivo: 'Aparece una persona' });
    expect(r.status).toBe(200);
    expect(await version(t)).toBe(3);
    const vista = (await (await t.app.request(`/api/v1/publica/obras/${CUI}?lang=es`)).json()) as {
      puntos: { total: number }[];
    };
    expect(vista.puntos[0]?.total).toBe(1);
  });

  it('FR-010: si la regeneración falla, retirar la foto igual queda hecho y la fila queda sucia', async () => {
    const t = prepararPublica();
    await t.fotoPublicada(CAP_A);
    t.paginaPublica.entradaInstantanea = async () => {
      throw new Error('base caída');
    };
    const r = await t.enviar('mod', `/fotos/${CAP_A}/retirar`, { motivo: 'Motivo' });
    expect(r.status).toBe(200);
    expect(t.capturas.get(CAP_A)?.estado).toBe('retirada');
    expect(await t.paginaPublica.leer(CUI)).toMatchObject({ version: 1, sucia: true });
    expect(OBRA_ID).toBeDefined();
  });
});

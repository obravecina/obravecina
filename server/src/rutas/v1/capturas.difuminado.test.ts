import { describe, expect, it } from 'vitest';
import { montar, pedidoCaptura } from './prueba-apoyo.js';

describe('FR-016: la reserva registra el difuminado del teléfono', () => {
  it('FR-016: acepta zonas, versión de detectores y placas bajo la meta, y las guarda', async () => {
    const m = montar();
    const res = await m.post(
      '/api/v1/capturas',
      pedidoCaptura({
        zonasAuto: 2,
        zonasVecino: 0,
        versionDetectoresTel: 'caras-2023mar+placas-2023mar',
        placasBajoMeta: true,
      }),
    );
    expect(res.status).toBe(201);
    const cuerpo = (await res.json()) as { capturaId: string };
    const guardada = await m.capturas.obtener(cuerpo.capturaId);
    expect(guardada).toMatchObject({
      zonasAuto: 2,
      zonasVecino: 0,
      versionDetectoresTel: 'caras-2023mar+placas-2023mar',
      placasBajoMeta: true,
    });
  });
});

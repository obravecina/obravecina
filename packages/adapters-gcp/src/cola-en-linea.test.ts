import type { PedidoDrenaje } from '@obravecina/ports';
import { describe, expect, it } from 'vitest';
import { ColaDeEnviosEnLineaGcp } from './cola-en-linea.js';

/** T056, D-112: igual que la de AWS; drena dentro del mismo pedido, con presupuesto `webhook.timeout_envio_seg`. */

const AHORA = new Date('2026-12-19T15:00:00Z');
const reloj = { ahora: () => AHORA };

describe('ColaDeEnviosEnLineaGcp (D-112)', () => {
  it('avisar drena esos eventos antes de volver, con el presupuesto del tiempo máximo de envío', async () => {
    const pedidos: PedidoDrenaje[] = [];
    let terminado = false;
    const cola = new ColaDeEnviosEnLineaGcp({
      drenador: async (p) => {
        pedidos.push(p);
        await Promise.resolve();
        terminado = true;
        return 1;
      },
      timeoutEnvioSeg: 10,
      reloj,
    });
    await cola.avisar(['e1', 'e2']);
    expect(terminado).toBe(true);
    expect(pedidos).toEqual([{ eventoIds: ['e1', 'e2'], hasta: AHORA, presupuestoMs: 10_000 }]);
  });

  it('avisar sin eventos no drena nada', async () => {
    let llamadas = 0;
    const cola = new ColaDeEnviosEnLineaGcp({
      drenador: async () => {
        llamadas += 1;
        return 0;
      },
      timeoutEnvioSeg: 10,
    });
    await cola.avisar([]);
    expect(llamadas).toBe(0);
  });

  it('un fallo del drenaje no hace fallar el hecho ya confirmado: se informa y el cron reintenta', async () => {
    const errores: unknown[] = [];
    const cola = new ColaDeEnviosEnLineaGcp({
      drenador: async () => {
        throw new Error('Data API caída');
      },
      timeoutEnvioSeg: 10,
      alFallar: (e) => errores.push(e),
    });
    await expect(cola.avisar(['e1'])).resolves.toBeUndefined();
    expect(errores).toHaveLength(1);
  });

  it('drenar (cron) pasa la hora de corte y devuelve cuántos cerró; sus errores sí suben', async () => {
    const cola = new ColaDeEnviosEnLineaGcp({
      drenador: async (p) => (p.eventoIds === undefined ? 4 : 0),
      timeoutEnvioSeg: 6,
    });
    expect(await cola.drenar(AHORA)).toBe(4);
    const rota = new ColaDeEnviosEnLineaGcp({
      drenador: async () => {
        throw new Error('x');
      },
      timeoutEnvioSeg: 6,
    });
    await expect(rota.drenar(AHORA)).rejects.toThrow('x');
  });
});

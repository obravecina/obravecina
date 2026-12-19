import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ColaDeEnviosProceso } from './cola-proceso.js';

/**
 * T054, D-112: la cola de proceso con un reloj falso (temporizadores de vitest). Sin intervalo
 * fijo: después de cada drenaje duerme hasta el `proximo_intento_en` más cercano.
 */

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-19T15:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

function armar(proximos: (Date | null)[]) {
  const vueltas: { eventoIds?: readonly string[]; hasta: Date; presupuestoMs: number }[] = [];
  const cola = new ColaDeEnviosProceso({
    drenador: async (p) => {
      vueltas.push(p);
      return 0;
    },
    proximoIntentoEn: async () =>
      proximos.length > 1 ? (proximos.shift() ?? null) : (proximos[0] ?? null),
    presupuestoMs: 10_000,
  });
  return { cola, vueltas };
}

describe('ColaDeEnviosProceso (D-112)', () => {
  it('drena al arrancar y, sin pendientes, duerme hasta el próximo aviso (sin intervalo fijo)', async () => {
    const { cola, vueltas } = armar([null]);
    await vi.advanceTimersByTimeAsync(0);
    expect(vueltas).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(24 * 3_600_000);
    expect(vueltas).toHaveLength(1);
    await cola.avisar(['e1']);
    await vi.advanceTimersByTimeAsync(0);
    expect(vueltas).toHaveLength(2);
    await cola.detener();
  });

  it('duerme exactamente hasta el proximo_intento_en más cercano y vuelve a drenar', async () => {
    const t0 = Date.now();
    const { cola, vueltas } = armar([new Date(t0 + 90_000), null]);
    await vi.advanceTimersByTimeAsync(0);
    expect(vueltas).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(89_999);
    expect(vueltas).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(vueltas).toHaveLength(2);
    expect(vueltas[1]?.hasta.getTime()).toBe(t0 + 90_000);
    await cola.detener();
  });

  it('un aviso despierta la espera: no hace falta que venza el reintento', async () => {
    const { cola, vueltas } = armar([new Date(Date.now() + 3_600_000)]);
    await vi.advanceTimersByTimeAsync(0);
    expect(vueltas).toHaveLength(1);
    await cola.avisar(['e1']);
    await vi.advanceTimersByTimeAsync(0);
    expect(vueltas).toHaveLength(2);
    await cola.detener();
  });

  it('un aviso que llega durante el drenaje no se pierde', async () => {
    let soltar!: () => void;
    const vueltas: number[] = [];
    const cola = new ColaDeEnviosProceso({
      drenador: async () => {
        vueltas.push(vueltas.length);
        if (vueltas.length === 1) await new Promise<void>((ok) => (soltar = ok));
        return 0;
      },
      proximoIntentoEn: async () => null,
      presupuestoMs: 1000,
    });
    await vi.advanceTimersByTimeAsync(0);
    await cola.avisar(['e1']);
    soltar();
    await vi.advanceTimersByTimeAsync(0);
    expect(vueltas).toHaveLength(2);
    await cola.detener();
  });

  it('un error del drenaje no mata el bucle y se informa', async () => {
    const errores: unknown[] = [];
    let n = 0;
    const cola = new ColaDeEnviosProceso({
      drenador: async () => {
        n += 1;
        if (n === 1) throw new Error('base caída');
        return 0;
      },
      proximoIntentoEn: async () => null,
      presupuestoMs: 1000,
      alFallar: (e) => errores.push(e),
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(errores).toHaveLength(1);
    await cola.avisar(['e1']);
    await vi.advanceTimersByTimeAsync(0);
    expect(n).toBe(2);
    await cola.detener();
  });

  it('detener termina el bucle y los avisos posteriores se ignoran; drenar sigue sirviendo al cron', async () => {
    const { cola, vueltas } = armar([null]);
    await vi.advanceTimersByTimeAsync(0);
    await cola.detener();
    await cola.avisar(['e1']);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(vueltas).toHaveLength(1);
    expect(await cola.drenar(new Date())).toBe(0);
    expect(vueltas).toHaveLength(2);
  });
});

import type { ColaDeEnvios, Drenador, Reloj } from '@obravecina/ports';

/**
 * `ColaDeEnvios` para Cloud Run (008, T056; D-112). Cloud Run puede quitar CPU después de
 * responder y no hay procesos de fondo: `avisar` drena **dentro del mismo pedido y
 * antes de responder**, con un presupuesto total de `webhook.timeout_envio_seg` y los envíos en
 * paralelo (lo hace el despachador). Los reintentos los drena el cron con `drenar`. Misma estrategia que la de AWS, sin depender de
 * `adapters-aws`: depende solo de `@obravecina/ports` (el `Drenador` es el `despachar` de `server`).
 */
export interface OpcionesColaEnLineaGcp {
  readonly drenador: Drenador;
  /** `webhook.timeout_envio_seg`. */
  readonly timeoutEnvioSeg: number;
  readonly reloj?: Reloj;
  /** Un fallo al drenar no debe fallar el hecho que ya se confirmó: se informa y el cron reintenta. */
  readonly alFallar?: (error: unknown) => void;
}

export class ColaDeEnviosEnLineaGcp implements ColaDeEnvios {
  readonly #o: OpcionesColaEnLineaGcp;
  readonly #reloj: Reloj;

  constructor(opciones: OpcionesColaEnLineaGcp) {
    this.#o = opciones;
    this.#reloj = opciones.reloj ?? { ahora: () => new Date() };
  }

  async avisar(eventoIds: readonly string[]): Promise<void> {
    if (eventoIds.length === 0) return;
    try {
      await this.#o.drenador({
        eventoIds,
        hasta: this.#reloj.ahora(),
        presupuestoMs: this.#o.timeoutEnvioSeg * 1000,
      });
    } catch (e) {
      this.#o.alFallar?.(e);
    }
  }

  drenar(hasta: Date): Promise<number> {
    return this.#o.drenador({ hasta, presupuestoMs: this.#o.timeoutEnvioSeg * 1000 });
  }
}

import type { ColaDeEnvios, Drenador, Reloj } from '@obravecina/ports';

/**
 * `ColaDeEnvios` para AWS Amplify (008, T055; D-112). Amplify no ofrece colas ni procesos de
 * fondo, y no se debe asumir CPU después de responder: `avisar` drena **dentro del mismo pedido y
 * antes de responder**, con un presupuesto total de `webhook.timeout_envio_seg` y los envíos en
 * paralelo (lo hace el despachador). Los reintentos los drena el cron con `drenar`.
 *
 * Depende solo de `@obravecina/ports`: el `Drenador` es el `despachar` de `server`.
 */
export interface OpcionesColaEnLinea {
  readonly drenador: Drenador;
  /** `webhook.timeout_envio_seg`. */
  readonly timeoutEnvioSeg: number;
  readonly reloj?: Reloj;
  /** Un fallo al drenar no debe fallar el hecho que ya se confirmó: se informa y el cron reintenta. */
  readonly alFallar?: (error: unknown) => void;
}

export class ColaDeEnviosEnLinea implements ColaDeEnvios {
  readonly #o: OpcionesColaEnLinea;
  readonly #reloj: Reloj;

  constructor(opciones: OpcionesColaEnLinea) {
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

import type { ColaDeEnvios, Drenador, Reloj } from '@obravecina/ports';

/**
 * `ColaDeEnvios` para Docker (008, T054; D-112): un proceso largo drena en cuanto `avisar` lo
 * despierta y después duerme hasta el `proximo_intento_en` más cercano. No hay intervalo fijo: si
 * no queda ningún envío pendiente, duerme hasta el próximo aviso.
 */
export interface OpcionesColaProceso {
  readonly drenador: Drenador;
  /** `RepositorioWebhooks.proximoIntentoEn`: cuándo vence el pendiente más cercano. */
  readonly proximoIntentoEn: () => Promise<Date | null>;
  /** Presupuesto de cada vuelta de drenaje, en milisegundos. */
  readonly presupuestoMs: number;
  readonly reloj?: Reloj;
  /** Se llama con el error de una vuelta que falló; la cola sigue viva. */
  readonly alFallar?: (error: unknown) => void;
}

/** `setTimeout` no admite más de 2^31 − 1 ms. */
const ESPERA_MAXIMA_MS = 2_147_483_647;

export class ColaDeEnviosProceso implements ColaDeEnvios {
  readonly #o: OpcionesColaProceso;
  readonly #reloj: Reloj;
  #detenida = false;
  #hayAviso = false;
  #despertar: (() => void) | null = null;
  readonly #bucle: Promise<void>;

  constructor(opciones: OpcionesColaProceso) {
    this.#o = opciones;
    this.#reloj = opciones.reloj ?? { ahora: () => new Date() };
    this.#bucle = this.#correr();
  }

  /** Despierta el bucle; qué eventos son da igual, porque drena todo lo vencido. */
  async avisar(eventoIds: readonly string[]): Promise<void> {
    if (this.#detenida || eventoIds.length === 0) return;
    this.#hayAviso = true;
    this.#despertar?.();
  }

  drenar(hasta: Date): Promise<number> {
    return this.#o.drenador({ hasta, presupuestoMs: this.#o.presupuestoMs });
  }

  /** Apaga el bucle y espera a que termine la vuelta en curso. */
  async detener(): Promise<void> {
    this.#detenida = true;
    this.#despertar?.();
    await this.#bucle;
  }

  async #correr(): Promise<void> {
    while (!this.#detenida) {
      this.#hayAviso = false;
      try {
        await this.drenar(this.#reloj.ahora());
      } catch (e) {
        this.#o.alFallar?.(e);
      }
      if (this.#detenida) break;
      // Un aviso que llegó durante el drenaje no se pierde: se vuelve a drenar sin dormir.
      if (this.#hayAviso) continue;
      let proximo: Date | null = null;
      try {
        proximo = await this.#o.proximoIntentoEn();
      } catch (e) {
        this.#o.alFallar?.(e);
      }
      if (this.#hayAviso || this.#detenida) continue;
      await this.#dormir(
        proximo === null
          ? null
          : Math.min(
              Math.max(proximo.getTime() - this.#reloj.ahora().getTime(), 0),
              ESPERA_MAXIMA_MS,
            ),
      );
    }
  }

  /** Duerme `ms` (o hasta el próximo aviso si es `null`). Un aviso o `detener` lo despiertan. */
  #dormir(ms: number | null): Promise<void> {
    return new Promise((ok) => {
      let temporizador: ReturnType<typeof setTimeout> | undefined;
      const despertar = (): void => {
        if (temporizador !== undefined) clearTimeout(temporizador);
        this.#despertar = null;
        ok();
      };
      this.#despertar = despertar;
      if (ms !== null) temporizador = setTimeout(despertar, ms);
    });
  }
}

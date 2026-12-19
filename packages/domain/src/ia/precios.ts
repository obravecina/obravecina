/**
 * Precios de los modelos de IA y tope mensual de gasto (006 D-79; principio VII).
 * Solo están los modelos del catálogo (`ia.modelo_bedrock`, `ia.modelo_vertex`). Los precios son
 * estimados conservadores en USD por millón de tokens: sirven para el tope, no para facturar.
 * Un modelo sin precio falla cerrado: cuenta como tope alcanzado.
 */

export interface PrecioModelo {
  readonly entradaPorMillon: number;
  readonly salidaPorMillon: number;
}

const PRECIOS: Readonly<Record<string, PrecioModelo>> = {
  'us.amazon.nova-2-lite-v1:0': { entradaPorMillon: 0.3, salidaPorMillon: 2.5 },
  'gemini-3.1-flash-lite': { entradaPorMillon: 0.25, salidaPorMillon: 1.5 },
};

export const MODELOS_CON_PRECIO: readonly string[] = Object.keys(PRECIOS);

export interface TokensUsados {
  readonly entrada: number;
  readonly salida: number;
}

/** Costo estimado en USD de un pedido. `Infinity` si el modelo no tiene precio o los tokens no valen. */
export function costoEstimadoUsd(modelo: string, tokens: TokensUsados): number {
  const precio = Object.hasOwn(PRECIOS, modelo) ? PRECIOS[modelo] : undefined;
  const validos = [tokens.entrada, tokens.salida].every((n) => Number.isFinite(n) && n >= 0);
  if (!precio || !validos) return Number.POSITIVE_INFINITY;
  return (
    (tokens.entrada * precio.entradaPorMillon + tokens.salida * precio.salidaPorMillon) / 1_000_000
  );
}

/** `true` si el consumo del mes llegó al tope. Tope 0 apaga la IA; datos inválidos fallan cerrado. */
export function topeAlcanzado(consumoUsd: number, topeUsd: number): boolean {
  if (!Number.isFinite(topeUsd) || Number.isNaN(consumoUsd) || consumoUsd < 0) return true;
  return consumoUsd >= topeUsd;
}

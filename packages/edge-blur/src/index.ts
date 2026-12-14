/**
 * Principio I: caras y placas se difuminan en el teléfono antes de subir.
 * Si el difuminado falla, la foto no se sube.
 */

export type ResultadoDifuminado =
  | { readonly estado: 'ok'; readonly imagen: Uint8Array; readonly regionesDifuminadas: number }
  | { readonly estado: 'error'; readonly motivo: string };

export function puedeSubirse(
  resultado: ResultadoDifuminado,
): resultado is Extract<ResultadoDifuminado, { estado: 'ok' }> {
  return resultado.estado === 'ok' && resultado.imagen.byteLength > 0;
}

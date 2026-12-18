/**
 * Motivos cerrados de rechazo de fotos (004 FR-008; research.md D-52).
 * El texto visible sale del catálogo i18n (`panel.fotos.motivos.<codigo>`).
 * `borrosa_o_mal_encuadrada` mide la calidad del dato y queda contable en la auditoría.
 */

export const MOTIVOS_RECHAZO = [
  'no_muestra_la_obra',
  'datos_personales_visibles',
  'contenido_inapropiado',
  'duplicada',
  'borrosa_o_mal_encuadrada',
] as const;

export type MotivoRechazo = (typeof MOTIVOS_RECHAZO)[number];

export function esMotivoRechazo(valor: string): valor is MotivoRechazo {
  return (MOTIVOS_RECHAZO as readonly string[]).includes(valor);
}

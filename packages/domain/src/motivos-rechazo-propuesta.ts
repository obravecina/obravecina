/**
 * Motivos cerrados de rechazo de una propuesta de punto (005 FR-006; research.md D-71).
 * El texto visible sale del catálogo i18n (`panel.propuestas.motivos.<codigo>`).
 */

export const MOTIVOS_RECHAZO_PROPUESTA = [
  'no_muestra_la_obra',
  'ya_existe_punto',
  'lugar_no_seguro',
  'lugar_privado',
  'otro',
] as const;

export type MotivoRechazoPropuesta = (typeof MOTIVOS_RECHAZO_PROPUESTA)[number];

export function esMotivoRechazoPropuesta(valor: string): valor is MotivoRechazoPropuesta {
  return (MOTIVOS_RECHAZO_PROPUESTA as readonly string[]).includes(valor);
}

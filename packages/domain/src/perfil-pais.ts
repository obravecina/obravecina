import perfil from './datos/perfil-pais-pe.json' with { type: 'json' };

/**
 * Teléfonos nacionales públicos de emergencia del país (D-81). Se empaquetan en la app para que la
 * pantalla de Emergencia funcione sin red. Solo datos públicos: ninguna municipalidad real.
 */
export interface CanalPais {
  readonly tipo: 'emergencia';
  readonly clave: string;
  readonly nombre_es: string;
  readonly nombre_en: string;
  readonly telefono: string;
}

export const PERFIL_PAIS_PE: {
  readonly pais: string;
  readonly canales: readonly CanalPais[];
  /** Forma del CUI (código único de inversiones) del país (008, D-122). */
  readonly cui_patron: string;
} = perfil as { pais: string; canales: CanalPais[]; cui_patron: string };

/** CUI de Perú: 7 dígitos. */
export const CUI_PATRON_PE = PERFIL_PAIS_PE.cui_patron;
/** CUI de la municipalidad de demostración: `DEMO-` y 4 dígitos (principio X). */
export const CUI_PATRON_DEMO = '^DEMO-[0-9]{4}$';

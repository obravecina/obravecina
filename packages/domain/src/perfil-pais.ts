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

export const PERFIL_PAIS_PE: { readonly pais: string; readonly canales: readonly CanalPais[] } =
  perfil as { pais: string; canales: CanalPais[] };

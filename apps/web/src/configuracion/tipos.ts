/** `ParametroResuelto` de `contracts/configuracion.openapi.yaml`, tal como llega a la pantalla. */
export type OrigenWeb = 'codigo' | 'pais' | 'instalacion' | 'municipalidad' | 'obra' | 'punto';

export interface RangoWeb {
  readonly min: number;
  readonly max: number;
}

export interface ParametroResueltoWeb {
  readonly clave: string;
  readonly tipo: 'entero' | 'decimal' | 'texto';
  readonly unidad: string;
  readonly vigente: number | string;
  readonly origen: OrigenWeb;
  readonly valorPropio: number | string | null;
  readonly rango: RangoWeb | { readonly permitidos: readonly string[] };
  readonly rangoAbajo: RangoWeb | null;
  readonly privacidad: 'solo_bajar' | 'solo_subir' | null;
  readonly cambiaDesde: 'pais' | 'instalacion' | 'municipalidad' | 'obra' | 'solo_codigo';
  readonly puedeCambiar: boolean;
  readonly ajustado: boolean;
  readonly version: string | null;
}

export interface ConfiguracionWeb {
  readonly nivel: OrigenWeb;
  readonly parametros: readonly ParametroResueltoWeb[];
}

/** Códigos de `ProblemaParametro` que la pantalla sabe decir. */
export type ErrorConfiguracionWeb =
  | 'fuera_de_rango'
  | 'menos_privado'
  | 'nivel_no_autorizado'
  | 'solo_codigo'
  | 'tipo'
  | 'sin_permiso'
  | 'version_cambiada'
  | 'maximo_bajo_activos'
  | 'no_encontrado'
  | 'conexion';

export const ERRORES_CONFIGURACION: ReadonlySet<string> = new Set<ErrorConfiguracionWeb>([
  'fuera_de_rango',
  'menos_privado',
  'nivel_no_autorizado',
  'solo_codigo',
  'tipo',
  'sin_permiso',
  'version_cambiada',
  'maximo_bajo_activos',
  'no_encontrado',
]);

export function tieneRango(r: ParametroResueltoWeb['rango']): r is RangoWeb {
  return 'min' in r;
}

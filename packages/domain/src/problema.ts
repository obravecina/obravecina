/**
 * Errores de la API en formato RFC 9457 (D-124, FR-003, FR-022). Puro: el servidor elige el
 * idioma por `Accept-Language` y aquí solo se arma el objeto.
 */

export type IdiomaProblema = 'es' | 'en';

export interface ErrorCampo {
  /** JSON Pointer (RFC 6901) al campo con el problema. */
  readonly puntero: string;
  /** Código estable para máquinas. */
  readonly codigo: string;
  readonly detalle: string;
}

export interface Problema {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly codigo: string;
  readonly detail?: string;
}

export interface ProblemaValidacion extends Problema {
  readonly errors: readonly ErrorCampo[];
  /** Solo en el informe del CSV: fila de datos desde 1. */
  readonly fila?: number;
}

export const BASE_TIPO_PROBLEMA = 'https://obravecina.org/problemas/';

const TITULOS: Readonly<Record<string, { readonly es: string; readonly en: string }>> = {
  sin_credencial: { es: 'Falta la credencial', en: 'Missing credential' },
  clave_invalida: { es: 'Clave inválida', en: 'Invalid key' },
  clave_revocada: { es: 'Clave revocada', en: 'Revoked key' },
  clave_en_url: { es: 'Clave en la URL', en: 'Key in URL' },
  sin_alcance: { es: 'Sin alcance suficiente', en: 'Insufficient scope' },
  no_encontrado: { es: 'No encontrado', en: 'Not found' },
  version_distinta: { es: 'La versión no coincide', en: 'Version mismatch' },
  precondicion_fallida: { es: 'Precondición fallida', en: 'Precondition failed' },
  datos_invalidos: { es: 'Datos inválidos', en: 'Invalid data' },
  cui_invalido: { es: 'CUI inválido', en: 'Invalid CUI' },
  cabecera_invalida: { es: 'Cabecera inválida', en: 'Invalid header' },
  demasiados_pedidos: { es: 'Demasiados pedidos', en: 'Too many requests' },
  tipo_no_admitido: { es: 'Tipo no admitido', en: 'Unsupported type' },
  destino_no_permitido: { es: 'Destino no permitido', en: 'Destination not allowed' },
  no_operador: {
    es: 'No eres operador de la instalación',
    en: 'You are not an installation operator',
  },
  ultimo_operador: { es: 'Es el último operador activo', en: 'This is the last active operator' },
  es_funcionaria: {
    es: 'Ese correo es de una funcionaria',
    en: 'That email belongs to a municipal staff member',
  },
  correo_en_uso: { es: 'Ese correo ya está en uso', en: 'That email is already in use' },
  demostracion_existente: {
    es: 'Ya hay una municipalidad de demostración',
    en: 'A demonstration municipality already exists',
  },
  marca_demostracion_fija: {
    es: 'La marca de demostración no se cambia',
    en: 'The demonstration mark cannot be changed',
  },
  ya_tiene_administradora: { es: 'Ya tiene administradora', en: 'Already has an administrator' },
  correo_de_operador: {
    es: 'Ese correo es de un operador',
    en: 'That email belongs to an operator',
  },
  otra_administradora: {
    es: 'Hay otra administradora activa',
    en: 'Another administrator is active',
  },
  fuera_de_rango: { es: 'Valor fuera de rango', en: 'Value out of range' },
  menos_privado: { es: 'Valor menos privado', en: 'Less private value' },
  nivel_no_autorizado: { es: 'Nivel no autorizado', en: 'Level not authorized' },
  solo_codigo: { es: 'Solo se cambia en el código', en: 'Code-only parameter' },
  sin_permiso: { es: 'Sin permiso', en: 'Forbidden' },
  version_cambiada: { es: 'La versión cambió', en: 'The version changed' },
  tipo: { es: 'Tipo de valor inválido', en: 'Invalid value type' },
  maximo_bajo_activos: {
    es: 'El máximo queda por debajo de los puntos activos',
    en: 'The maximum is below the active points',
  },
};

const TITULO_GENERICO = { es: 'Error', en: 'Error' } as const;

export function problema(
  codigo: string,
  status: number,
  idioma: IdiomaProblema = 'es',
  detalle?: string,
): Problema {
  const titulo = TITULOS[codigo] ?? TITULO_GENERICO;
  return {
    type: `${BASE_TIPO_PROBLEMA}${codigo}`,
    title: titulo[idioma],
    status,
    codigo,
    ...(detalle !== undefined && { detail: detalle }),
  };
}

/** `422 datos_invalidos` con todos los errores por campo; `fila` solo para el CSV. */
export function problemaValidacion(
  errores: readonly ErrorCampo[],
  idioma: IdiomaProblema = 'es',
  fila?: number,
): ProblemaValidacion {
  return {
    ...problema('datos_invalidos', 422, idioma),
    errors: errores,
    ...(fila !== undefined && { fila }),
  };
}

/** JSON Pointer (RFC 6901) con `~` y `/` escapados. Sin segmentos: la raíz (`''`). */
export function punteroJson(...segmentos: readonly (string | number)[]): string {
  return segmentos.map((s) => `/${String(s).replaceAll('~', '~0').replaceAll('/', '~1')}`).join('');
}

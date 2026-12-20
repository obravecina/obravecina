export interface AvisoWeb {
  readonly id: string;
  readonly operadorNuevo: string;
  readonly creadoEn: string;
}

/** Respuesta de `GET /v1/operacion/sesion` (y del ingreso, con los códigos la primera vez). */
export interface SesionOperadorWeb {
  readonly operadorId: string;
  readonly nombre: string;
  readonly venceEn: string;
  readonly avisos: readonly AvisoWeb[];
  readonly codigos?: readonly string[];
}

export interface OperadorWeb {
  readonly id: string;
  readonly nombre: string;
  readonly correo: string;
  readonly estado: 'invitado' | 'activo' | 'de_baja';
  readonly factorConfigurado?: boolean;
}

export type ErrorOperacion =
  | 'credenciales_invalidas'
  | 'conexion'
  | 'sin_sesion'
  | 'no_operador'
  | 'ultimo_operador'
  | 'es_funcionaria'
  | 'correo_en_uso'
  | 'datos_invalidos'
  | 'no_encontrado'
  | 'demostracion_existente'
  | 'marca_demostracion_fija'
  | 'ya_tiene_administradora'
  | 'correo_de_operador'
  | 'otra_administradora';

const CONOCIDOS = new Set<string>([
  'ultimo_operador',
  'es_funcionaria',
  'correo_en_uso',
  'datos_invalidos',
  'no_operador',
  'no_encontrado',
  'demostracion_existente',
  'marca_demostracion_fija',
  'ya_tiene_administradora',
  'correo_de_operador',
  'otra_administradora',
]);

/** El código de un `application/problem+json`, o `conexion` si no hay uno conocido. */
export async function codigoDeError(r: Response): Promise<ErrorOperacion> {
  try {
    const { codigo } = (await r.json()) as { codigo?: string };
    if (codigo && CONOCIDOS.has(codigo)) return codigo as ErrorOperacion;
  } catch {
    // Respuesta sin cuerpo JSON.
  }
  if (r.status === 401) return 'sin_sesion';
  if (r.status === 403) return 'no_operador';
  if (r.status === 422) return 'datos_invalidos';
  return 'conexion';
}

export interface MunicipalidadWeb {
  readonly id: string;
  readonly nombre: string;
  readonly pais: string;
  readonly demostracion: boolean;
}

export interface AdministradoraWeb {
  readonly id: string;
  readonly nombre: string;
  readonly correo: string;
  readonly estado: 'invitado' | 'activo' | 'de_baja';
}

export interface FichaWeb extends MunicipalidadWeb {
  readonly administradoras: readonly AdministradoraWeb[];
}

export interface EntradaAuditoriaWeb {
  readonly id: string;
  readonly accion: string;
  readonly personaNombre: string | null;
  readonly motivo: string | null;
  readonly canalVerificacion: string | null;
  readonly creadaEn: string;
}

export interface PaginaAuditoriaWeb {
  readonly entradas: readonly EntradaAuditoriaWeb[];
  readonly siguiente: string | null;
}

/** Forma del correo que acepta el servidor (`validarInvitacion`). */
export const FORMA_CORREO = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

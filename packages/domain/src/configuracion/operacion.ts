/**
 * Reglas puras de la operación de la instalación (009 FR-004, FR-024; research.md D-135, D-136,
 * D-137). Sin dependencias de nube (principio VI). La base las repite con disparadores
 * (`operadores_ultimo_activo`) y funciones (`contar_administradoras_activas`); el servidor valida
 * antes con estas y responde un problema RFC 9457.
 */

export type EstadoOperador = 'invitado' | 'activo' | 'de_baja';

export interface OperadorEstado {
  readonly id: string;
  readonly estado: EstadoOperador;
}

export type ResultadoRegla =
  { readonly ok: true } | { readonly ok: false; readonly motivo: string };

export interface ErrorCampoOperacion {
  readonly campo: string;
  readonly motivo: 'longitud' | 'formato' | 'valor_no_permitido' | 'tipo';
}

export type ValidacionOperacion<T> =
  | { readonly ok: true; readonly valor: T }
  | { readonly ok: false; readonly errores: readonly ErrorCampoOperacion[] };

/** Dar de baja a un operador: nunca al último activo (FR-024, SC-008). */
export function puedeDarDeBaja(operadores: readonly OperadorEstado[], id: string): ResultadoRegla {
  const objetivo = operadores.find((o) => o.id === id);
  if (!objetivo) return { ok: false, motivo: 'no_encontrado' };
  if (objetivo.estado === 'de_baja') return { ok: false, motivo: 'ya_de_baja' };
  if (objetivo.estado === 'activo') {
    const otros = operadores.filter((o) => o.estado === 'activo' && o.id !== id).length;
    if (otros === 0) return { ok: false, motivo: 'ultimo_operador' };
  }
  return { ok: true };
}

/**
 * El operador reinicia el doble factor de una administradora solo si es la única activa de su
 * municipalidad; con otra, ella puede hacerlo desde el panel (D-137).
 */
export function puedeReiniciarFactor(administradorasActivas: number): ResultadoRegla {
  if (administradorasActivas === 1) return { ok: true };
  if (administradorasActivas > 1) return { ok: false, motivo: 'otra_administradora' };
  return { ok: false, motivo: 'sin_administradora' };
}

export const CANALES_VERIFICACION = ['telefono_institucional', 'presencial', 'oficio'] as const;
export type CanalVerificacion = (typeof CANALES_VERIFICACION)[number];

const entre = (texto: string, min: number, max: number): boolean =>
  texto.length >= min && texto.length <= max;

export interface ReinicioEntrada {
  readonly motivo: unknown;
  readonly canal: unknown;
}

/** `auditoria_instalacion.motivo` (10–280) y `canal_verificacion` (D-137, FR-004). */
export function validarReinicio(
  entrada: ReinicioEntrada,
): ValidacionOperacion<{ motivo: string; canal: CanalVerificacion }> {
  const errores: ErrorCampoOperacion[] = [];
  const motivo = typeof entrada.motivo === 'string' ? entrada.motivo.trim() : '';
  if (typeof entrada.motivo !== 'string') errores.push({ campo: 'motivo', motivo: 'tipo' });
  else if (!entre(motivo, 10, 280)) errores.push({ campo: 'motivo', motivo: 'longitud' });
  const canal = CANALES_VERIFICACION.find((c) => c === entrada.canal);
  if (!canal) errores.push({ campo: 'canal', motivo: 'valor_no_permitido' });
  if (errores.length > 0 || !canal) return { ok: false, errores };
  return { ok: true, valor: { motivo, canal } };
}

const FORMA_CORREO = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export interface InvitacionEntrada {
  readonly correo: unknown;
  readonly nombre: unknown;
}

/** `operadores.correo` (3–254, en minúsculas) y `operadores.nombre` (1–120). */
export function validarInvitacion(
  entrada: InvitacionEntrada,
): ValidacionOperacion<{ correo: string; nombre: string }> {
  const errores: ErrorCampoOperacion[] = [];
  const correo = typeof entrada.correo === 'string' ? entrada.correo.trim().toLowerCase() : '';
  if (typeof entrada.correo !== 'string') errores.push({ campo: 'correo', motivo: 'tipo' });
  else if (!entre(correo, 3, 254)) errores.push({ campo: 'correo', motivo: 'longitud' });
  else if (!FORMA_CORREO.test(correo)) errores.push({ campo: 'correo', motivo: 'formato' });
  const nombre = typeof entrada.nombre === 'string' ? entrada.nombre.trim() : '';
  if (typeof entrada.nombre !== 'string') errores.push({ campo: 'nombre', motivo: 'tipo' });
  else if (!entre(nombre, 1, 120)) errores.push({ campo: 'nombre', motivo: 'longitud' });
  if (errores.length > 0) return { ok: false, errores };
  return { ok: true, valor: { correo, nombre } };
}

export interface NuevaMunicipalidadEntrada {
  readonly nombre: unknown;
  readonly pais: unknown;
  readonly demostracion: unknown;
}

/** `municipalidades.nombre` (3–120, 001), `municipalidades.pais` (ISO alfa-2) y la marca. */
export function validarNuevaMunicipalidad(
  entrada: NuevaMunicipalidadEntrada,
): ValidacionOperacion<{ nombre: string; pais: string; demostracion: boolean }> {
  const errores: ErrorCampoOperacion[] = [];
  const nombre = typeof entrada.nombre === 'string' ? entrada.nombre.trim() : '';
  if (typeof entrada.nombre !== 'string') errores.push({ campo: 'nombre', motivo: 'tipo' });
  else if (!entre(nombre, 3, 120)) errores.push({ campo: 'nombre', motivo: 'longitud' });
  const pais = typeof entrada.pais === 'string' ? entrada.pais : '';
  if (typeof entrada.pais !== 'string') errores.push({ campo: 'pais', motivo: 'tipo' });
  else if (!/^[a-z]{2}$/.test(pais)) errores.push({ campo: 'pais', motivo: 'formato' });
  if (typeof entrada.demostracion !== 'boolean') {
    errores.push({ campo: 'demostracion', motivo: 'tipo' });
  }
  if (errores.length > 0 || typeof entrada.demostracion !== 'boolean') {
    return { ok: false, errores };
  }
  return { ok: true, valor: { nombre, pais, demostracion: entrada.demostracion } };
}

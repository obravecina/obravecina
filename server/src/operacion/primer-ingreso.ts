import { randomBytes } from 'node:crypto';

/** Vida del enlace de primer ingreso de un operador (009 D-134): pasado ese plazo no sirve. */
export const VIDA_ENLACE_PRIMER_INGRESO_HORAS = 24;

/** Contraseña temporal de una invitación. Solo viaja en el enlace y nunca se registra. */
export function crearClaveTemporal(): string {
  return randomBytes(24).toString('base64url');
}

/**
 * Enlace a `/operacion/entrar`. Correo y clave van en el fragmento (`#`), que el navegador no envía
 * al servidor: ni los registros de acceso ni un proxy llegan a verlos. Con `origen`, el enlace es
 * absoluto; sin él, es la ruta de la SPA.
 */
export function armarEnlacePrimerIngreso(correo: string, clave: string, origen?: string): string {
  const fragmento = new URLSearchParams({ correo, clave }).toString();
  const base = origen ? origen.replace(/\/+$/, '') : '';
  return `${base}/operacion/entrar#${fragmento}`;
}

export function enlaceVigente(creadoEn: Date, ahora: Date): boolean {
  return ahora.getTime() < creadoEn.getTime() + VIDA_ENLACE_PRIMER_INGRESO_HORAS * 3600_000;
}

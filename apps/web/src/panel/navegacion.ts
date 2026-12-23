import {
  puedeAdministrar,
  puedeConsultarAuditoria,
  puedeGestionarCanales,
} from '@obravecina/domain';
import { seccionActual } from './seccion.js';
import type { SesionWeb } from './tipos.js';

export type ClaveSeccion = 'obras' | 'csv' | 'funcionarios' | 'configuracion';
export type ClaveSubConfig = 'general' | 'canales' | 'claves' | 'envios' | 'auditoria';

export interface SubpaginaNav {
  readonly id: ClaveSubConfig;
  readonly href: string;
  readonly clave: string;
}

export interface SeccionNav {
  readonly id: ClaveSeccion;
  readonly href: string;
  readonly clave: string;
  readonly subpaginas?: readonly SubpaginaNav[];
}

/**
 * Secciones del panel agrupadas en 1 fila (máximo 4) y subpáginas de Configuración (D-187, FR-010
 * a FR-012). Respeta exactamente las mismas condiciones de rol que antes armaban `enlacesNav`.
 */
export function gruposPanel(sesion: SesionWeb): SeccionNav[] {
  const esDemo = sesion.demostracion === true;
  const veFuncionarios = puedeAdministrar(sesion.rol) && !esDemo;
  const veIntegracion = puedeAdministrar(sesion.rol) && sesion.funcionarioPrueba !== true;
  const veAuditoria = puedeConsultarAuditoria(sesion.rol) || esDemo;
  const veCanales = puedeGestionarCanales(sesion.rol);

  const subpaginas: SubpaginaNav[] = [
    { id: 'general', href: '/panel/configuracion', clave: 'panel.configuracion.sub.general' },
  ];
  if (veCanales) {
    subpaginas.push({
      id: 'canales',
      href: '/panel/configuracion/preguntas',
      clave: 'panel.configuracion.sub.canales',
    });
  }
  if (veIntegracion) {
    subpaginas.push({
      id: 'claves',
      href: '/panel/integracion/claves',
      clave: 'panel.configuracion.sub.claves',
    });
    subpaginas.push({
      id: 'envios',
      href: '/panel/integracion/envios',
      clave: 'panel.configuracion.sub.envios',
    });
  }
  if (veAuditoria) {
    subpaginas.push({
      id: 'auditoria',
      href: '/panel/auditoria',
      clave: 'panel.configuracion.sub.auditoria',
    });
  }

  const secciones: SeccionNav[] = [{ id: 'obras', href: '/panel', clave: 'panel.seccion.obras' }];
  if (veIntegracion) {
    secciones.push({
      id: 'csv',
      href: '/panel/integracion/csv',
      clave: 'panel.seccion.csv',
    });
  }
  if (veFuncionarios) {
    secciones.push({
      id: 'funcionarios',
      href: '/panel/funcionarios',
      clave: 'panel.seccion.funcionarios',
    });
  }
  secciones.push({
    id: 'configuracion',
    href: '/panel/configuracion',
    clave: 'panel.seccion.configuracion',
    subpaginas,
  });

  return secciones;
}

/** Devuelve qué sección principal corresponde a la ruta actual (FR-011). */
export function seccionDeRuta(ruta: string, secciones: readonly SeccionNav[]): ClaveSeccion {
  const normal = ruta.replace(/\/+$/, '') || '/panel';
  for (const s of secciones) {
    if (s.subpaginas?.some((sub) => normal === sub.href || normal.startsWith(`${sub.href}/`))) {
      return s.id;
    }
  }
  const actual = seccionActual(normal, secciones);
  return secciones.find((s) => s.href === actual)?.id ?? 'obras';
}

/** Devuelve el `href` de la subpágina de Configuración más específica que coincide con la ruta. */
export function subpaginaDeRuta(ruta: string, subpaginas: readonly SubpaginaNav[]): string {
  return seccionActual(ruta, subpaginas);
}

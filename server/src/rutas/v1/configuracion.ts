import { Hono } from 'hono';
import type { RepositorioConfiguracion } from '@obravecina/ports';

export interface OpcionesConfiguracion {
  readonly configuracion: RepositorioConfiguracion;
}

/**
 * Rutas de configuración (009 US6): `/v1/panel/configuracion` (con la sesión del panel) y
 * `/v1/operacion/configuracion` (con `sesionOperador`). Sin rutas todavía.
 */
export function crearRutasConfiguracion(opciones: OpcionesConfiguracion) {
  void opciones;
  return new Hono();
}

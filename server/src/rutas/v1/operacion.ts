import { Hono } from 'hono';
import type { IdentidadFuncionarios, Reloj, RepositorioOperacion } from '@obravecina/ports';
import { sesionOperador, type VariablesOperador } from '../../middleware/sesion-operador.js';
import { sinRegistroDeCuerpo } from '../../middleware/sin-registro-de-cuerpo.js';
import { problema } from '../../problema.js';

export interface OpcionesOperacion {
  readonly identidad: IdentidadFuncionarios;
  readonly operacion: RepositorioOperacion;
  readonly reloj: Reloj;
}

/**
 * Rutas del panel de la instalación (`/v1/operacion`, 009 FR-001). Todas pasan por
 * `sesionOperador`; las rutas se suman en cada historia (US1 en adelante). Aquí no hay ninguna
 * que toque opiniones, comentarios, preguntas, casos ni fotos (FR-002).
 */
export function crearRutasOperacion({ identidad, operacion, reloj }: OpcionesOperacion) {
  const app = new Hono<VariablesOperador>();
  app.use('*', sinRegistroDeCuerpo());
  app.use('*', async (c, siguiente) => {
    c.header('Cache-Control', 'no-store');
    if (c.req.method !== 'GET' && c.req.header('Sec-Fetch-Site') === 'cross-site')
      return problema(c, 403, 'prohibido', 'Forbidden');
    await siguiente();
  });
  app.use('*', sesionOperador({ identidad, operacion, reloj }));
  return app;
}

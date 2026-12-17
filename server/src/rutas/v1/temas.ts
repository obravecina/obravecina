import { Hono } from 'hono';
import { problema } from '../../problema.js';
import type { DependenciasV1 } from './dependencias.js';
import { esUuid } from './validacion.js';

/**
 * `GET /api/v1/municipalidades/{municipalidadId}/temas` (T010; FR-005).
 * Solo temas activos, con texto en español y en inglés. No recibe datos del vecino.
 */
export function crearRutasTemas(d: DependenciasV1) {
  return new Hono().get('/:municipalidadId/temas', async (c) => {
    const municipalidadId = c.req.param('municipalidadId');
    if (!esUuid(municipalidadId) || !d.temas) {
      return problema(c, 404, 'no_encontrado', 'Not Found');
    }
    const temas = await d.temas.activosDe(municipalidadId);
    return c.json(
      temas.map((tema) => ({
        id: tema.id,
        textoEs: tema.textoEs,
        textoEn: tema.textoEn,
      })),
    );
  });
}

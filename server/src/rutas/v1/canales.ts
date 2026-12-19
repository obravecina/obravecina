import { Hono } from 'hono';
import { PERFIL_PAIS_PE } from '@obravecina/domain';
import { problema } from '../../problema.js';
import { esUuid } from './validacion.js';
import type { DependenciasV1 } from './dependencias.js';

/**
 * `GET /v1/municipalidades/{id}/canales` (006 FR-009, FR-019, D-81): canales oficiales activos de
 * la municipalidad más los teléfonos nacionales de emergencia del perfil de país. Son datos
 * públicos y llevan caché; la app ya trae los teléfonos de emergencia empaquetados y esta ruta
 * solo suma los de la municipalidad.
 * Citado: data-model.md `canales_oficiales.tipo`, `casos.barrera`.
 */
async function cuerpoCanales(d: DependenciasV1, municipalidadId: string) {
  const propios = ((await d.casos?.canalesActivos(municipalidadId)) ?? []).map((x) => ({
    tipo: x.tipo,
    ...(x.tema && { tema: x.tema }),
    nombreEs: x.nombreEs,
    nombreEn: x.nombreEn,
    ...(x.telefono && { telefono: x.telefono }),
    ...(x.enlace && { enlace: x.enlace }),
  }));
  const pais = PERFIL_PAIS_PE.canales.map((x) => ({
    tipo: x.tipo,
    nombreEs: x.nombre_es,
    nombreEn: x.nombre_en,
    telefono: x.telefono,
  }));
  return [...pais, ...propios];
}

export function crearRutasCanales(d: DependenciasV1) {
  return new Hono().get('/:id/canales', async (c) => {
    const id = c.req.param('id');
    if (!d.casos || !esUuid(id)) return problema(c, 404, 'no_encontrado', 'Not Found');
    c.header('Cache-Control', 'public, max-age=3600');
    return c.json(await cuerpoCanales(d, id));
  });
}

/**
 * `GET /v1/obras/{cui}/canales`: lo mismo por el CUI de la obra. El teléfono del vecino solo
 * conoce el CUI, así que esta es la ruta que usa la PWA (desvío menor del contrato: misma forma).
 */
export function crearRutaCanalesDeObra(d: DependenciasV1) {
  return new Hono().get('/:cui/canales', async (c) => {
    const obra = await d.casos?.obraParaCaso(c.req.param('cui'));
    if (!obra) return problema(c, 404, 'obra_no_encontrada', 'Not Found');
    c.header('Cache-Control', 'public, max-age=3600');
    return c.json(await cuerpoCanales(d, obra.municipalidadId));
  });
}

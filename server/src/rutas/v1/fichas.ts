import { createHash } from 'node:crypto';
import { coincideEtag } from './etag.js';
import { Hono } from 'hono';
import type { FichaObraCaso } from '@obravecina/ports';
import { problema } from '../../problema.js';
import type { DependenciasV1 } from './dependencias.js';

/**
 * Ficha oficial de la obra (006 FR-004, D-80). Son datos públicos, así que la ruta lleva caché.
 * Si la lectura falla responde la última ficha que leyó con su fecha de datos (`datosAl`), o
 * `null` si nunca leyó ninguna: la pantalla dice entonces "La ficha oficial no está disponible".
 */

export function vistaFicha(f: FichaObraCaso | null) {
  return f
    ? {
        queSeConstruye: f.queSeConstruye,
        ejecutor: f.ejecutor,
        monto: f.monto,
        moneda: f.moneda,
        plazoInicio: f.plazoInicio,
        plazoFin: f.plazoFin,
        avancePct: f.avancePct,
        fuente: f.fuente,
        datosAl: f.datosAl.toISOString(),
      }
    : null;
}

export function crearRutaAreaObra(d: DependenciasV1) {
  return new Hono().get('/:cui/area', async (c) => {
    const obra = await d.puntos.areaDeObra(c.req.param('cui'));
    if (!obra) return problema(c, 404, 'obra_no_encontrada', 'Not Found');
    const { cui, area } = obra;
    const hash = createHash('sha256').update(JSON.stringify(area)).digest('hex').slice(0, 32);
    const etag = `"${hash}"`;
    c.header('Cache-Control', 'public, max-age=300');
    c.header('ETag', `W/${etag}`);
    if (coincideEtag(c.req.header('If-None-Match'), etag)) return c.body(null, 304);
    return c.json({ cui, area });
  });
}

export function crearRutaFicha(d: DependenciasV1) {
  const ultima = new Map<string, FichaObraCaso | null>();
  return new Hono().get('/:cui/ficha', async (c) => {
    const repo = d.casos;
    if (!repo) return problema(c, 404, 'no_encontrado', 'Not Found');
    const cui = c.req.param('cui');
    let ficha: FichaObraCaso | null;
    try {
      const obra = await repo.obraParaCaso(cui);
      if (!obra) return problema(c, 404, 'obra_no_encontrada', 'Not Found');
      ficha = obra.ficha;
      ultima.set(cui, ficha);
    } catch {
      ficha = ultima.get(cui) ?? null;
    }
    c.header('Cache-Control', 'public, max-age=300');
    return c.json(vistaFicha(ficha));
  });
}

/**
 * `GET /v1/obras/{cui}/preguntas-frecuentes` (006 FR-023, FR-025): solo las `publicada`. Con
 * `lang=en`, el inglés solo sale si una persona lo aprobó; si no, el texto en español con la
 * marca `publicadaEnEspanol` ("Published in Spanish"). Nunca lleva el caso de origen (FR-024).
 */
export function crearRutaPreguntasFrecuentes(d: DependenciasV1) {
  return new Hono().get('/:cui/preguntas-frecuentes', async (c) => {
    const { casos, preguntasFrecuentes } = d;
    if (!casos || !preguntasFrecuentes) return problema(c, 404, 'no_encontrado', 'Not Found');
    const lang = c.req.query('lang') ?? 'es';
    if (lang !== 'es' && lang !== 'en') return problema(c, 400, 'pedido_invalido', 'Bad Request');
    const cui = c.req.param('cui');
    if (!(await casos.obraParaCaso(cui)))
      return problema(c, 404, 'obra_no_encontrada', 'Not Found');
    const lista = await preguntasFrecuentes.publicadas(cui);
    c.header('Cache-Control', 'public, max-age=300');
    return c.json(
      lista.map((f) => {
        if (lang === 'en' && f.preguntaEn !== null && f.respuestaEn !== null) {
          return {
            pregunta: f.preguntaEn,
            respuesta: f.respuestaEn,
            idioma: 'en',
            traduccionAprobada: true,
          };
        }
        return {
          pregunta: f.preguntaEs,
          respuesta: f.respuestaEs,
          idioma: 'es',
          ...(lang === 'en' && { publicadaEnEspanol: true }),
        };
      }),
    );
  });
}

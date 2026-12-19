import { Hono } from 'hono';
import type { Context, MiddlewareHandler } from 'hono';
import {
  CUI_PATRON_DEMO,
  CUI_PATRON_PE,
  cabecerasCachePublica,
  numeroVigente,
  resumenApi,
  timeLapseApi,
} from '@obravecina/domain';
import type { FilaInstantanea } from '@obravecina/ports';
import { claveOpcional, type VariablesClave } from '../../middleware/clave-cliente.js';
import { limitesApi } from '../../middleware/limites-api.js';
import { idiomaDe, problemaApi } from '../../problema.js';
import { origenDelPedido } from '../../publica/origen.js';
import type { DependenciasV1 } from './dependencias.js';
import { conCabecerasPublicas } from './publica.js';

/**
 * Lecturas públicas de la API (008 US2; FR-004 a FR-007, D-120): el resumen de la obra y el
 * time-lapse de un punto, por CUI. Salen de la instantánea de 007 (`RepositorioPaginaPublica.leer`
 * y nada más): ni fuentes oficiales ni tablas privadas. Sin clave o con clave el cuerpo es el
 * mismo; la clave solo cambia el límite de uso. Nunca emiten cookies.
 */

const CUI_DEMO = new RegExp(CUI_PATRON_DEMO);
const CUI_PE = new RegExp(CUI_PATRON_PE);
const CODIGO_PUNTO = /^[A-Z0-9]{8}$/;

/** `If-None-Match` de la petición contra un `ETag` entre comillas (acepta `W/` y listas). */
function coincideEtag(cabecera: string | undefined, etag: string): boolean {
  if (!cabecera) return false;
  if (cabecera.trim() === '*') return true;
  return cabecera.split(',').some((x) => x.trim().replace(/^W\//, '') === etag);
}

const cuiValido = (cui: string) => CUI_DEMO.test(cui) || CUI_PE.test(cui);

const PREFLIGHT = {
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Accept-Language, If-None-Match',
  'Access-Control-Max-Age': '86400',
} as const;

/**
 * CORS de las lecturas (`Access-Control-Allow-Origin: *`, CORP cruzada, sin `Set-Cookie`) y las
 * cabeceras que una web puede leer: `ETag` y los límites. Va en `app.ts` antes de `secureHeaders`,
 * como `conCabecerasPublicas`, para que sus cabeceras finales ganen.
 */
export const conCabecerasApiPublica: MiddlewareHandler = (c, siguiente) =>
  conCabecerasPublicas(c, async () => {
    await siguiente();
    c.res.headers.set(
      'Access-Control-Expose-Headers',
      'ETag, RateLimit, RateLimit-Policy, Retry-After',
    );
  });

export function crearRutasApiPublica(d: DependenciasV1) {
  const app = new Hono<{ Variables: VariablesClave }>();
  const { paginaPublica, clavesApi, contadorLimites, origen } = d;
  if (!paginaPublica || !clavesApi || !contadorLimites || !origen) return app;

  const clave = claveOpcional({ claves: clavesApi, reloj: d.reloj });
  const limites = limitesApi({
    contador: contadorLimites,
    claves: d.claves,
    reloj: d.reloj,
    origen,
  });

  for (const ruta of ['/:cui/resumen', '/:cui/puntos/:codigo/time-lapse']) {
    app.options(ruta, (c) => c.body(null, 204, PREFLIGHT));
  }

  /** 200 con caché y `ETag` (versión de la instantánea e idioma), o 304 si el cliente ya lo tiene. */
  function responder(c: Context, fila: FilaInstantanea, idioma: string, cuerpo: () => object) {
    const etag = `"${fila.version}-${idioma}"`;
    c.header(
      'Cache-Control',
      cabecerasCachePublica(numeroVigente('publica.actualizacion_max_min')),
    );
    c.header('ETag', etag);
    c.header('Vary', 'Accept-Language');
    if (coincideEtag(c.req.header('If-None-Match'), etag)) return c.body(null, 304);
    return c.json(cuerpo());
  }

  app.get('/:cui/resumen', clave, limites, async (c) => {
    const cui = c.req.param('cui');
    if (!cuiValido(cui)) return problemaApi(c, 400, 'cui_invalido');
    const fila = await paginaPublica.leer(cui);
    if (!fila) return problemaApi(c, 404, 'no_encontrado');
    const idioma = idiomaDe(c);
    return responder(c, fila, idioma, () =>
      resumenApi(fila.datos, origenDelPedido(c.req.raw), idioma),
    );
  });

  app.get('/:cui/puntos/:codigo/time-lapse', clave, limites, async (c) => {
    const cui = c.req.param('cui');
    if (!cuiValido(cui)) return problemaApi(c, 400, 'cui_invalido');
    const codigo = c.req.param('codigo');
    if (!CODIGO_PUNTO.test(codigo)) return problemaApi(c, 404, 'no_encontrado');
    const fila = await paginaPublica.leer(cui);
    if (!fila) return problemaApi(c, 404, 'no_encontrado');
    const cuerpo = timeLapseApi(fila.datos, codigo, origenDelPedido(c.req.raw));
    if (!cuerpo) return problemaApi(c, 404, 'no_encontrado');
    return responder(c, fila, idiomaDe(c), () => cuerpo);
  });

  return app;
}

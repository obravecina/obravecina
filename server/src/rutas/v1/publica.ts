import { Hono } from 'hono';
import type { Context, MiddlewareHandler } from 'hono';
import {
  cabecerasCachePublica,
  cuadrosDePunto,
  debeRegenerarAlLeer,
  numeroVigente,
  objetoReducido,
  obraEnLista,
  vistaPublica,
} from '@obravecina/domain';
import { codigosDePaises, patronIdentificadorObra } from '@obravecina/domain/paises';
import type { FilaInstantanea } from '@obravecina/ports';
import { problema } from '../../problema.js';
import { regenerarInstantanea } from '../../publica/regenerar.js';
import type { DependenciasV1 } from './dependencias.js';

/**
 * Rutas públicas de la página de la obra (007; contracts/publica.openapi.yaml). Solo lectura, sin
 * cuenta ni cookies, y todo sale de la instantánea (D-93): la ruta no llama a ninguna fuente oficial
 * ni lee comentarios, casos o propuestas. Las imágenes salen de las versiones livianas, nunca del
 * objeto de `aprobadas/` (D-95): una clave que no está en `versiones_reducidas` es 404.
 */

const NOMBRE_IMAGEN = /^([A-Za-z0-9_-]{22})-(480|1280)\.webp$/;
const CODIGO_PUNTO = /^[A-Z0-9]{8}$/;

/** Obras por página de `GET /publica/obras` (D-152, valor del contrato). */
const POR_PAGINA = 12;

/** `desde` es válido si cumple el patrón del identificador de obra de algún perfil registrado. */
function esCursorValido(desde: string): boolean {
  if (desde.length > 64) return false;
  return codigosDePaises().some((pais) => new RegExp(patronIdentificadorObra(pais)).test(desde));
}

/** Cabecera de caché de las respuestas 200; toda cifra sale de `publica.actualizacion_max_min`. */
function cacheControl(): string {
  return cabecerasCachePublica(numeroVigente('publica.actualizacion_max_min'));
}

/** `If-None-Match` de la petición contra un `ETag` entre comillas (acepta `W/` y listas). */
function coincideEtag(cabecera: string | undefined, etag: string): boolean {
  if (!cabecera) return false;
  if (cabecera.trim() === '*') return true;
  return cabecera.split(',').some((x) => x.trim().replace(/^W\//, '') === etag);
}

/**
 * Cabeceras que van en toda respuesta pública. Se aplica por fuera de `secureHeaders` (que pone
 * `Cross-Origin-Resource-Policy: same-origin` a todo `/api`) para que la página, el marco y otras
 * webs puedan leer la API y las imágenes. Nunca `Set-Cookie`.
 */
export const conCabecerasPublicas: MiddlewareHandler = async (c, next) => {
  await next();
  c.res.headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  c.res.headers.set('Access-Control-Allow-Origin', '*');
  c.res.headers.delete('Access-Control-Allow-Credentials');
  c.res.headers.delete('Set-Cookie');
};

export function crearRutasPublica(d: DependenciasV1) {
  const app = new Hono();
  /** Última instantánea leída de cada obra: se sirve si el repositorio falla (FR-011). */
  const ultimas = new Map<string, FilaInstantanea>();

  /**
   * La instantánea de la obra, o `undefined` si no hay obra visible. D-94 camino 2: si está sucia
   * y ya pasó `publica.actualizacion_max_min`, la regenera una sola vez (CAS por `version`); y si
   * todavía no existe, la crea con el primer pedido de una obra visible.
   */
  async function instantanea(cui: string): Promise<FilaInstantanea | undefined | 'error'> {
    const { paginaPublica } = d;
    if (!paginaPublica) return undefined;
    try {
      let fila = await paginaPublica.leer(cui);
      const ahora = d.reloj.ahora();
      const maxMin = numeroVigente('publica.actualizacion_max_min');
      if (fila && debeRegenerarAlLeer(fila, ahora, maxMin)) {
        const obraId = await paginaPublica.obraDeCui(cui);
        if (obraId) {
          const r = await regenerarInstantanea(
            { paginaPublica, reloj: d.reloj },
            obraId,
            fila.version,
          );
          fila = r.fila ?? fila;
        }
      } else if (!fila) {
        const obraId = await paginaPublica.obraDeCui(cui);
        if (obraId) {
          const r = await regenerarInstantanea({ paginaPublica, reloj: d.reloj }, obraId);
          fila = r.fila;
        }
      }
      if (fila) ultimas.set(cui, fila);
      else ultimas.delete(cui);
      return fila;
    } catch {
      return ultimas.get(cui) ?? 'error';
    }
  }

  /** 200 con caché y `ETag`, o 304 si el cliente ya tiene esa versión. */
  function responder(c: Context, fila: FilaInstantanea, cuerpo: () => unknown): Response {
    const etag = `"${fila.version}"`;
    c.header('Cache-Control', cacheControl());
    c.header('ETag', etag);
    if (coincideEtag(c.req.header('If-None-Match'), etag)) return c.body(null, 304);
    return c.json(cuerpo() as object);
  }

  /**
   * Lista pública de obras (010 FR-015, FR-016): solo salen de `instantaneas_publicas`, de a 12 y
   * por CUI. Sin `ETag` (cambia con cualquier obra) y sin regenerar nada.
   */
  app.get('/obras', async (c) => {
    const { paginaPublica } = d;
    if (!paginaPublica) return problema(c, 404, 'no_encontrado', 'Not Found');
    const desde = c.req.query('desde');
    if (desde !== undefined && !esCursorValido(desde)) {
      return problema(c, 400, 'pedido_invalido', 'Bad Request');
    }
    let filas: readonly FilaInstantanea[];
    try {
      // Una fila de más dice si hay página siguiente.
      filas = await paginaPublica.listar(desde, POR_PAGINA + 1);
    } catch {
      return problema(c, 503, 'no_disponible', 'Service Unavailable');
    }
    const pagina = filas.slice(0, POR_PAGINA).map((f) => obraEnLista(f.datos));
    const ultima = pagina.at(-1);
    c.header('Cache-Control', cacheControl());
    return c.json({
      obras: pagina,
      siguiente: filas.length > POR_PAGINA && ultima ? ultima.cui : null,
    });
  });

  app.get('/obras/:cui', async (c) => {
    if (!d.paginaPublica) return problema(c, 404, 'no_encontrado', 'Not Found');
    const lang = c.req.query('lang');
    if (lang !== 'es' && lang !== 'en') return problema(c, 400, 'pedido_invalido', 'Bad Request');
    const fila = await instantanea(c.req.param('cui'));
    if (fila === 'error') return problema(c, 503, 'no_disponible', 'Service Unavailable');
    if (!fila) return problema(c, 404, 'obra_no_encontrada', 'Not Found');
    return responder(c, fila, () => vistaPublica(fila.datos, lang));
  });

  app.get('/obras/:cui/puntos/:codigo/cuadros', async (c) => {
    if (!d.paginaPublica) return problema(c, 404, 'no_encontrado', 'Not Found');
    const codigo = c.req.param('codigo');
    if (!CODIGO_PUNTO.test(codigo)) return problema(c, 404, 'punto_no_encontrado', 'Not Found');
    const fila = await instantanea(c.req.param('cui'));
    if (fila === 'error') return problema(c, 503, 'no_disponible', 'Service Unavailable');
    if (!fila) return problema(c, 404, 'obra_no_encontrada', 'Not Found');
    const cuadros = cuadrosDePunto(fila.datos, codigo);
    if (!cuadros) return problema(c, 404, 'punto_no_encontrado', 'Not Found');
    return responder(c, fila, () => ({ codigo, total: cuadros.length, cuadros }));
  });

  app.get('/imagenes/:nombre', async (c) => {
    const { reducidas, almacen } = d;
    if (!reducidas || !almacen) return problema(c, 404, 'no_encontrado', 'Not Found');
    const nombre = c.req.param('nombre');
    const partes = NOMBRE_IMAGEN.exec(nombre);
    const clave = partes?.[1];
    const ancho = Number(partes?.[2]);
    if (!clave) return problema(c, 404, 'no_encontrado', 'Not Found');
    // Sin fila en `versiones_reducidas` (foto retirada o inexistente) no se sirve nada, aunque el
    // objeto siga en el almacén.
    if (!(await reducidas.porClave(clave))) return problema(c, 404, 'no_encontrado', 'Not Found');
    // La clave es única y el contenido no cambia: el nombre basta como `ETag`.
    const etag = `"${nombre}"`;
    const cabeceras = { 'Cache-Control': cacheControl(), ETag: etag };
    if (coincideEtag(c.req.header('If-None-Match'), etag)) {
      return new Response(null, { status: 304, headers: cabeceras });
    }
    const bytes = await almacen.leer(objetoReducido(clave, ancho));
    if (!bytes) return problema(c, 404, 'no_encontrado', 'Not Found');
    return new Response(Buffer.from(bytes), {
      status: 200,
      headers: { 'Content-Type': 'image/webp', ...cabeceras },
    });
  });

  return app;
}

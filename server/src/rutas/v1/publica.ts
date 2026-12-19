import { Hono } from 'hono';
import type { MiddlewareHandler } from 'hono';
import { cuadrosDePunto, numeroVigente, objetoReducido, vistaPublica } from '@obravecina/domain';
import { problema } from '../../problema.js';
import type { DependenciasV1 } from './dependencias.js';

/**
 * Rutas públicas de la página de la obra (007; contracts/publica.openapi.yaml). Solo lectura, sin
 * cuenta ni cookies, y todo sale de la instantánea (D-93): la ruta no llama a ninguna fuente oficial
 * ni lee comentarios, casos o propuestas. Las imágenes salen de las versiones livianas, nunca del
 * objeto de `aprobadas/` (D-95): una clave que no está en `versiones_reducidas` es 404.
 */

const NOMBRE_IMAGEN = /^([A-Za-z0-9_-]{22})-(480|1280)\.webp$/;
const CODIGO_PUNTO = /^[A-Z0-9]{8}$/;

/**
 * Cabecera de caché de las respuestas 200. Toda cifra sale de `publica.actualizacion_max_min`
 * (D-100, principio XIII): 12, 48 y 17280 veces ese valor en minutos → con 5, 60 s, 240 s y 24 h.
 */
function cacheControl(): string {
  const maxMin = numeroVigente('publica.actualizacion_max_min');
  return `public, max-age=${maxMin * 12}, s-maxage=${maxMin * 48}, stale-if-error=${maxMin * 17280}`;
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

  app.get('/obras/:cui', async (c) => {
    const { paginaPublica } = d;
    if (!paginaPublica) return problema(c, 404, 'no_encontrado', 'Not Found');
    const lang = c.req.query('lang');
    if (lang !== 'es' && lang !== 'en') return problema(c, 400, 'pedido_invalido', 'Bad Request');
    const fila = await paginaPublica.leer(c.req.param('cui'));
    if (!fila) return problema(c, 404, 'obra_no_encontrada', 'Not Found');
    c.header('Cache-Control', cacheControl());
    return c.json(vistaPublica(fila.datos, lang));
  });

  app.get('/obras/:cui/puntos/:codigo/cuadros', async (c) => {
    const { paginaPublica } = d;
    if (!paginaPublica) return problema(c, 404, 'no_encontrado', 'Not Found');
    const codigo = c.req.param('codigo');
    if (!CODIGO_PUNTO.test(codigo)) return problema(c, 404, 'punto_no_encontrado', 'Not Found');
    const fila = await paginaPublica.leer(c.req.param('cui'));
    if (!fila) return problema(c, 404, 'obra_no_encontrada', 'Not Found');
    const cuadros = cuadrosDePunto(fila.datos, codigo);
    if (!cuadros) return problema(c, 404, 'punto_no_encontrado', 'Not Found');
    c.header('Cache-Control', cacheControl());
    return c.json({ codigo, total: cuadros.length, cuadros });
  });

  app.get('/imagenes/:nombre', async (c) => {
    const { reducidas, almacen } = d;
    if (!reducidas || !almacen) return problema(c, 404, 'no_encontrado', 'Not Found');
    const partes = NOMBRE_IMAGEN.exec(c.req.param('nombre'));
    const clave = partes?.[1];
    const ancho = Number(partes?.[2]);
    if (!clave) return problema(c, 404, 'no_encontrado', 'Not Found');
    // Sin fila en `versiones_reducidas` (foto retirada o inexistente) no se sirve nada, aunque el
    // objeto siga en el almacén.
    if (!(await reducidas.porClave(clave))) return problema(c, 404, 'no_encontrado', 'Not Found');
    const bytes = await almacen.leer(objetoReducido(clave, ancho));
    if (!bytes) return problema(c, 404, 'no_encontrado', 'Not Found');
    return new Response(Buffer.from(bytes), {
      status: 200,
      headers: { 'Content-Type': 'image/webp', 'Cache-Control': cacheControl() },
    });
  });

  return app;
}

import { Hono } from 'hono';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { secureHeaders } from 'hono/secure-headers';

/**
 * API de ObraVecina (001/research.md D-01 y D-02). Vive bajo /api: el adaptador de Node.js de
 * Amplify conserva el prefijo. No depende de ninguna nube: los adaptadores se inyectan desde
 * main y el contenedor (D-05).
 */
export interface OpcionesApp {
  /** URL del backend que la PWA llama desde el navegador; se permite en connect-src. */
  readonly urlBackend?: string;
}

/** Error en formato Problema (RFC 9457), con un código estable para el cliente. */
function problema(c: Context, status: ContentfulStatusCode, codigo: string, title: string) {
  return c.body(JSON.stringify({ type: 'about:blank', title, status, codigo }), status, {
    'Content-Type': 'application/problem+json; charset=utf-8',
  });
}

export function crearApp(opciones: OpcionesApp = {}) {
  const connectSrc = ["'self'", ...(opciones.urlBackend ? [opciones.urlBackend] : [])];
  const app = new Hono().basePath('/api');

  app.use(
    '*',
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        connectSrc,
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        workerSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"],
      },
      strictTransportSecurity: 'max-age=63072000; includeSubDomains',
      xFrameOptions: 'DENY',
      referrerPolicy: 'no-referrer',
    }),
  );

  app.get('/salud', (c) => c.json({ estado: 'ok' }));

  app.notFound((c) => problema(c, 404, 'no_encontrado', 'Not Found'));
  app.onError((_error, c) => problema(c, 500, 'error_interno', 'Internal Server Error'));

  return app;
}

import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { problema } from './problema.js';

/**
 * API de ObraVecina (001/research.md D-01 y D-02). Vive bajo /api: el adaptador de Node.js de
 * Amplify conserva el prefijo. No depende de ninguna nube: los adaptadores se inyectan desde
 * main y el contenedor (D-05).
 */
export interface OpcionesApp {
  /** URL del backend que la PWA llama desde el navegador; se permite en connect-src. */
  readonly urlBackend?: string;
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

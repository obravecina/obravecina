import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';

/** Crea la app sin depender de ninguna nube; los adaptadores se inyectan desde main. */
export function crearApp(): Hono {
  const app = new Hono();
  app.use('*', secureHeaders());
  app.get('/salud', (c) => c.json({ estado: 'ok' }));
  return app;
}

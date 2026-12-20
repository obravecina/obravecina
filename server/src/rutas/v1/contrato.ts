import { Hono } from 'hono';
import openapi from '../../contrato/openapi.v1.json' with { type: 'json' };

/**
 * `GET /api/v1/openapi.json` (008 FR-001): el documento OpenAPI 3.1 de la API pública, el mismo
 * que viaja dentro del paquete. Sin sesión ni clave; es un archivo estático, así que se guarda en
 * caché pública y nunca emite cookies.
 */
export function crearRutaContrato() {
  const app = new Hono();
  app.get('/openapi.json', (c) =>
    c.json(openapi, 200, {
      'Cache-Control': 'public, max-age=3600',
      'Access-Control-Allow-Origin': '*',
    }),
  );
  return app;
}

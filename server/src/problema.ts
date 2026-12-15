import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** Error en formato Problema (RFC 9457), con un código estable para el cliente. */
export function problema(c: Context, status: ContentfulStatusCode, codigo: string, title: string) {
  return c.body(JSON.stringify({ type: 'about:blank', title, status, codigo }), status, {
    'Content-Type': 'application/problem+json; charset=utf-8',
  });
}

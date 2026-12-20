import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import {
  problema as armarProblema,
  problemaValidacion,
  type ErrorCampo,
  type IdiomaProblema,
} from '@obravecina/domain';
import { catalogo, idiomaDeAccept } from './i18n/index.js';

const TIPO = 'application/problem+json; charset=utf-8';

export function idiomaDe(c: Context): IdiomaProblema {
  return idiomaDeAccept(c.req.header('Accept-Language'));
}

/**
 * Error en formato Problema (RFC 9457), con un código estable para el cliente. Los códigos del
 * catálogo de la API (008) salen con `type` propio y el `title` en el idioma de `Accept-Language`;
 * los demás conservan la forma de siempre con el `title` que da quien llama.
 */
export function problema(c: Context, status: ContentfulStatusCode, codigo: string, title: string) {
  const idioma = idiomaDe(c);
  const cuerpo = catalogo(idioma).problemas[codigo]
    ? armarProblema(codigo, status, idioma)
    : { type: 'about:blank', title, status, codigo };
  return c.body(JSON.stringify(cuerpo), status, { 'Content-Type': TIPO });
}

/** Error de la API pública (008): `title` y `detail` del catálogo en el idioma del pedido. */
export function problemaApi(
  c: Context,
  status: ContentfulStatusCode,
  codigo: string,
  encabezados: Readonly<Record<string, string>> = {},
) {
  const idioma = idiomaDe(c);
  const texto = catalogo(idioma).problemas[codigo];
  return c.body(JSON.stringify(armarProblema(codigo, status, idioma, texto?.detalle)), status, {
    ...encabezados,
    'Content-Type': TIPO,
  });
}

/** `422 datos_invalidos` con todos los errores por campo. El detalle de cada uno sale del catálogo si el dominio no lo tradujo. */
export function problemaValidacionApi(c: Context, errores: readonly ErrorCampo[], fila?: number) {
  const idioma = idiomaDe(c);
  const campos = catalogo(idioma).campos;
  const traducidos = errores.map((e) => ({ ...e, detalle: campos[e.codigo] ?? e.detalle }));
  return c.body(JSON.stringify(problemaValidacion(traducidos, idioma, fila)), 422, {
    'Content-Type': TIPO,
  });
}

import type { RouteHandlerCallback, RouteHandlerCallbackOptions } from 'workbox-core';

/** `/insertar/…` es el marco para otras webs (007 US5): sus cabeceras nunca se tocan (014 FR-009). */
export const esRutaMarco = (ruta: string) => ruta.startsWith('/insertar/');

/**
 * La única ruta del service worker que acepta otro origen: la silueta firmada, para la captura sin
 * conexión (001 D-24). Solo del propio origen o de los orígenes del bucket de fotos (014 D-199):
 * cualquier otro pedido de otro origen (versiones reducidas, terceros) va directo a la red.
 */
export function esSiluetaCacheable(
  url: URL,
  origenPropio: string,
  origenesFotos: readonly string[],
): boolean {
  if (!url.pathname.endsWith('-silueta.webp')) return false;
  return url.origin === origenPropio || origenesFotos.includes(url.origin);
}

/**
 * Envuelve el manejador de navegación del service worker (014 D-193): la copia en caché de
 * `index.html` sale con las cabeceras de la política (CSP con `frame-ancestors 'none'`, COOP, COEP,
 * `Permissions-Policy`, `Referrer-Policy`), que una visita sin servidor perdería (FR-005).
 *
 * Doble barrera para el marco (D-198): `/insertar/` ya está en la `denylist` del `NavigationRoute`;
 * si aun así llegara aquí, va a la red sin pasar por la copia ni cambiar ninguna cabecera.
 */
export function navegacionConCabeceras(
  manejador: RouteHandlerCallback,
  cabeceras: Readonly<Record<string, string>>,
): (opciones: RouteHandlerCallbackOptions) => Promise<Response> {
  return async (opciones) => {
    if (esRutaMarco(opciones.url.pathname)) return fetch(opciones.request);
    const respuesta = await manejador(opciones);
    if (respuesta.type === 'opaque' || respuesta.status !== 200) return respuesta;
    const conPolitica = new Headers(respuesta.headers);
    for (const [nombre, valor] of Object.entries(cabeceras)) conPolitica.set(nombre, valor);
    return new Response(respuesta.body, {
      status: respuesta.status,
      statusText: respuesta.statusText,
      headers: conPolitica,
    });
  };
}

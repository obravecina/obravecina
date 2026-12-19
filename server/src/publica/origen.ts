const HOST_VALIDO = /^[a-z0-9.-]+(:\d{1,5})?$/i;

/**
 * Origen público del pedido. Detrás de CloudFront el servidor ve `http` y su propio host, así que
 * se respetan `X-Forwarded-Proto` y `X-Forwarded-Host` (el primer valor de cada lista) cuando son
 * válidos; si no, el origen de la URL del pedido.
 */
export function origenDelPedido(pedido: Request): string {
  const url = new URL(pedido.url);
  const proto = pedido.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  const host = pedido.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const esquema = proto === 'https' || proto === 'http' ? proto : url.protocol.replace(':', '');
  return `${esquema}://${host && HOST_VALIDO.test(host) ? host : url.host}`;
}

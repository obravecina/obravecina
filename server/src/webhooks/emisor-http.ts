import { isIPv6 } from 'node:net';
import { Agent, request } from 'undici';
import type { EmisorWebhook, PedidoEnvioWebhook, ResultadoEnvioWebhook } from '@obravecina/ports';

/**
 * Un POST a un receptor de webhook (D-114, FR-009). Conecta **a la IP ya validada** por el
 * despachador —la URL lleva la IP, no el nombre—, con el nombre en SNI y en `Host`, así que un
 * cambio de DNS entre la validación y la conexión no sirve (DNS rebinding). No sigue
 * redirecciones (un 3xx es un fallo), respeta el tiempo máximo del pedido y solo lee el código de
 * estado: el cuerpo de la respuesta se descarta sin guardarlo.
 */
export const USER_AGENT_WEBHOOKS = 'ObraVecina-Webhooks/1';

export interface OpcionesEmisorHttp {
  /**
   * Autoridades de confianza adicionales (PEM). Solo suma confianza, nunca quita la verificación
   * del certificado; lo usan las pruebas con un servidor HTTPS local.
   */
  readonly ca?: string;
}

/** Los encabezados que fija el emisor; el despachador no puede cambiarlos. */
const RESERVADOS = new Set([
  'host',
  'user-agent',
  'content-length',
  'connection',
  'transfer-encoding',
]);

export class EmisorHttp implements EmisorWebhook {
  readonly #opciones: OpcionesEmisorHttp;

  constructor(opciones: OpcionesEmisorHttp = {}) {
    this.#opciones = opciones;
  }

  async enviar(pedido: PedidoEnvioWebhook): Promise<ResultadoEnvioWebhook> {
    const ip = isIPv6(pedido.ip) ? `[${pedido.ip}]` : pedido.ip;
    const url = `https://${ip}:${pedido.puerto}${pedido.ruta}`;
    const encabezados: Record<string, string> = {};
    for (const [k, v] of Object.entries(pedido.encabezados)) {
      if (!RESERVADOS.has(k.toLowerCase())) encabezados[k] = v;
    }
    encabezados['host'] = pedido.puerto === 443 ? pedido.host : `${pedido.host}:${pedido.puerto}`;
    encabezados['user-agent'] = USER_AGENT_WEBHOOKS;

    const limiteMs = Math.max(1, Math.round(pedido.tiempoMaxS * 1000));
    // Un agente por envío: no se reutiliza una conexión hecha a otra IP ni a otro receptor.
    const agente = new Agent({
      connections: 1,
      pipelining: 0,
      keepAliveTimeout: 1,
      connect: {
        servername: pedido.host,
        rejectUnauthorized: true,
        ...(this.#opciones.ca && { ca: this.#opciones.ca }),
      },
    });
    try {
      const r = await request(url, {
        method: 'POST',
        headers: encabezados,
        body: pedido.cuerpo,
        dispatcher: agente,
        signal: AbortSignal.timeout(limiteMs),
        headersTimeout: limiteMs,
        bodyTimeout: limiteMs,
      });
      r.body.destroy();
      if (r.statusCode >= 300 && r.statusCode < 400) return { fallo: 'redireccion' };
      return { codigo: r.statusCode };
    } catch (e) {
      const nombre = (e as { name?: string }).name ?? '';
      const codigo = (e as { code?: string }).code ?? '';
      if (
        nombre === 'TimeoutError' ||
        nombre === 'AbortError' ||
        codigo === 'UND_ERR_HEADERS_TIMEOUT' ||
        codigo === 'UND_ERR_BODY_TIMEOUT' ||
        codigo === 'UND_ERR_CONNECT_TIMEOUT'
      )
        return { fallo: 'tiempo' };
      return { fallo: 'red' };
    } finally {
      await agente.close().catch(() => undefined);
    }
  }
}

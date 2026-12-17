import type { EntradaCola, ResultadoEnvio } from './cola.js';

/**
 * Envío de una foto de la cola (T053; contracts/captura.openapi.yaml): reserva en la API, sube el
 * archivo con el POST firmado (los campos primero y el archivo al final) y confirma.
 *
 * - `enviada`: quedó en la cuarentena;
 * - `rechazada`: la API dijo que no y repetir no cambia nada (400, 404, 409 o 422 al reservar);
 * - `reintentar`: falta de red, error del servidor, límite de pedidos o archivo aún no recibido.
 */

export interface OpcionesEnvio {
  readonly fetch?: typeof fetch;
  /** Prefijo de la API. */
  readonly base?: string;
  /** `false` en el envío directo al terminar la captura, sin pasar por la cola (FR-018). */
  readonly desdeCola?: boolean;
}

interface Reservada {
  readonly capturaId: string;
  readonly subida: { readonly url: string; readonly campos: Readonly<Record<string, string>> };
}

const RECHAZOS_DEFINITIVOS = new Set([400, 404, 409, 422]);

const pedidoJson = (cuerpo: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(cuerpo),
});

export async function enviarEntrada(
  entrada: Pick<
    EntradaCola,
    | 'puntoCodigo'
    | 'ubicacion'
    | 'capturadaEn'
    | 'modoGuia'
    | 'capturaManual'
    | 'foto'
    | 'zonasAuto'
    | 'zonasVecino'
    | 'versionDetectoresTel'
    | 'placasBajoMeta'
  >,
  tokenDispositivo: string,
  { fetch: f = fetch, base = '/api', desdeCola = true }: OpcionesEnvio = {},
): Promise<ResultadoEnvio> {
  try {
    const reserva = await f(
      `${base}/v1/capturas`,
      pedidoJson({
        puntoCodigo: entrada.puntoCodigo,
        tokenDispositivo,
        ubicacion: entrada.ubicacion,
        capturadaEn: entrada.capturadaEn,
        modoGuia: entrada.modoGuia,
        capturaManual: entrada.capturaManual,
        desdeCola,
        tipoMime: entrada.foto.type,
        bytes: entrada.foto.size,
        ...(entrada.zonasAuto !== undefined && { zonasAuto: entrada.zonasAuto }),
        ...(entrada.zonasVecino !== undefined && { zonasVecino: entrada.zonasVecino }),
        ...(entrada.versionDetectoresTel !== undefined && {
          versionDetectoresTel: entrada.versionDetectoresTel,
        }),
        ...(entrada.placasBajoMeta !== undefined && { placasBajoMeta: entrada.placasBajoMeta }),
      }),
    );
    if (RECHAZOS_DEFINITIVOS.has(reserva.status)) return 'rechazada';
    if (reserva.status !== 201) return 'reintentar';
    const { capturaId, subida } = (await reserva.json()) as Reservada;

    const formulario = new FormData();
    for (const [campo, valor] of Object.entries(subida.campos)) formulario.append(campo, valor);
    formulario.append('file', entrada.foto);
    const subidaRes = await f(subida.url, { method: 'POST', body: formulario });
    if (!subidaRes.ok) return 'reintentar';

    const confirmacion = await f(
      `${base}/v1/capturas/${encodeURIComponent(capturaId)}/confirmar`,
      pedidoJson({ tokenDispositivo }),
    );
    return confirmacion.status === 202 ? 'enviada' : 'reintentar';
  } catch {
    return 'reintentar';
  }
}

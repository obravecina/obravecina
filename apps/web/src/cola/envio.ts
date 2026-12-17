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
  /** La foto quedó confirmada y la opinión todavía no. El reintento no vuelve a reservar. */
  readonly anotarCaptura?: (capturaId: string) => Promise<void>;
  /** Recibe el id de la captura confirmada, para la pantalla de opinión. */
  readonly onCapturaId?: (capturaId: string) => void;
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

async function enviarOpinion(
  f: typeof fetch,
  base: string,
  capturaId: string,
  tokenDispositivo: string,
  opinion: NonNullable<EntradaCola['opinion']>,
): Promise<ResultadoEnvio> {
  const res = await f(
    `${base}/v1/opiniones`,
    pedidoJson({
      capturaId,
      tokenDispositivo,
      calificacion: opinion.calificacion,
      ...(opinion.temas.length > 0 && { temas: opinion.temas }),
      ...(opinion.comentario && { comentario: opinion.comentario }),
    }),
  );
  // La foto ya está: un rechazo de la opinión no la deshace. 409 es la opinión de la semana.
  if (res.status === 201 || res.status === 409 || res.status === 400 || res.status === 422) {
    return 'enviada';
  }
  return 'reintentar';
}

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
    | 'opinion'
    | 'capturaId'
  >,
  tokenDispositivo: string,
  {
    fetch: f = fetch,
    base = '/api',
    desdeCola = true,
    anotarCaptura,
    onCapturaId,
  }: OpcionesEnvio = {},
): Promise<ResultadoEnvio> {
  try {
    if (entrada.capturaId) {
      onCapturaId?.(entrada.capturaId);
      if (!entrada.opinion) return 'enviada';
      return await enviarOpinion(f, base, entrada.capturaId, tokenDispositivo, entrada.opinion);
    }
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
    if (confirmacion.status !== 202) return 'reintentar';
    onCapturaId?.(capturaId);
    if (!entrada.opinion) return 'enviada';
    const opinion = await enviarOpinion(f, base, capturaId, tokenDispositivo, entrada.opinion);
    if (opinion === 'reintentar') await anotarCaptura?.(capturaId);
    return opinion;
  } catch {
    return 'reintentar';
  }
}

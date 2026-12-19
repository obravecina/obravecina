import {
  clasificarIp,
  descifrarSecreto,
  esperaAntesDeIntento,
  firmar,
  validarUrlReceptor,
} from '@obravecina/domain';
import type {
  EmisorWebhook,
  EntradaAuditoriaNueva,
  EnvioParaEnviar,
  PedidoDrenaje,
  RepositorioWebhooks,
  Reloj,
  ResolvedorDns,
  ResultadoEnvioWebhook,
  ResultadoIntento,
} from '@obravecina/ports';

/**
 * El caso de uso que envía los webhooks (D-111): expande los eventos nuevos, toma envíos con
 * arriendo, resuelve el DNS, clasifica cada IP, firma, envía a la IP validada y cierra o
 * reprograma. No importa ningún SDK ni `undici`: todo entra por puertos.
 *
 * Protección SSRF (D-114): el nombre se resuelve **antes de cada envío**; si alguna dirección no es
 * pública el intento falla con `destino_no_permitido` sin conectar. No hay ningún interruptor que
 * debilite esto: las pruebas inyectan un resolvedor y un emisor falsos.
 */

/**
 * Cuántos envíos se toman por lote (y cuántos eventos se expanden por vuelta). Es un tamaño de
 * trabajo, no una regla de comportamiento: no cambia qué se envía ni cuándo vence un reintento.
 */
export const TAMANO_LOTE_ENVIOS = 25;

export interface ParametrosDespachador {
  /** `webhook.timeout_envio_seg`. */
  readonly timeoutEnvioSeg: number;
  /** `webhook.reintentos_max_horas`. */
  readonly reintentosMaxHoras: number;
  /** `auditoria.conservacion_anios`: cuándo se anonimiza la entrada `envio.fallido`. */
  readonly conservacionAuditoriaAnios: number;
}

export interface DependenciasDespachador {
  readonly webhooks: RepositorioWebhooks;
  readonly dns: ResolvedorDns;
  readonly emisor: EmisorWebhook;
  /** `OBRAVECINA_CIFRADO_WEBHOOKS` ya decodificada (32 bytes). */
  readonly claveCifrado: Uint8Array;
  readonly reloj: Reloj;
  readonly parametros: ParametrosDespachador;
  readonly auditar: (entrada: EntradaAuditoriaNueva) => Promise<void>;
  /** Número en [0, 1) para la fluctuación de la curva; por defecto `Math.random`. */
  readonly azar?: () => number;
  readonly tamanoLote?: number;
}

const MS_POR_SEGUNDO = 1000;
const PUERTO_HTTPS = 443;

type Intento =
  | { readonly entregado: true; readonly codigo: number }
  | { readonly entregado: false; readonly codigo: number | null; readonly motivo: string };

/** Resuelve y envía a la primera dirección pública que conecte; devuelve el resultado del intento. */
async function intentar(
  d: DependenciasDespachador,
  envio: EnvioParaEnviar,
  limiteMs: number,
  restanteMs: () => number,
): Promise<Intento> {
  const url = validarUrlReceptor(envio.url);
  if (!url.ok) return { entregado: false, codigo: null, motivo: 'destino_no_permitido' };
  // La validación ya aceptó la URL: aquí solo se separan la ruta y la consulta.
  const partes = new URL(envio.url);
  const ruta = `${partes.pathname}${partes.search}`;
  const puerto = url.puerto ?? PUERTO_HTTPS;
  const direcciones = await d.dns.resolver(url.host);
  if (direcciones.length === 0 || direcciones.some((ip) => clasificarIp(ip) !== 'publica')) {
    return { entregado: false, codigo: null, motivo: 'destino_no_permitido' };
  }

  const ahoraS = Math.floor(d.reloj.ahora().getTime() / MS_POR_SEGUNDO);
  const secretos = [
    await descifrarSecreto(d.claveCifrado, envio.suscripcionId, envio.secretos.secretoCifrado),
  ];
  const { secretoAnteriorCifrado, secretoAnteriorHasta } = envio.secretos;
  if (
    secretoAnteriorCifrado !== null &&
    secretoAnteriorHasta !== null &&
    secretoAnteriorHasta.getTime() > d.reloj.ahora().getTime()
  ) {
    secretos.push(
      await descifrarSecreto(d.claveCifrado, envio.suscripcionId, secretoAnteriorCifrado),
    );
  }
  // Los mismos bytes que se firman son los que se envían. El `id` del cuerpo es siempre el del
  // evento (`ObraVecina-Evento-Id`): quien arma el cuerpo no conoce todavía el id que da la base.
  const cuerpo = JSON.stringify({ ...envio.cuerpo, id: envio.eventoId });
  const encabezados = {
    'Content-Type': 'application/json',
    'ObraVecina-Evento': envio.tipo,
    'ObraVecina-Evento-Id': envio.eventoId,
    'Idempotency-Key': envio.claveIdempotencia,
    'ObraVecina-Firma': await firmar(secretos, ahoraS, cuerpo),
  };

  let ultimo: ResultadoEnvioWebhook = { fallo: 'red' };
  for (const ip of direcciones) {
    if (ip !== direcciones[0] && restanteMs() <= 0) break;
    ultimo = await d.emisor.enviar({
      ip,
      host: url.host,
      puerto,
      ruta,
      encabezados,
      cuerpo,
      tiempoMaxS: Math.min(
        d.parametros.timeoutEnvioSeg,
        Math.max(restanteMs(), limiteMs) / MS_POR_SEGUNDO,
      ),
    });
    // Solo un fallo de conexión pasa a la siguiente dirección: un código HTTP ya es una respuesta.
    if (!('fallo' in ultimo) || ultimo.fallo !== 'red') break;
  }
  if ('codigo' in ultimo) {
    return ultimo.codigo >= 200 && ultimo.codigo < 300
      ? { entregado: true, codigo: ultimo.codigo }
      : { entregado: false, codigo: ultimo.codigo, motivo: `http_${ultimo.codigo}` };
  }
  return { entregado: false, codigo: null, motivo: ultimo.fallo };
}

async function procesar(
  d: DependenciasDespachador,
  envio: EnvioParaEnviar,
  restanteMs: () => number,
): Promise<boolean> {
  let intento: Intento;
  try {
    // Un envío puede quedar con menos de un segundo de presupuesto: no se manda con un tiempo absurdo.
    intento = await intentar(d, envio, MS_POR_SEGUNDO, restanteMs);
  } catch {
    // DNS caído o un secreto que no se puede descifrar: el envío sigue la misma curva y el mismo plazo.
    intento = { entregado: false, codigo: null, motivo: 'red' };
  }
  const ahora = d.reloj.ahora();
  const azar = d.azar ?? Math.random;
  const espera = esperaAntesDeIntento(
    envio.intentos + 2,
    {
      timeoutEnvioSeg: d.parametros.timeoutEnvioSeg,
      reintentosMaxHoras: d.parametros.reintentosMaxHoras,
    },
    azar,
  );
  const resultado: ResultadoIntento = {
    entregado: intento.entregado,
    codigo: intento.codigo,
    motivo: intento.entregado ? null : intento.motivo,
    proximo: new Date(ahora.getTime() + espera * MS_POR_SEGUNDO),
  };
  const estado = await d.webhooks.cerrar(envio.id, resultado);
  if (estado === 'fallido') {
    const fin = new Date(ahora);
    fin.setUTCFullYear(fin.getUTCFullYear() + d.parametros.conservacionAuditoriaAnios);
    await d.auditar({
      municipalidad_id: envio.municipalidadId,
      persona_id: 'sistema',
      persona_nombre: 'Sistema',
      accion: 'envio.fallido',
      // La tabla de auditoría no tiene un tipo de elemento propio para los envíos: es un hecho de
      // la integración de la municipalidad, que se agrupa con la configuración.
      elemento_tipo: 'configuracion',
      elemento_id: envio.id,
      detalle: {
        eventoId: envio.eventoId,
        suscripcionId: envio.suscripcionId,
        tipo: envio.tipo,
        intentos: envio.intentos + 1,
        // Cómo terminó el último intento; el cierre por plazo o por suscripción desactivada lo decide la base.
        ultimoIntento: intento.entregado ? null : intento.motivo,
      },
      creada_en: ahora.toISOString(),
      anonimizar_en: fin.toISOString(),
    });
  }
  return estado !== null;
}

/**
 * Drena lo vencido. Devuelve cuántos envíos cerró (entregados, reprogramados o fallidos). Se
 * detiene al agotarse `presupuestoMs`, al no quedar envíos vencidos o al vaciarse el lote.
 */
export async function despachar(
  d: DependenciasDespachador,
  pedido: PedidoDrenaje,
): Promise<number> {
  const lote = d.tamanoLote ?? TAMANO_LOTE_ENVIOS;
  const inicio = d.reloj.ahora().getTime();
  const restanteMs = (): number => pedido.presupuestoMs - (d.reloj.ahora().getTime() - inicio);
  let cerrados = 0;

  // Expandir primero, hasta no dejar eventos sin expandir.
  for (;;) {
    const n = await d.webhooks.expandir(lote);
    if (n < lote) break;
    if (restanteMs() <= 0) break;
  }

  while (restanteMs() > 0) {
    const base = Math.max(pedido.hasta.getTime(), d.reloj.ahora().getTime());
    const arriendoHasta = new Date(base + d.parametros.timeoutEnvioSeg * MS_POR_SEGUNDO);
    const tomados = await d.webhooks.tomar(lote, arriendoHasta, pedido.eventoIds);
    if (tomados.length === 0) break;
    const resultados = await Promise.all(tomados.map((e) => procesar(d, e, restanteMs)));
    cerrados += resultados.filter(Boolean).length;
  }
  return cerrados;
}

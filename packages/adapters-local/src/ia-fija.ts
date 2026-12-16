import { ErrorLlm, type LlmProvider, type PedidoLlm, type RespuestaLlm } from '@obravecina/ports';

/**
 * `LlmProvider` de respuestas fijas (001/research.md D-10; T073). Para pruebas y desarrollo sin
 * nube. Cada operación se reconoce por sus instrucciones y tiene una respuesta fija. No guarda
 * ni registra el contenido del pedido ni de la respuesta.
 */

export interface RespuestaFija {
  readonly texto: string;
  readonly tokensEntrada: number;
  readonly tokensSalida: number;
}

export interface OpcionesIaFija {
  /** Modelos del catálogo que esta IA acepta. Otro id falla con `rechazo`. */
  readonly modelosPermitidos: readonly string[];
  /** Respuesta por el texto exacto de `instrucciones`. */
  readonly respuestas?: Readonly<Record<string, RespuestaFija>>;
  /** Respuesta si las instrucciones no están en el mapa. */
  readonly porDefecto?: RespuestaFija;
  /** Espera simulada. Si `limiteMs` es menor, la llamada falla con `tiempo`. */
  readonly demoraMs?: number;
}

const POR_DEFECTO: RespuestaFija = { texto: 'listo', tokensEntrada: 8, tokensSalida: 1 };

/** Constante técnica: una llamada real tarda más que un milisegundo. */
const DEMORA_MS = 20;

function esperar(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((listo, falla) => {
    const cortar = () => falla(new ErrorLlm('tiempo', 'La IA fija superó el tiempo límite'));
    if (signal.aborted) return cortar();
    const reloj = setTimeout(listo, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(reloj);
        cortar();
      },
      { once: true },
    );
  });
}

export class LlmFija implements LlmProvider {
  readonly #modelos: ReadonlySet<string>;
  readonly #respuestas: Readonly<Record<string, RespuestaFija>>;
  readonly #porDefecto: RespuestaFija;
  readonly #demoraMs: number;

  constructor(opciones: OpcionesIaFija) {
    this.#modelos = new Set(opciones.modelosPermitidos);
    this.#respuestas = opciones.respuestas ?? {};
    this.#porDefecto = opciones.porDefecto ?? POR_DEFECTO;
    this.#demoraMs = opciones.demoraMs ?? DEMORA_MS;
  }

  async completar(pedido: PedidoLlm): Promise<RespuestaLlm> {
    if (!this.#modelos.has(pedido.modelo)) {
      throw new ErrorLlm('rechazo', 'Modelo no permitido para la IA fija');
    }
    if (pedido.datos.length === 0) throw new ErrorLlm('rechazo', 'El pedido no trae datos');

    const signal = AbortSignal.timeout(pedido.limiteMs);
    await esperar(this.#demoraMs, signal);

    const fija = this.#respuestas[pedido.instrucciones] ?? this.#porDefecto;
    return {
      texto: fija.texto,
      tokensEntrada: fija.tokensEntrada,
      tokensSalida: fija.tokensSalida,
      modelo: pedido.modelo,
    };
  }
}

export function crearIaFija(opciones: OpcionesIaFija): LlmProvider {
  return new LlmFija(opciones);
}

import { createVertex } from '@ai-sdk/google-vertex';
import {
  APICallError,
  NoObjectGeneratedError,
  Output,
  RetryError,
  generateText,
  jsonSchema,
  type JSONSchema7,
} from 'ai';
import {
  ErrorLlm,
  type LlmProvider,
  type PedidoLlm,
  type RespuestaLlm,
  type TipoErrorLlm,
} from '@obravecina/ports';

/**
 * `LlmProvider` con Vertex AI (001/research.md D-10; T075). Solo transporta: los prompts, la
 * validación de la respuesta y el gasto son del núcleo. No guarda ni registra el contenido del
 * pedido ni de la respuesta, y sus errores no lo copian.
 *
 * El proyecto y la ubicación vienen de `GOOGLE_VERTEX_PROJECT` y `GOOGLE_VERTEX_LOCATION`. La
 * credencial la toma el SDK del entorno (cuenta de servicio). No se lee un archivo del
 * repositorio. El modelo llega en el pedido, desde `ia.modelo_vertex`.
 */

export interface OpcionesVertex {
  readonly proyecto: string;
  readonly ubicacion: string;
  /** Para las pruebas: reemplaza el transporte HTTP. */
  readonly fetch?: typeof fetch;
  /**
   * Solo en pruebas: evita la cuenta de servicio. En producción no se pasa, y el SDK usa la
   * credencial del entorno.
   */
  readonly claveApi?: string;
}

/** Lee el proyecto y la ubicación. El error nombra la variable y no muestra su valor. */
export function opcionesVertexDesdeEntorno(
  entorno: Readonly<Record<string, string | undefined>> = process.env,
): Pick<OpcionesVertex, 'proyecto' | 'ubicacion'> {
  const proyecto = entorno['GOOGLE_VERTEX_PROJECT'];
  const ubicacion = entorno['GOOGLE_VERTEX_LOCATION'];
  if (!proyecto) throw new Error('Falta la variable GOOGLE_VERTEX_PROJECT');
  if (!ubicacion) throw new Error('Falta la variable GOOGLE_VERTEX_LOCATION');
  return { proyecto, ubicacion };
}

function tipoDeError(e: unknown, signal: AbortSignal): TipoErrorLlm {
  if (signal.aborted) return 'tiempo';
  const causa = RetryError.isInstance(e) ? e.lastError : e;
  if (APICallError.isInstance(causa)) {
    const estado = causa.statusCode ?? 0;
    if (estado === 429) return 'cuota';
    if (estado >= 400 && estado < 500) return 'rechazo';
  }
  return 'proveedor';
}

export class LlmVertex implements LlmProvider {
  readonly #vertex: ReturnType<typeof createVertex>;

  constructor(opciones: OpcionesVertex) {
    if (!opciones.proyecto) throw new Error('Falta la variable GOOGLE_VERTEX_PROJECT');
    if (!opciones.ubicacion) throw new Error('Falta la variable GOOGLE_VERTEX_LOCATION');
    this.#vertex = createVertex({
      project: opciones.proyecto,
      location: opciones.ubicacion,
      ...(opciones.fetch && { fetch: opciones.fetch }),
      ...(opciones.claveApi && { apiKey: opciones.claveApi }),
    });
  }

  async completar(pedido: PedidoLlm): Promise<RespuestaLlm> {
    if (pedido.datos.length === 0) throw new ErrorLlm('rechazo', 'El pedido no trae datos');

    const signal = AbortSignal.timeout(pedido.limiteMs);
    try {
      const resultado = await generateText({
        model: this.#vertex(pedido.modelo),
        instructions: pedido.instrucciones,
        // Cada texto de los vecinos va como una parte aparte, nunca dentro de las instrucciones.
        messages: [
          { role: 'user', content: pedido.datos.map((texto) => ({ type: 'text', text: texto })) },
        ],
        maxOutputTokens: pedido.maxTokensSalida,
        abortSignal: signal,
        // Los reintentos los decide el núcleo (D-10), no el SDK.
        maxRetries: 0,
        ...(pedido.esquemaJson && {
          output: Output.object({ schema: jsonSchema(pedido.esquemaJson as JSONSchema7) }),
        }),
      });
      return {
        texto: resultado.text,
        tokensEntrada: resultado.usage.inputTokens ?? 0,
        tokensSalida: resultado.usage.outputTokens ?? 0,
        modelo: pedido.modelo,
      };
    } catch (e) {
      // Una respuesta que no es JSON válido se devuelve igual: el núcleo la valida y decide.
      if (NoObjectGeneratedError.isInstance(e) && e.text !== undefined && !signal.aborted) {
        return {
          texto: e.text,
          tokensEntrada: e.usage?.inputTokens ?? 0,
          tokensSalida: e.usage?.outputTokens ?? 0,
          modelo: pedido.modelo,
        };
      }
      const tipo = tipoDeError(e, signal);
      throw new ErrorLlm(tipo, `Vertex falló (${tipo})`);
    }
  }
}

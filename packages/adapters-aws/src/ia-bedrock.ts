import { createAmazonBedrock } from '@ai-sdk/amazon-bedrock';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';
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
 * `LlmProvider` con Amazon Bedrock (001/research.md D-10; ADR 0010; T074). Solo transporta: los
 * prompts, la validación de la respuesta y el gasto son del núcleo. No guarda ni registra el
 * contenido del pedido ni de la respuesta, y sus errores no lo copian.
 *
 * ADR 0010: la llamada sale siempre de `us-east-2` y solo se permiten perfiles geográficos de
 * EE. UU. (`us.*`). Los perfiles `global.*`, y cualquier otro, se rechazan al arrancar.
 */

/** La región del proyecto (ADR 0010). Bedrock no se llama desde ninguna otra. */
export const REGION_BEDROCK = 'us-east-2';

/** Falla si el modelo no es un perfil de inferencia de EE. UU. (ADR 0010). */
export function validarModeloBedrock(modelo: string): void {
  if (modelo.startsWith('global.')) {
    throw new Error(
      `Perfil de Bedrock prohibido: ${modelo}. Los perfiles global.* salen de EE. UU. (ADR 0010)`,
    );
  }
  if (!/^us\.[a-z0-9-]+\.[A-Za-z0-9.:_-]+$/.test(modelo)) {
    throw new Error(
      `Perfil de Bedrock no permitido: ${modelo}. Solo se aceptan perfiles us.* (ADR 0010)`,
    );
  }
}

export interface OpcionesBedrock {
  /** `BEDROCK_REGION` de la integración. Debe ser `us-east-2`. */
  readonly region: string;
  /** El modelo vigente del catálogo (`ia.modelo_bedrock`). */
  readonly modelo: string;
  /** `BEDROCK_MODEL_ID`, si la integración fija un modelo con `--arn`. */
  readonly modeloIntegracion?: string;
  /** Por defecto, la cadena de credenciales de Node (el rol del entorno al desplegar). */
  readonly credenciales?: ReturnType<typeof fromNodeProviderChain>;
  /** Para las pruebas: reemplaza el transporte HTTP. */
  readonly fetch?: typeof fetch;
}

/** Lee la región y el modelo fijado de la integración `bedrock`. El modelo viene del catálogo. */
export function opcionesBedrockDesdeEntorno(
  modelo: string,
  entorno: Readonly<Record<string, string | undefined>> = process.env,
): OpcionesBedrock {
  const region = entorno['BEDROCK_REGION'];
  if (!region) throw new Error('Falta la variable BEDROCK_REGION');
  const modeloIntegracion = entorno['BEDROCK_MODEL_ID'];
  return { region, modelo, ...(modeloIntegracion && { modeloIntegracion }) };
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

export class LlmBedrock implements LlmProvider {
  readonly #modelo: string;
  readonly #bedrock: ReturnType<typeof createAmazonBedrock>;

  constructor(opciones: OpcionesBedrock) {
    if (opciones.region !== REGION_BEDROCK) {
      throw new Error(`Bedrock solo se llama desde ${REGION_BEDROCK} (ADR 0010)`);
    }
    validarModeloBedrock(opciones.modelo);
    if (
      opciones.modeloIntegracion !== undefined &&
      opciones.modeloIntegracion !== opciones.modelo
    ) {
      throw new Error('La integración bedrock fija otro modelo que ia.modelo_bedrock');
    }
    this.#modelo = opciones.modelo;
    this.#bedrock = createAmazonBedrock({
      region: opciones.region,
      credentialProvider: opciones.credenciales ?? fromNodeProviderChain(),
      ...(opciones.fetch && { fetch: opciones.fetch }),
    });
  }

  async completar(pedido: PedidoLlm): Promise<RespuestaLlm> {
    try {
      validarModeloBedrock(pedido.modelo);
    } catch {
      throw new ErrorLlm('rechazo', 'Modelo no permitido para Bedrock (ADR 0010)');
    }
    if (pedido.datos.length === 0) throw new ErrorLlm('rechazo', 'El pedido no trae datos');

    const signal = AbortSignal.timeout(pedido.limiteMs);
    try {
      const resultado = await generateText({
        model: this.#bedrock(pedido.modelo),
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
      throw new ErrorLlm(tipo, `Bedrock falló (${tipo})`);
    }
  }

  /** El modelo con el que arrancó (`ia.modelo_bedrock`). */
  get modelo(): string {
    return this.#modelo;
  }
}

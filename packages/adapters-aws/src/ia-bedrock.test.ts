import { describe, expect, it } from 'vitest';
import { numeroVigente, parametro } from '@obravecina/domain';
import { probarLlmProvider } from '../../../tests/contrato/llm.js';
import { LlmBedrock, REGION_BEDROCK, validarModeloBedrock } from './ia-bedrock.js';

/**
 * Pruebas sin red. Un `fetch` falso hace de la API Converse de Bedrock, con las mismas formas de
 * respuesta y de error; nada llega a AWS.
 */

const modeloCatalogo = String(parametro('ia.modelo_bedrock').defecto);
const limiteMs = numeroVigente('ia.tiempo_max_s') * 1000;
const modeloInexistente = 'us.amazon.modelo-inexistente-v1:0';
const credenciales = async () => ({
  accessKeyId: 'AKIAPRUEBAPRUEBA0000',
  secretAccessKey: 'clave-de-prueba',
});

interface Llamada {
  readonly modelo: string;
  readonly cuerpo: {
    system?: { text: string }[];
    messages: { role: string; content: { text?: string }[] }[];
    toolConfig?: { tools: { toolSpec: { name: string } }[] };
  };
}

type Falla = 429 | 500;

function bedrockFalso(opciones: { falla?: Falla; respuestaJson?: unknown } = {}) {
  const llamadas: Llamada[] = [];
  const transporte = async (entrada: string | URL | Request, init?: RequestInit) => {
    const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
    const modelo = decodeURIComponent(url.pathname.split('/')[2] ?? '');
    llamadas.push({ modelo, cuerpo: JSON.parse(String(init?.body)) });

    // Tarda un poco, como la red, y se corta si vence el plazo (también si ya venció).
    await new Promise<void>((listo, falla) => {
      const cortar = () => falla(init?.signal?.reason ?? new DOMException('Aborted', 'AbortError'));
      if (init?.signal?.aborted) return cortar();
      const reloj = setTimeout(listo, 20);
      init?.signal?.addEventListener('abort', () => {
        clearTimeout(reloj);
        cortar();
      });
    });

    const error = (estado: number, tipo: string) =>
      new Response(JSON.stringify({ message: `${tipo} de prueba` }), {
        status: estado,
        headers: { 'content-type': 'application/json', 'x-amzn-errortype': tipo },
      });
    if (modelo === modeloInexistente) return error(400, 'ValidationException');
    if (opciones.falla === 429) return error(429, 'ThrottlingException');
    if (opciones.falla === 500) return error(500, 'InternalServerException');

    const contenido =
      opciones.respuestaJson === undefined
        ? [{ text: 'listo' }]
        : [{ toolUse: { toolUseId: 't1', name: 'json', input: opciones.respuestaJson } }];
    return new Response(
      JSON.stringify({
        output: { message: { role: 'assistant', content: contenido } },
        stopReason: opciones.respuestaJson === undefined ? 'end_turn' : 'tool_use',
        usage: { inputTokens: 12, outputTokens: 2, totalTokens: 14 },
        metrics: { latencyMs: 20 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };
  return { transporte: transporte as typeof fetch, llamadas };
}

function crear(transporte: typeof fetch) {
  return new LlmBedrock({
    region: REGION_BEDROCK,
    modelo: modeloCatalogo,
    credenciales,
    fetch: transporte,
  });
}

describe('ADR 0010: solo perfiles us.* desde us-east-2', () => {
  it('rechaza al arrancar un perfil global.*', () => {
    expect(
      () => new LlmBedrock({ region: REGION_BEDROCK, modelo: 'global.amazon.nova-2-lite-v1:0' }),
    ).toThrow(/global/);
  });

  it('rechaza al arrancar un id sin perfil de EE. UU. o de otra zona', () => {
    for (const modelo of ['amazon.nova-2-lite-v1:0', 'eu.amazon.nova-2-lite-v1:0', 'us.']) {
      expect(() => new LlmBedrock({ region: REGION_BEDROCK, modelo })).toThrow(/us\.\*/);
    }
  });

  it('rechaza al arrancar otra región', () => {
    expect(() => new LlmBedrock({ region: 'us-east-1', modelo: modeloCatalogo })).toThrow(
      REGION_BEDROCK,
    );
  });

  it('rechaza al arrancar si la integración fija otro modelo que el catálogo', () => {
    expect(
      () =>
        new LlmBedrock({
          region: REGION_BEDROCK,
          modelo: modeloCatalogo,
          modeloIntegracion: 'us.amazon.nova-micro-v1:0',
        }),
    ).toThrow('ia.modelo_bedrock');
  });

  it('acepta todos los modelos permitidos del catálogo', () => {
    const p = parametro('ia.modelo_bedrock');
    if (p.tipo !== 'texto') throw new Error('ia.modelo_bedrock debía ser de texto');
    for (const modelo of p.permitidos) expect(() => validarModeloBedrock(modelo)).not.toThrow();
  });

  it('un pedido con un perfil global.* falla con rechazo y no sale a la red', async () => {
    const { transporte, llamadas } = bedrockFalso();
    const error = await crear(transporte)
      .completar({
        modelo: 'global.amazon.nova-2-lite-v1:0',
        instrucciones: 'i',
        datos: ['d'],
        maxTokensSalida: 16,
        limiteMs,
      })
      .catch((e) => e);
    expect(error).toMatchObject({ name: 'ErrorLlm', tipo: 'rechazo' });
    expect(llamadas).toHaveLength(0);
  });
});

probarLlmProvider('bedrock (transporte falso)', async () => ({
  proveedor: crear(bedrockFalso().transporte),
  modelo: modeloCatalogo,
  modeloInexistente,
  limiteMs,
}));

describe('LlmBedrock (transporte falso)', () => {
  const pedido = {
    modelo: modeloCatalogo,
    instrucciones: 'Agrupa los comentarios.',
    datos: ['Primer comentario.', 'Segundo comentario.'],
    maxTokensSalida: 64,
    limiteMs,
  };

  it('principio IV: los datos van aparte de las instrucciones, uno por parte', async () => {
    const { transporte, llamadas } = bedrockFalso();
    await crear(transporte).completar(pedido);
    const [llamada] = llamadas;
    expect(llamada?.modelo).toBe(modeloCatalogo);
    expect(llamada?.cuerpo.system).toEqual([{ text: pedido.instrucciones }]);
    expect(llamada?.cuerpo.messages).toEqual([
      { role: 'user', content: pedido.datos.map((text) => ({ text })) },
    ]);
  });

  it('con esquemaJson pide JSON y devuelve el texto tal cual, para que el núcleo lo valide', async () => {
    const respuestaJson = { grupos: [{ tema: 'veredas', cantidad: 2 }] };
    const { transporte, llamadas } = bedrockFalso({ respuestaJson });
    const r = await crear(transporte).completar({
      ...pedido,
      esquemaJson: { type: 'object', properties: { grupos: { type: 'array' } } },
    });
    expect(JSON.parse(r.texto)).toEqual(respuestaJson);
    expect(llamadas[0]?.cuerpo.toolConfig?.tools.map((t) => t.toolSpec.name)).toContain('json');
  });

  it('429 da ErrorLlm de tipo cuota, sin reintentar', async () => {
    const { transporte, llamadas } = bedrockFalso({ falla: 429 });
    const error = await crear(transporte)
      .completar(pedido)
      .catch((e) => e);
    expect(error).toMatchObject({ name: 'ErrorLlm', tipo: 'cuota' });
    expect(llamadas).toHaveLength(1);
  });

  it('500 da ErrorLlm de tipo proveedor, sin reintentar', async () => {
    const { transporte, llamadas } = bedrockFalso({ falla: 500 });
    const error = await crear(transporte)
      .completar(pedido)
      .catch((e) => e);
    expect(error).toMatchObject({ name: 'ErrorLlm', tipo: 'proveedor' });
    expect(llamadas).toHaveLength(1);
  });

  it('un pedido sin datos falla con rechazo y no sale a la red', async () => {
    const { transporte, llamadas } = bedrockFalso();
    const error = await crear(transporte)
      .completar({ ...pedido, datos: [] })
      .catch((e) => e);
    expect(error).toMatchObject({ name: 'ErrorLlm', tipo: 'rechazo' });
    expect(llamadas).toHaveLength(0);
  });
});

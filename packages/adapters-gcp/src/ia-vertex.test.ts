import { describe, expect, it } from 'vitest';
import { numeroVigente, parametro } from '@obravecina/domain';
import { probarLlmProvider } from '../../../tests/contrato/llm.js';
import { LlmVertex, opcionesVertexDesdeEntorno } from './ia-vertex.js';

/**
 * Pruebas sin red (T075). Un `fetch` falso hace de la API de Vertex. La clave de API solo
 * evita la cuenta de servicio en esta prueba; el adaptador en producción toma la credencial
 * del entorno y no lee un archivo del repositorio.
 */

const modeloCatalogo = String(parametro('ia.modelo_vertex').defecto);
const limiteMs = numeroVigente('ia.tiempo_max_s') * 1000;
const modeloInexistente = 'gemini-modelo-inexistente';
const claveApi = 'clave-de-prueba';

interface Llamada {
  readonly url: string;
  readonly cuerpo: {
    systemInstruction?: { parts?: { text?: string }[] };
    contents?: { role?: string; parts?: { text?: string }[] }[];
    generationConfig?: { responseMimeType?: string; responseSchema?: unknown };
  };
}

type Falla = 429 | 500;

function vertexFalso(opciones: { falla?: Falla; respuestaJson?: unknown } = {}) {
  const llamadas: Llamada[] = [];
  const transporte = async (entrada: string | URL | Request, init?: RequestInit) => {
    const url = entrada instanceof Request ? entrada.url : String(entrada);
    const cuerpo = JSON.parse(String(init?.body ?? '{}')) as Llamada['cuerpo'];
    llamadas.push({ url, cuerpo });

    await new Promise<void>((listo, falla) => {
      const cortar = () => falla(init?.signal?.reason ?? new DOMException('Aborted', 'AbortError'));
      if (init?.signal?.aborted) return cortar();
      const reloj = setTimeout(listo, 20);
      init?.signal?.addEventListener('abort', () => {
        clearTimeout(reloj);
        cortar();
      });
    });

    const error = (estado: number, mensaje: string) =>
      new Response(JSON.stringify({ error: { code: estado, message: mensaje, status: 'ERROR' } }), {
        status: estado,
        headers: { 'content-type': 'application/json' },
      });
    if (url.includes(modeloInexistente)) return error(404, 'modelo de prueba inexistente');
    if (opciones.falla === 429) return error(429, 'cuota de prueba');
    if (opciones.falla === 500) return error(500, 'falla de prueba');

    const texto =
      opciones.respuestaJson === undefined ? 'listo' : JSON.stringify(opciones.respuestaJson);
    return new Response(
      JSON.stringify({
        candidates: [
          { content: { role: 'model', parts: [{ text: texto }] }, finishReason: 'STOP' },
        ],
        usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 2, totalTokenCount: 14 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };
  return { transporte: transporte as typeof fetch, llamadas };
}

function crear(transporte: typeof fetch) {
  return new LlmVertex({
    proyecto: 'proyecto-de-prueba',
    ubicacion: 'us-central1',
    fetch: transporte,
    claveApi,
  });
}

describe('LlmVertex al arrancar', () => {
  it('exige proyecto y ubicación, y el error nombra la variable sin mostrar valores', () => {
    expect(() => opcionesVertexDesdeEntorno({})).toThrow(/GOOGLE_VERTEX_PROJECT/);
    expect(() =>
      opcionesVertexDesdeEntorno({ GOOGLE_VERTEX_PROJECT: 'proyecto-secreto-de-prueba' }),
    ).toThrow(/GOOGLE_VERTEX_LOCATION/);
    try {
      opcionesVertexDesdeEntorno({ GOOGLE_VERTEX_PROJECT: 'proyecto-secreto-de-prueba' });
    } catch (e) {
      expect(String(e)).not.toContain('proyecto-secreto-de-prueba');
    }
  });

  it('lee proyecto y ubicación del entorno', () => {
    expect(
      opcionesVertexDesdeEntorno({
        GOOGLE_VERTEX_PROJECT: 'proyecto-de-prueba',
        GOOGLE_VERTEX_LOCATION: 'us-central1',
      }),
    ).toEqual({ proyecto: 'proyecto-de-prueba', ubicacion: 'us-central1' });
  });
});

probarLlmProvider('vertex (transporte falso)', async () => ({
  proveedor: crear(vertexFalso().transporte),
  modelo: modeloCatalogo,
  modeloInexistente,
  limiteMs,
}));

describe('LlmVertex (transporte falso)', () => {
  const pedido = {
    modelo: modeloCatalogo,
    instrucciones: 'Agrupa los comentarios.',
    datos: ['Primer comentario.', 'Segundo comentario.'],
    maxTokensSalida: 64,
    limiteMs,
  };

  it('principio IV: los datos van aparte de las instrucciones, uno por parte', async () => {
    const { transporte, llamadas } = vertexFalso();
    await crear(transporte).completar(pedido);
    const [llamada] = llamadas;
    expect(llamada?.url).toContain(modeloCatalogo);
    expect(llamada?.cuerpo.systemInstruction?.parts).toEqual([{ text: pedido.instrucciones }]);
    expect(llamada?.cuerpo.contents).toEqual([
      { role: 'user', parts: pedido.datos.map((text) => ({ text })) },
    ]);
  });

  it('con esquemaJson pide JSON y devuelve el texto tal cual, para que el núcleo lo valide', async () => {
    const respuestaJson = { grupos: [{ tema: 'veredas', cantidad: 2 }] };
    const { transporte, llamadas } = vertexFalso({ respuestaJson });
    const r = await crear(transporte).completar({
      ...pedido,
      esquemaJson: { type: 'object', properties: { grupos: { type: 'array' } } },
    });
    expect(JSON.parse(r.texto)).toEqual(respuestaJson);
    expect(llamadas[0]?.cuerpo.generationConfig?.responseMimeType).toBe('application/json');
  });

  it('429 da ErrorLlm de tipo cuota, sin reintentar', async () => {
    const { transporte, llamadas } = vertexFalso({ falla: 429 });
    const error = await crear(transporte)
      .completar(pedido)
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ name: 'ErrorLlm', tipo: 'cuota' });
    expect(llamadas).toHaveLength(1);
  });

  it('500 da ErrorLlm de tipo proveedor, sin reintentar', async () => {
    const { transporte, llamadas } = vertexFalso({ falla: 500 });
    const error = await crear(transporte)
      .completar(pedido)
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ name: 'ErrorLlm', tipo: 'proveedor' });
    expect(llamadas).toHaveLength(1);
  });

  it('un pedido sin datos falla con rechazo y no sale a la red', async () => {
    const { transporte, llamadas } = vertexFalso();
    const error = await crear(transporte)
      .completar({ ...pedido, datos: [] })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ name: 'ErrorLlm', tipo: 'rechazo' });
    expect(llamadas).toHaveLength(0);
  });
});

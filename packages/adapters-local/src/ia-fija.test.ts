import { describe, expect, it } from 'vitest';
import { numeroVigente, parametro } from '@obravecina/domain';
import { probarLlmProvider } from '../../../tests/contrato/llm.js';
import { crearIaFija } from './ia-fija.js';

/**
 * IA de respuestas fijas (001/research.md D-10 y D-14; T073). Corre en el CI: la batería de
 * T071 y las respuestas fijas por operación, sin red.
 */

const modelo = String(parametro('ia.modelo_vertex').defecto);
const modeloBedrock = String(parametro('ia.modelo_bedrock').defecto);
const limiteMs = numeroVigente('ia.tiempo_max_s') * 1000;
const modeloInexistente = 'gemini-modelo-inexistente';

const respuestas = {
  'Responde solo con la palabra "listo".': {
    texto: 'listo',
    tokensEntrada: 8,
    tokensSalida: 1,
  },
  'Agrupa los comentarios.': {
    texto: '{"grupos":[]}',
    tokensEntrada: 20,
    tokensSalida: 4,
  },
} as const;

function crear() {
  return crearIaFija({
    modelosPermitidos: [modelo, modeloBedrock],
    respuestas,
  });
}

probarLlmProvider('IA fija', async () => ({
  proveedor: crear(),
  modelo,
  modeloInexistente,
  limiteMs,
}));

describe('LlmProvider fija (T073)', () => {
  const pedido = {
    modelo,
    instrucciones: 'Agrupa los comentarios.',
    datos: ['Primer comentario.', 'Segundo comentario.'],
    maxTokensSalida: 64,
    limiteMs,
  };

  it('devuelve la respuesta fija de esa operación, según las instrucciones', async () => {
    const r = await crear().completar(pedido);
    expect(r).toEqual({
      texto: '{"grupos":[]}',
      tokensEntrada: 20,
      tokensSalida: 4,
      modelo,
    });
  });

  it('otra operación, con otras instrucciones, recibe otra respuesta fija', async () => {
    const r = await crear().completar({
      ...pedido,
      instrucciones: 'Responde solo con la palabra "listo".',
    });
    expect(r.texto).toBe('listo');
    expect(r.tokensEntrada).toBeGreaterThan(0);
    expect(r.tokensSalida).toBeGreaterThan(0);
  });

  it('acepta el modelo de Bedrock del catálogo, porque la IA fija no depende de la nube', async () => {
    const r = await crear().completar({ ...pedido, modelo: modeloBedrock });
    expect(r.modelo).toBe(modeloBedrock);
  });

  it('un pedido sin datos falla con rechazo', async () => {
    const error = await crear()
      .completar({ ...pedido, datos: [] })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ name: 'ErrorLlm', tipo: 'rechazo' });
    expect(String(error)).not.toContain('Primer comentario');
  });
});

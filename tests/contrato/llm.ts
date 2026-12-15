/**
 * Batería de contrato de `LlmProvider` (001/research.md D-10 y D-14; T071). Corre igual contra la
 * IA fija, Bedrock y Vertex: devuelve texto y tokens, respeta `limiteMs`, convierte cada falla en
 * `ErrorLlm` con su tipo y no registra el contenido del pedido ni de la respuesta.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LlmProvider, PedidoLlm } from '@obravecina/ports';
import { opcionesDePrueba, type OpcionesBateria } from './puertos.js';

export interface ContextoLlm {
  readonly proveedor: LlmProvider;
  /** Modelo permitido para el adaptador (del catálogo). */
  readonly modelo: string;
  /** Un modelo con un id válido para el adaptador, pero que el proveedor no ofrece. */
  readonly modeloInexistente: string;
  /** `ia.tiempo_max_s` del catálogo, en milisegundos. */
  readonly limiteMs: number;
}

/** Marca que solo aparece en los datos de la prueba, para buscarla en los registros. */
const MARCA = `dato-vecino-${crypto.randomUUID()}`;

function pedido(ctx: ContextoLlm, cambios: Partial<PedidoLlm> = {}): PedidoLlm {
  return {
    modelo: ctx.modelo,
    instrucciones: 'Responde solo con la palabra "listo".',
    datos: [`Comentario de prueba ${MARCA}.`],
    maxTokensSalida: 16,
    limiteMs: ctx.limiteMs,
    ...cambios,
  };
}

function esErrorLlm(e: unknown, tipo: string): boolean {
  return (
    e instanceof Error &&
    e.name === 'ErrorLlm' &&
    (e as Error & { tipo?: string }).tipo === tipo &&
    !e.message.includes(MARCA)
  );
}

export function probarLlmProvider(
  nombre: string,
  preparar: () => Promise<ContextoLlm>,
  opciones: OpcionesBateria = {},
): void {
  const t = opcionesDePrueba(opciones);

  describe.skipIf(opciones.saltar)(`LlmProvider: ${nombre}`, () => {
    const metodos = ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const;
    let espias: { mock: { calls: unknown[][] }; mockRestore(): void }[] = [];

    beforeEach(() => {
      espias = metodos.map((m) => vi.spyOn(console, m));
    });

    afterEach(() => {
      for (const espia of espias) {
        for (const llamada of espia.mock.calls) {
          expect(JSON.stringify(llamada)).not.toContain(MARCA);
        }
        espia.mockRestore();
      }
    });

    it('devuelve texto, tokens de entrada y de salida, y el modelo', t, async () => {
      const ctx = await preparar();
      const r = await ctx.proveedor.completar(pedido(ctx));
      expect(r.texto.length).toBeGreaterThan(0);
      expect(r.tokensEntrada).toBeGreaterThan(0);
      expect(r.tokensSalida).toBeGreaterThan(0);
      expect(r.modelo).toBe(ctx.modelo);
    });

    it('respeta limiteMs: si no alcanza, falla con ErrorLlm de tipo tiempo', t, async () => {
      const ctx = await preparar();
      const error = await ctx.proveedor.completar(pedido(ctx, { limiteMs: 1 })).catch((e) => e);
      expect(esErrorLlm(error, 'tiempo')).toBe(true);
    });

    it('un modelo que el proveedor no ofrece falla con ErrorLlm de tipo rechazo', t, async () => {
      const ctx = await preparar();
      const error = await ctx.proveedor
        .completar(pedido(ctx, { modelo: ctx.modeloInexistente }))
        .catch((e) => e);
      expect(esErrorLlm(error, 'rechazo')).toBe(true);
    });

    it('no registra el contenido del pedido ni de la respuesta', t, async () => {
      const ctx = await preparar();
      await ctx.proveedor.completar(pedido(ctx)).catch(() => undefined);
      // La revisión de los registros la hace afterEach, en esta y en las demás pruebas.
      expect(espias.length).toBe(metodos.length);
    });
  });
}

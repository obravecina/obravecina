import { describe, expect, it } from 'vitest';
import { aBase64Url } from '../../packages/domain/src/identificador-rotativo.js';
import { numeroVigente } from '../../packages/domain/src/configuracion/catalogo.js';
import type { SubidaFirmada } from '@obravecina/ports';
import { montar, pedidoCaptura, PUNTO } from '../../server/src/rutas/v1/prueba-apoyo.js';

/**
 * T037: 1000 opiniones en una semana de demostración.
 * Registrar la opinión y detectar grupos tarda menos de 300 ms en el percentil 95
 * (plan.md, Performance Goals).
 */

const TOTAL = 1000;
const P95_MS = 300;

function tokenDe(i: number): string {
  const bytes = new Uint8Array(32);
  bytes[0] = i & 0xff;
  bytes[1] = (i >> 8) & 0xff;
  bytes[2] = 7;
  return aBase64Url(bytes);
}

function percentil(valores: number[], p: number): number {
  const orden = [...valores].sort((a, b) => a - b);
  const indice = Math.min(orden.length - 1, Math.ceil((p / 100) * orden.length) - 1);
  return orden[indice] ?? Number.POSITIVE_INFINITY;
}

async function enviarCaptura(m: ReturnType<typeof montar>, token: string): Promise<string> {
  const reserva = await m.post('/api/v1/capturas', pedidoCaptura({ tokenDispositivo: token }));
  expect(reserva.status).toBe(201);
  const r = (await reserva.json()) as {
    capturaId: string;
    expiraEn: string;
    subida: { url: string; campos: Record<string, string> };
  };
  const subida: SubidaFirmada = { ...r.subida, expiraEn: new Date(r.expiraEn) };
  expect(await m.almacen.subir(subida, new Uint8Array([1, 2, 3]), 'image/webp')).toBe(true);
  const confirmada = await m.post(`/api/v1/capturas/${r.capturaId}/confirmar`, {
    tokenDispositivo: token,
  });
  expect(confirmada.status).toBe(202);
  return r.capturaId;
}

describe('carga de opiniones', () => {
  it('T037: 1000 opiniones en una semana; registro y detección bajo 300 ms en p95', async () => {
    const m = montar();
    const duraciones: number[] = [];
    const minIguales = numeroVigente('opinion.coordinadas_min_iguales');
    void minIguales;

    for (let i = 0; i < TOTAL; i++) {
      const token = tokenDe(i);
      const capturaId = await enviarCaptura(m, token);
      const coordinada = i < minIguales;
      const inicio = performance.now();
      const res = await m.app.request('/api/v1/opiniones', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': coordinada
            ? `203.0.113.${(i % 2) + 1}`
            : `198.51.100.${(i % 200) + 1}`,
          'CloudFront-Viewer-Address': coordinada
            ? `203.0.113.${(i % 2) + 1}:443`
            : `198.51.100.${(i % 200) + 1}:443`,
        },
        body: JSON.stringify({
          capturaId,
          tokenDispositivo: token,
          calificacion: coordinada ? 1 : (i % 5) + 1,
          temas: coordinada ? [] : undefined,
        }),
      });
      duraciones.push(performance.now() - inicio);
      expect(res.status).toBe(201);
      const cuerpo = (await res.json()) as Record<string, unknown>;
      expect(cuerpo).toEqual({ comentarioTuvoOcultamiento: false });
      expect(JSON.stringify(cuerpo)).not.toMatch(/\b\d{1,3}(?:\.\d{1,3}){3}\b/);
    }

    expect(await m.opiniones.contarPorPunto(PUNTO.id)).toBe(TOTAL);
    expect(percentil(duraciones, 95)).toBeLessThan(P95_MS);

    const ids =
      typeof (m.opiniones as { ids?: () => string[] }).ids === 'function'
        ? (m.opiniones as { ids: () => string[] }).ids()
        : [];
    expect(ids).toHaveLength(TOTAL);
    const primera = ids[0] ? await m.huellas.obtener(ids[0]) : undefined;
    expect(primera?.huellaRed).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(primera?.huellaRed).not.toMatch(/\b\d{1,3}(?:\.\d{1,3}){3}\b/);
    // Cada teléfono es distinto: con más de coordinadas_max_telefonos no se separa (FR-020).
    expect(minIguales).toBeGreaterThan(0);
  }, 120_000);
});

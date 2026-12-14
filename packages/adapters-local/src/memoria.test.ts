import { describe, expect, it } from 'vitest';
import { RepositorioOpinionesEnMemoria } from './memoria.js';

describe('RepositorioOpinionesEnMemoria', () => {
  it('rechaza una segunda opinión con la misma clave semanal (principio V)', async () => {
    const repo = new RepositorioOpinionesEnMemoria();
    const opinion = { puntoId: 'p1', claveSemanal: 'h1:p1:2026-W51', valor: 4 } as const;
    expect(await repo.registrar(opinion)).toBe(true);
    expect(await repo.registrar({ ...opinion, valor: 1 })).toBe(false);
    expect(await repo.contarPorPunto('p1')).toBe(1);
  });
});

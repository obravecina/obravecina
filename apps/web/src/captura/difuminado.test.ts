import { afterEach, describe, expect, it, vi } from 'vitest';
import { difuminar } from './difuminado.js';

const foto = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' });

afterEach(() => vi.unstubAllEnvs());

describe('FR-012: la foto pasa por el difuminado de 002 antes de cualquier envío', () => {
  it('sin el difuminado de 002 no devuelve foto: nada se envía ni se encola', async () => {
    expect(await difuminar(foto)).toBeUndefined();
  });

  it('el difuminado falso solo existe con la bandera y en desarrollo', async () => {
    vi.stubEnv('VITE_DIFUMINADO_FALSO', '1');
    expect(await difuminar(foto)).toBeInstanceOf(Blob);
    vi.stubEnv('DEV', false);
    expect(await difuminar(foto)).toBeUndefined();
  });
});

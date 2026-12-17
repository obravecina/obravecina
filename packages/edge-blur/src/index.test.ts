import { describe, expect, it } from 'vitest';
import { puedeSubirse } from './index.js';

const ok = {
  estado: 'ok' as const,
  archivo: new Uint8Array([1, 2, 3]),
  tipoMime: 'image/webp' as const,
  zonasAuto: 2,
  zonasVecino: 0,
  versionDetectores: 'falso',
};

describe('puedeSubirse (principio I)', () => {
  it('bloquea la subida si el difuminado falló', () => {
    expect(puedeSubirse({ estado: 'error', motivo: 'fallo_deteccion' })).toBe(false);
  });

  it('bloquea la subida si la imagen resultante está vacía', () => {
    expect(puedeSubirse({ ...ok, archivo: new Uint8Array() })).toBe(false);
  });

  it('permite la subida si el difuminado terminó bien', () => {
    expect(puedeSubirse(ok)).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { puedeSubirse } from './index.js';

describe('puedeSubirse (principio I)', () => {
  it('bloquea la subida si el difuminado falló', () => {
    expect(puedeSubirse({ estado: 'error', motivo: 'modelo no cargó' })).toBe(false);
  });

  it('bloquea la subida si la imagen resultante está vacía', () => {
    expect(puedeSubirse({ estado: 'ok', imagen: new Uint8Array(), regionesDifuminadas: 0 })).toBe(
      false,
    );
  });

  it('permite la subida si el difuminado terminó bien', () => {
    expect(
      puedeSubirse({ estado: 'ok', imagen: new Uint8Array([1, 2, 3]), regionesDifuminadas: 2 }),
    ).toBe(true);
  });
});

// @vitest-environment happy-dom
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useZonaMapa } from './useZonaMapa.js';
import { configMapa } from './zona.js';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const a = {
  municipalidadId: 'a',
  nombre: 'Zona A',
  bbox: [0, 0, 4, 4],
  version: 1,
  bytes: 12,
  pmtilesUrl: '/mapas/a.pmtiles',
};
it('FR-014 FR-015 SC-004 prioriza municipio y luego el área menor', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json([
      a,
      { ...a, municipalidadId: 'b', bbox: [0, 0, 2, 2], pmtilesUrl: '/mapas/b.pmtiles' },
    ]),
  );
  for (const id of ['a', 'b']) {
    const { result } = renderHook(() =>
      useZonaMapa({ centro: { lng: 1, lat: 1 }, ...(id === 'a' ? { municipalidadId: id } : {}) }),
    );
    await waitFor(() =>
      expect(result.current).toMatchObject({ copia: { clave: 'zona-' + id + '-v1' } }),
    );
  }
});
it.each(['red', 'json'])('FR-016 SC-004 vuelve al respaldo ante error de %s', async (error) => {
  vi.stubGlobal('fetch', async () => {
    if (error === 'red') throw new TypeError();
    return new Response('{');
  });
  const { result } = renderHook(() => useZonaMapa({ municipalidadId: 'a' }));
  await waitFor(() => expect(result.current).toEqual(configMapa()));
});

// @vitest-environment happy-dom
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { useAreasObra } from './areas.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('FR-005 FR-008 FR-009 SC-001 SC-002 un pedido local por CUI, incluso si falla', async () => {
  const area = {
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
      ],
    ],
  };
  const pedir = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ cui: '1234567', area }))
    .mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockRejectedValueOnce(new Error());
  vi.stubGlobal('fetch', pedir);
  const { result, rerender } = renderHook((cuis: string[]) => useAreasObra(cuis), {
    initialProps: ['1234567', '1234567'],
  });
  rerender(['1234567', '2345678', '3456789']);
  await waitFor(() => expect(result.current.size).toBe(3));
  expect(result.current.get('1234567')).toEqual(area);
  expect(result.current.get('2345678')).toBeNull();
  expect(result.current.get('3456789')).toBeNull();
  rerender([]);
  rerender(['1234567', '2345678', '3456789']);
  expect(pedir.mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/obras/1234567/area',
    '/api/v1/obras/2345678/area',
    '/api/v1/obras/3456789/area',
  ]);
});

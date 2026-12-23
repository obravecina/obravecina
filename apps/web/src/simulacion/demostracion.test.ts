// @vitest-environment happy-dom
import { renderHook, act, cleanup } from '@testing-library/react';
import { it, expect, vi, afterEach } from 'vitest';
import { useEsDemostracion } from './demostracion.js';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it.each([
  [true, 200, true],
  [false, 200, false],
  [undefined, 200, false],
  ['true', 200, false],
  [true, 404, false],
  [true, 500, false],
  [true, 0, false],
] as const)(
  'FR-001 FR-002 FR-016 SC-002 marca %s con estado %i',
  async (marca, status, visible) => {
    const pedir = vi.fn<typeof fetch>(async () => {
      if (!status) throw Error();
      return Response.json({ obra: { demostracion: marca } }, { status });
    });
    vi.stubGlobal('fetch', pedir);
    const { result, rerender } = renderHook((cui: string) => useEsDemostracion(cui), {
      initialProps: '1234567',
    });
    await act(async () => {});
    expect(result.current).toBe(visible);
    rerender('');
    expect(result.current).toBe(false);
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(pedir.mock.calls[0]?.[0]).toBe('/api/v1/publica/obras/1234567');
  },
);

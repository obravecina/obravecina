import { describe, expect, it } from 'vitest';
import config from '../vite.config.js';

describe('cabeceras de la app (D-35, D-36)', () => {
  it('Vite envía COOP, COEP y una CSP sin orígenes externos para modelos y WASM', () => {
    const servidor = config.server?.headers ?? {};
    const vista = config.preview?.headers ?? {};
    for (const cabeceras of [servidor, vista]) {
      expect(cabeceras['Cross-Origin-Opener-Policy']).toBe('same-origin');
      expect(cabeceras['Cross-Origin-Embedder-Policy']).toBe('credentialless');
      const csp = String(cabeceras['Content-Security-Policy'] ?? '');
      expect(csp).toContain("script-src 'self'");
      expect(csp).toContain("'wasm-unsafe-eval'");
      expect(csp).toContain("connect-src 'self'");
      expect(csp).not.toMatch(/script-src[^;]*https?:/);
      expect(csp).not.toMatch(/connect-src[^;]*https?:/);
    }
  });
});

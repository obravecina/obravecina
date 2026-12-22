import { describe, expect, it } from 'vitest';
import config, { cspMarco } from '../vite.config.js';

describe('cabeceras de la app (D-35, D-36)', () => {
  it('Vite (desarrollo) envía COOP, COEP y una CSP sin orígenes externos para modelos y WASM', () => {
    const cabeceras = config.server?.headers ?? {};
    expect(cabeceras['Cross-Origin-Opener-Policy']).toBe('same-origin');
    expect(cabeceras['Cross-Origin-Embedder-Policy']).toBe('credentialless');
    const csp = String(cabeceras['Content-Security-Policy'] ?? '');
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).not.toMatch(/script-src[^;]*https?:/);
    expect(csp).not.toMatch(/connect-src[^;]*https?:/);
  });

  it('D-199: la vista previa no fija cabeceras globales; las pone el plugin solo en el HTML', () => {
    expect(config.preview?.headers).toEqual({});
  });

  it('la CSP del marco insertable es la del contrato: solo archivos propios y frame-ancestors *', () => {
    expect(cspMarco()).toBe(
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; " +
        "base-uri 'none'; form-action 'none'; frame-ancestors *",
    );
    expect(cspMarco()).not.toContain('unsafe-inline');
    // La app completa sigue sin poder insertarse.
    expect(String(config.server?.headers?.['Content-Security-Policy'])).toContain(
      "frame-ancestors 'none'",
    );
  });
});

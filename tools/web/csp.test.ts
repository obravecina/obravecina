/** FR-013 (014): el CI comprueba la meta CSP del index.html compilado. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { politicaSeguridad } from '../../packages/domain/src/seguridad/politica.ts';
import { INDICE, verificarCsp } from './csp.js';

const { cspMeta } = politicaSeguridad();
const meta = `<meta http-equiv="Content-Security-Policy" content="${cspMeta}" />`;
const html = (cabeza: string, cuerpo = '') =>
  `<!doctype html><html><head><meta charset="UTF-8" />${cabeza}</head><body>${cuerpo}</body></html>`;
const sano = html(
  `${meta}<script type="module" crossorigin src="/assets/index.js"></script>` +
    '<link rel="stylesheet" href="/assets/index.css">',
  '<div id="root"></div>',
);

describe('FR-013: verificarCsp', () => {
  it('FR-013: el index.html con la meta esperada y sin nada en línea pasa', () => {
    expect(verificarCsp(sano, cspMeta)).toEqual([]);
  });

  it('FR-013: sin meta CSP falla', () => {
    expect(verificarCsp(html('<script src="/a.js"></script>'), cspMeta).join()).toContain('hay 0');
  });

  it('FR-013: con otra política falla', () => {
    const otra = politicaSeguridad({ origenesFotos: ['https://fotos.example'] }).cspMeta;
    expect(verificarCsp(sano, otra).join()).toContain('no es la esperada');
  });

  it('FR-013: un script en línea falla', () => {
    expect(verificarCsp(html(meta, '<script>alert(1)</script>'), cspMeta).join()).toContain(
      'script en línea',
    );
  });

  it('FR-004, D-197: <style>, style= y on*= fallan', () => {
    expect(verificarCsp(html(`${meta}<style>a{}</style>`), cspMeta).join()).toContain('<style>');
    expect(verificarCsp(html(meta, '<div style="color:red"></div>'), cspMeta).join()).toContain(
      'atributo style',
    );
    expect(verificarCsp(html(meta, '<img src="/a.png" onerror="x()">'), cspMeta).join()).toContain(
      'manejador',
    );
  });

  it('FR-018: una meta con frame-ancestors falla', () => {
    const conMarco = `${cspMeta}; frame-ancestors 'none'`;
    const h = html(`<meta http-equiv="Content-Security-Policy" content="${conMarco}" />`);
    expect(verificarCsp(h, conMarco).join()).toContain('frame-ancestors');
  });

  it('FR-004: un script antes de la meta falla', () => {
    const h = html(`<script src="/a.js"></script>${meta}`);
    expect(verificarCsp(h, cspMeta).join()).toContain('antes de la meta');
  });

  it.runIf(existsSync(INDICE))('FR-013: el build presente cumple (si existe dist/)', () => {
    const presente = readFileSync(INDICE, 'utf8');
    // El build local puede tener otros orígenes: aquí solo se exige la forma.
    const contenido = /content="([^"]*)"/.exec(
      /<meta http-equiv="Content-Security-Policy"[^>]*>/.exec(presente)?.[0] ?? '',
    )?.[1];
    expect(contenido).toBeDefined();
    expect(verificarCsp(presente, contenido ?? '')).toEqual([]);
  });
});

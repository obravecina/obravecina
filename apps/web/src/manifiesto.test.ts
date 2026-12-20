/** FR-007 (010): el manifiesto de la PWA y el HTML declaran los iconos y los colores de marca. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const web = (ruta: string) => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8');

describe('manifiesto e index.html (FR-007)', () => {
  const config = web('vite.config.ts');
  const manifiesto = config.slice(config.indexOf('manifest: {'));

  it('FR-007: declara los iconos de 192, 512 any y 512 maskable', () => {
    const icono = (src: string, tam: string, uso: string) =>
      new RegExp(`src: '${src}',\\s*sizes: '${tam}',[^}]*purpose: '${uso}'`);
    expect(manifiesto).toMatch(icono('/icono-192\\.png', '192x192', 'any'));
    expect(manifiesto).toMatch(icono('/icono-512\\.png', '512x512', 'any'));
    expect(manifiesto).toMatch(icono('/icono-maskable-512\\.png', '512x512', 'maskable'));
  });

  it('FR-007: theme_color y background_color de la marca', () => {
    expect(manifiesto).toContain("theme_color: '#071A3A'");
    expect(manifiesto).toContain("background_color: '#F5F7FB'");
  });

  it('FR-007: index.html enlaza favicon, apple-touch-icon y theme-color', () => {
    const html = web('index.html');
    expect(html).toContain('<link rel="icon" href="/favicon.ico"');
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png"');
    expect(html).toContain('<meta name="theme-color" content="#071A3A"');
  });
});

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * FR-012, I1: el marco insertable no pasa por el service worker de la app. Una visita a
 * `/insertar/*` nunca recibe `index.html`, y sus archivos no están en el precaché porque el build
 * del marco corre después de `injectManifest`.
 */
const web = (...partes: string[]) => resolve(process.cwd(), 'apps/web', ...partes);

describe('FR-012: el service worker deja fuera el marco insertable', () => {
  it('la navegación a /insertar/ está en la denylist de NavigationRoute', () => {
    const sw = readFileSync(web('src/sw.ts'), 'utf8');
    expect(sw).toMatch(/denylist:\s*\[[^\]]*\/\^\\\/insertar\\\/\//);
  });

  it('el marco se construye después de la app, así que no entra al manifiesto de precaché', () => {
    const { scripts } = JSON.parse(readFileSync(web('package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    const build = scripts['build'] ?? '';
    const app = build.indexOf('vite build &&');
    const marco = build.indexOf('vite build -c vite.insertar.config.ts');
    expect(app).toBeGreaterThan(-1);
    expect(marco).toBeGreaterThan(app);
  });

  it('el precaché excluye insertar.html, insertar.js e insertar.css aunque estuvieran en la salida', () => {
    const config = readFileSync(web('vite.config.ts'), 'utf8');
    expect(config).toMatch(/globIgnores:\s*\[[^\]]*insertar\./);
  });
});

describe('011: el precaché deja fuera el mapa real y sus glyphs', () => {
  it('globIgnores excluye mapas/** (el .pmtiles y los .pbf se guardan solo bajo demanda)', () => {
    const config = readFileSync(web('vite.config.ts'), 'utf8');
    expect(config).toMatch(/globIgnores:\s*\[[^\]]*'mapas\/\*\*'/);
    expect(config).not.toMatch(/globPatterns:[^\]]*(pmtiles|pbf)/);
  });

  it('el service worker no registra ninguna ruta para /mapas/', () => {
    expect(readFileSync(web('src/sw.ts'), 'utf8')).not.toMatch(/mapas|pmtiles|\.pbf/);
  });
});

describe('FR-013 (010): el service worker no toca el alta del doble factor', () => {
  const sw = () => readFileSync(web('src/sw.ts'), 'utf8');

  it('ninguna ruta del service worker atiende las sesiones de panel ni de operación', () => {
    expect(sw()).not.toMatch(/sesion/);
    expect(sw()).not.toMatch(/\/panel|\/operacion/);
  });

  it('las rutas con caché de /api son solo las GET de puntos y canales; la navegación excluye /api/', () => {
    const fuente = sw();
    const patrones = [...fuente.matchAll(/\/\^\\\/api\\\/v1\\\/[^\n]*?\//g)].map((m) => m[0]);
    expect(patrones.length).toBeGreaterThan(0);
    for (const p of patrones) expect(p).not.toMatch(/sesion/);
    expect(fuente).toMatch(/denylist:\s*\[\/\^\\\/api\\\//);
  });
});

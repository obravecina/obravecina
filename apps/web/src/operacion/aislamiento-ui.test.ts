/**
 * FR-027 (010): `/operacion` no arrastra contenido ciudadano. Ningún archivo alcanzable por
 * importaciones desde `operacion/Operacion.tsx` (estáticas, dinámicas y CSS) vive en `panel/`,
 * `publica/`, `caso/`, `opinion/` ni `propuesta/`. Complementa la frontera de `ov_operacion` (009).
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = new URL('../', import.meta.url).pathname;
const RAIZ = join(SRC, 'operacion/Operacion.tsx');
const VETADAS = ['panel', 'publica', 'caso', 'opinion', 'propuesta'];

const IMPORTACION =
  /(?:\bimport|\bexport)\s+(?:type\s+)?(?:[^'"()]*?\sfrom\s+)?['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;

function resolver(desde: string, especificador: string): string | undefined {
  if (!especificador.startsWith('.')) return undefined; // paquetes: no son del repositorio web
  const base = resolve(dirname(desde), especificador);
  const candidatos = [
    base,
    base.replace(/\.js$/, '.tsx'),
    base.replace(/\.js$/, '.ts'),
    `${base}.tsx`,
    `${base}.ts`,
    join(base, 'index.ts'),
  ];
  return candidatos.find((c) => existsSync(c) && /\.(tsx?|css)$/.test(c));
}

/** Cierre transitivo de importaciones del repositorio web, ignorando las pruebas. */
function alcanzables(raiz: string): string[] {
  const vistos = new Set<string>();
  const pendientes = [raiz];
  while (pendientes.length > 0) {
    const actual = pendientes.pop() as string;
    if (vistos.has(actual)) continue;
    vistos.add(actual);
    if (actual.endsWith('.css')) continue;
    const codigo = readFileSync(actual, 'utf8');
    for (const m of codigo.matchAll(IMPORTACION)) {
      const destino = resolver(actual, (m[1] ?? m[2]) as string);
      if (destino && !/\.test\.tsx?$/.test(destino)) pendientes.push(destino);
    }
  }
  return [...vistos].map((a) => relative(SRC, a));
}

describe('FR-027: aislamiento de /operacion por importaciones', () => {
  const grafo = alcanzables(RAIZ);

  it('FR-027: el recorrido llega a las pantallas de operación y a los componentes base', () => {
    expect(grafo).toContain('operacion/Operacion.tsx');
    expect(grafo).toContain('operacion/Inicio.tsx');
    expect(grafo).toContain('componentes/ui/Boton.tsx');
    expect(grafo).toContain('componentes/ui/NavPildoras.tsx');
    expect(grafo).toContain('componentes/AltaTotp.tsx');
    expect(grafo).toContain('configuracion/PantallaConfiguracion.tsx');
  });

  it('FR-027: ningún archivo alcanzable vive en panel/, publica/, caso/, opinion/ ni propuesta/', () => {
    const malos = grafo.filter((r) => VETADAS.some((d) => r.startsWith(`${d}/`)));
    expect(malos).toEqual([]);
  });

  it('FR-027: los estilos de la operación no salen de estilos/ ni de operacion/', () => {
    const css = grafo.filter((r) => r.endsWith('.css'));
    expect(css.length).toBeGreaterThan(0);
    expect(css.filter((r) => !/^(estilos|operacion)\//.test(r))).toEqual([]);
  });
});

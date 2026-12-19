import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { InlineConfig, Plugin } from 'vite';

/**
 * Build aparte del marco insertable (007 US5; D-102). Script clásico (IIFE) más un archivo CSS:
 * la CSP del marco (`script-src 'self'; style-src 'self'`) no admite módulos ni estilos en línea.
 * Sin React, sin i18next, sin service worker ni manifiesto. Corre después del build de la app
 * (`emptyOutDir: false`), así que el marco no entra al precaché de la PWA.
 */
const aqui = dirname(fileURLToPath(import.meta.url));

/** Copia `insertar.html` a la salida (Vite lo trataría como entrada de un sitio, no de una biblioteca). */
function copiarHtml(): Plugin {
  return {
    name: 'obravecina:copiar-insertar-html',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'insertar.html',
        source: readFileSync(resolve(aqui, 'insertar.html'), 'utf8'),
      });
    },
  };
}

export function configInsertar(outDir = resolve(aqui, 'dist')): InlineConfig {
  return {
    root: aqui,
    configFile: false,
    logLevel: 'warn',
    publicDir: false,
    plugins: [copiarHtml()],
    build: {
      outDir,
      emptyOutDir: false,
      copyPublicDir: false,
      target: 'es2022',
      cssCodeSplit: false,
      lib: {
        entry: resolve(aqui, 'src/insertar/main.ts'),
        name: 'ObraVecinaInsertar',
        formats: ['iife'],
        fileName: () => 'insertar.js',
        cssFileName: 'insertar',
      },
    },
  };
}

/**
 * Construye el marco con la API de Vite. Vive aquí, y no en la prueba de peso, porque `vite` es una
 * dependencia de `apps/web` y no de la raíz del monorepo.
 */
export async function construirInsertar(outDir?: string): Promise<void> {
  const { build } = await import('vite');
  await build(configInsertar(outDir));
}

export default configInsertar();

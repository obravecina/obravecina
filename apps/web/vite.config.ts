import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// En desarrollo, /api va al servidor Hono local (server, script dev). `local run` de Amplify
// pasa PORT=3000 por entorno (no --port) y el backend local solo confía en ese origen
// (ADR 0004): Vite lo usa si viene; si no, su 5173 de siempre.
const puertoApi = process.env.OBRAVECINA_API_PORT ?? '8787';
const puertoWeb = process.env.PORT ? Number(process.env.PORT) : 5173;

/** Aislamiento de origen y CSP sin orígenes externos para modelos y WASM (D-35, D-36). */
const cabecerasApp = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
  'Content-Security-Policy': [
    "default-src 'self'",
    // 'unsafe-inline': el preámbulo de React Refresh en desarrollo. Sin orígenes externos.
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    // ws/wss: el cliente de Vite en desarrollo; los modelos y el WASM siguen en 'self'.
    "connect-src 'self' ws: wss:",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
};

/**
 * CSP del marco insertable (007 US5; contracts/insertar.md): solo archivos propios, sin estilos ni
 * scripts en línea, y `frame-ancestors *` para que otras webs lo inserten. En desarrollo hace falta
 * el WebSocket de Vite y los estilos en línea que inyecta; el build de verdad usa la CSP exacta.
 */
export function cspMarco(dev = false): string {
  return [
    "default-src 'none'",
    "script-src 'self'",
    dev ? "style-src 'self' 'unsafe-inline'" : "style-src 'self'",
    "img-src 'self'",
    dev ? "connect-src 'self' ws: wss:" : "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    'frame-ancestors *',
  ].join('; ');
}

const esRutaMarco = (url: string | undefined) =>
  url !== undefined && /^\/insertar\/obras\/[^/?#]+/.test(url);

/**
 * Sirve `insertar.html` en `/insertar/obras/{cui}` con las cabeceras del marco, en lugar de las de
 * la app (que llevan `frame-ancestors 'none'`, COOP y COEP). En desarrollo usa la fuente de
 * `src/insertar/main.ts`; en `vite preview`, el archivo compilado. Responde antes que el resto de
 * los middlewares, así que ninguna cabecera de la app se mezcla con las del marco.
 */
function marcoInsertable(): Plugin {
  const responder =
    (dev: boolean, leer: (url: string) => Promise<string | undefined>) =>
    (req: IncomingMessage, res: ServerResponse, siguiente: () => void) => {
      if (!esRutaMarco(req.url) || (req.method !== 'GET' && req.method !== 'HEAD'))
        return siguiente();
      void leer(req.url ?? '').then((html) => {
        if (html === undefined) return siguiente();
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Content-Security-Policy', cspMarco(dev));
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Cache-Control', 'no-cache');
        res.end(req.method === 'HEAD' ? '' : html);
      });
    };
  return {
    name: 'obravecina:marco-insertable',
    configureServer(servidor) {
      servidor.middlewares.use(
        responder(true, async (url) => {
          const fuente = readFileSync(resolve(servidor.config.root, 'insertar.html'), 'utf8')
            .replace('<link rel="stylesheet" href="/insertar.css" />', '')
            .replace(
              '<script src="/insertar.js" defer></script>',
              '<script type="module" src="/src/insertar/main.ts"></script>',
            );
          return servidor.transformIndexHtml(url, fuente);
        }),
      );
    },
    configurePreviewServer(servidor) {
      servidor.middlewares.use(
        responder(false, async () => {
          const archivo = resolve(
            servidor.config.root,
            servidor.config.build.outDir,
            'insertar.html',
          );
          return existsSync(archivo) ? readFileSync(archivo, 'utf8') : undefined;
        }),
      );
    },
  };
}

export default defineConfig({
  server: {
    port: puertoWeb,
    strictPort: true,
    headers: cabecerasApp,
    proxy: {
      '/api': `http://127.0.0.1:${puertoApi}`,
    },
  },
  preview: {
    headers: cabecerasApp,
  },
  plugins: [
    marcoInsertable(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // El registro lo hace main.tsx con virtual:pwa-register (T031).
      injectRegister: false,
      // El service worker es src/sw.ts: la caché sin conexión (D-24) y Background Sync (T053).
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
        // El marco insertable (007 US5) es otro build y nunca entra al precaché de la app.
        globIgnores: ['insertar.*'],
      },
      manifest: {
        name: 'ObraVecina',
        short_name: 'ObraVecina',
        description: 'Opina y sigue el avance de las obras de tu barrio.',
        lang: 'es-PE',
        theme_color: '#0b5d3b',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [],
      },
    }),
  ],
});

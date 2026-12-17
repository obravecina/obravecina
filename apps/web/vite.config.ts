import { defineConfig } from 'vite';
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

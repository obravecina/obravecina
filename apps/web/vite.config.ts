import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// En desarrollo, /api va al servidor Hono local (server, script dev). `local run` de Amplify
// pasa PORT=3000 por entorno (no --port) y el backend local solo confía en ese origen
// (ADR 0004): Vite lo usa si viene; si no, su 5173 de siempre.
const puertoApi = process.env.OBRAVECINA_API_PORT ?? '8787';
const puertoWeb = process.env.PORT ? Number(process.env.PORT) : 5173;

export default defineConfig({
  server: {
    port: puertoWeb,
    strictPort: true,
    proxy: {
      '/api': `http://127.0.0.1:${puertoApi}`,
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // El registro lo hace main.tsx con virtual:pwa-register (T031).
      injectRegister: false,
      // Sin conexión (research.md D-24): Workbox precarga el armazón, y las fichas de punto y las
      // siluetas se sirven de la caché mientras se actualizan. Los límites de entradas son
      // técnicos (cuánto ocupa la caché en el teléfono), no de comportamiento (principio XIII).
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Solo la ficha GET /api/v1/puntos/{codigo}; la disponibilidad y las capturas nunca.
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && /^\/api\/v1\/puntos\/[^/]+$/.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            method: 'GET',
            options: {
              cacheName: 'puntos',
              expiration: { maxEntries: 100 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // La silueta llega con una URL firmada que cambia en cada ficha: se busca sin la
            // consulta, para que la firma nueva no deje la copia guardada sin usar.
            urlPattern: ({ url }) => url.pathname.endsWith('-silueta.webp'),
            handler: 'StaleWhileRevalidate',
            method: 'GET',
            options: {
              cacheName: 'siluetas',
              matchOptions: { ignoreSearch: true },
              expiration: { maxEntries: 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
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

import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { pluginCabecerasPreview, pluginCspMeta, politicasDelBuild } from './vite.csp.js';
import { configInsertar } from './vite.insertar.config.js';

// En desarrollo, /api va al servidor Hono local (server, script dev). `local run` de Amplify
// pasa PORT=3000 por entorno (no --port) y el backend local solo confía en ese origen
// (ADR 0004): Vite lo usa si viene; si no, su 5173 de siempre.
const puertoApi = process.env.OBRAVECINA_API_PORT ?? '8787';
const puertoWeb = process.env.PORT ? Number(process.env.PORT) : 5173;

/**
 * Política del HTML (014, D-192): una sola función para `pnpm dev` (con `'unsafe-inline'` y `ws:`
 * para React Refresh), `vite preview` y el build (meta y service worker). El origen del bucket sale
 * de `OBRAVECINA_CSP_ORIGENES`, leída aquí en Node: nunca llega al cliente como variable.
 */
const politicas = politicasDelBuild(process.env);

/**
 * CSP del marco insertable (007 US5; contracts/insertar.md): solo archivos propios, sin estilos ni
 * scripts en línea, y `frame-ancestors *` para que otras webs lo inserten. Es la misma en
 * desarrollo, en `vite preview` y en el servidor: el marco no necesita nada más.
 */
export function cspMarco(): string {
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    'frame-ancestors *',
  ].join('; ');
}

const esRutaMarco = (url: string | undefined) =>
  url !== undefined && /^\/insertar\/obras\/[^/?#]+/.test(url);

const ARCHIVOS_MARCO: Readonly<Record<string, string>> = {
  '/insertar.js': 'text/javascript; charset=utf-8',
  '/insertar.css': 'text/css; charset=utf-8',
};

type Salida = Readonly<Record<string, string>>;

/**
 * Sirve el marco en `/insertar/obras/{cui}` con las cabeceras del marco, en lugar de las de la app
 * (que llevan `frame-ancestors 'none'`, COOP y COEP). Responde antes que el resto de los
 * middlewares, así que ninguna cabecera de la app se mezcla con las del marco.
 *
 * En desarrollo compila el marco en memoria con `configInsertar()` y sirve ese mismo script clásico
 * (`insertar.js` e `insertar.css`) y no los módulos de Vite: bajo `sandbox` sin `allow-same-origin`
 * el origen del marco es opaco, y un `<script type="module">` exigiría CORS. Así desarrollo, preview
 * y producción corren el mismo código con la misma CSP. En `vite preview` sirve `dist/`.
 */
function marcoInsertable(): Plugin {
  const responder =
    (leerHtml: () => Promise<string | undefined>) =>
    (req: IncomingMessage, res: ServerResponse, siguiente: () => void) => {
      if (!esRutaMarco(req.url) || (req.method !== 'GET' && req.method !== 'HEAD'))
        return siguiente();
      void leerHtml().then((html) => {
        if (html === undefined) return siguiente();
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Content-Security-Policy', cspMarco());
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Cache-Control', 'no-cache');
        res.end(req.method === 'HEAD' ? '' : html);
      });
    };
  return {
    name: 'obravecina:marco-insertable',
    configureServer(servidor) {
      let compilado: Promise<Salida> | undefined;
      const compilar = (): Promise<Salida> => {
        compilado ??= (async () => {
          const { build } = await import('vite');
          const base = configInsertar();
          const resultado = await build({ ...base, build: { ...base.build, write: false } });
          const salidas = Array.isArray(resultado) ? resultado : [resultado];
          const archivos: Record<string, string> = {};
          for (const salida of salidas) {
            if (!('output' in salida)) continue;
            for (const o of salida.output) {
              archivos[`/${o.fileName}`] =
                o.type === 'chunk'
                  ? o.code
                  : typeof o.source === 'string'
                    ? o.source
                    : new TextDecoder().decode(o.source);
            }
          }
          return archivos;
        })();
        // Un fallo de compilación no se queda guardado: el siguiente pedido lo reintenta.
        compilado.catch(() => (compilado = undefined));
        return compilado;
      };
      // Al cambiar la fuente del marco o sus textos, se vuelve a compilar en el siguiente pedido.
      servidor.watcher.on('change', (archivo) => {
        if (archivo.includes('/src/insertar/') || archivo.endsWith('/insertar.html'))
          compilado = undefined;
      });
      servidor.middlewares.use(responder(async () => (await compilar())['/insertar.html']));
      servidor.middlewares.use((req, res, siguiente) => {
        const ruta = (req.url ?? '').split('?')[0] ?? '';
        const tipo = ARCHIVOS_MARCO[ruta];
        if (tipo === undefined || (req.method !== 'GET' && req.method !== 'HEAD'))
          return siguiente();
        void compilar().then((archivos) => {
          const cuerpo = archivos[ruta];
          if (cuerpo === undefined) return siguiente();
          res.statusCode = 200;
          res.setHeader('Content-Type', tipo);
          res.setHeader('Cache-Control', 'no-cache');
          res.end(req.method === 'HEAD' ? '' : cuerpo);
        });
      });
    },
    configurePreviewServer(servidor) {
      servidor.middlewares.use(
        responder(async () => {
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
  // `dist/.vite/manifest.json` lo lee tools/web/fragmentos.ts (010, FR-014): qué entra al bundle inicial.
  build: { manifest: true },
  // Las cabeceras que el service worker agrega a sus navegaciones (014 D-193, FR-005).
  define: {
    __OBRAVECINA_CABECERAS_HTML__: JSON.stringify(politicas.produccion.cabeceras),
    __OBRAVECINA_ORIGENES_FOTOS__: JSON.stringify(politicas.origenesFotos),
  },
  server: {
    port: puertoWeb,
    strictPort: true,
    headers: politicas.desarrollo.cabeceras,
    proxy: {
      '/api': `http://127.0.0.1:${puertoApi}`,
    },
  },
  // Vacío a propósito: sin esto, `vite preview` usa `server.headers` (las de desarrollo) en todos los
  // archivos. La política de producción la pone `pluginCabecerasPreview`, solo en el HTML (D-199).
  preview: { headers: {} },
  plugins: [
    pluginCspMeta(politicas),
    // `vite preview` sirve la política de producción solo en el HTML, como Amplify (FR-012, D-199).
    pluginCabecerasPreview(politicas),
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
        // El marco insertable (007 US5) es otro build y nunca entra al precaché de la app. Tampoco
        // el mapa real ni sus glyphs (011): se bajan solo si la persona los pide.
        globIgnores: ['insertar.*', 'mapas/**'],
      },
      manifest: {
        name: 'ObraVecina',
        short_name: 'ObraVecina',
        description: 'Opina y sigue el avance de las obras de tu barrio.',
        lang: 'es-PE',
        theme_color: '#071A3A',
        background_color: '#F5F7FB',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icono-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icono-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/icono-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
});

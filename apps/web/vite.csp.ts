import {
  leerOrigenesCsp,
  politicaSeguridad,
  type PoliticaSeguridad,
} from '@obravecina/domain/seguridad';
import type { Plugin } from 'vite';

type Entorno = Readonly<Record<string, string | undefined>>;

/** Variable de build con los orígenes del bucket de fotos (014 FR-006). Sin prefijo `VITE_`. */
export const VARIABLE_ORIGENES = 'OBRAVECINA_CSP_ORIGENES';

export interface PoliticasDelBuild {
  /** La del build de producción: meta, service worker y `vite preview` (FR-004, FR-005, FR-012). */
  readonly produccion: PoliticaSeguridad;
  /** La de `pnpm dev`: la misma con `'unsafe-inline'` y `ws:` para React Refresh. */
  readonly desarrollo: PoliticaSeguridad;
  /** Avisos para el registro del build. Nunca repiten el valor de la variable. */
  readonly avisos: readonly string[];
  /** Orígenes del bucket ya validados: el service worker solo cachea siluetas de ellos (D-199). */
  readonly origenesFotos: readonly string[];
}

/**
 * Lee `OBRAVECINA_CSP_ORIGENES` en Node (nunca llega al cliente) y arma las políticas (D-192).
 * Vacía: política solo con `'self'` y un aviso (FR-017). Inválida: lanza `ErrorOrigenCsp` (FR-006).
 */
export function politicasDelBuild(entorno: Entorno): PoliticasDelBuild {
  const origenesFotos = leerOrigenesCsp(entorno[VARIABLE_ORIGENES]);
  const avisos =
    origenesFotos.length === 0
      ? [
          `${VARIABLE_ORIGENES} está vacía: la CSP queda solo con 'self' y las fotos del bucket no ` +
            'cargarán. Bien para el CI y local; scripts/desplegar-preview.sh la exige.',
        ]
      : [];
  return {
    produccion: politicaSeguridad({ origenesFotos, modo: 'produccion' }),
    desarrollo: politicaSeguridad({ origenesFotos, modo: 'desarrollo' }),
    avisos,
    origenesFotos,
  };
}

/**
 * ¿Es una navegación al HTML de la app? Rutas sin extensión o `index.html`, fuera de `/api` y del
 * marco insertable (`/insertar/…`, que tiene sus propias cabeceras).
 */
export function esPedidoHtml(url: string | undefined): boolean {
  const ruta = (url ?? '/').split(/[?#]/)[0] ?? '/';
  if (ruta === '/api' || ruta.startsWith('/api/') || ruta.startsWith('/insertar/')) return false;
  const ultimo = ruta.slice(ruta.lastIndexOf('/') + 1);
  return !ultimo.includes('.') || ultimo === 'index.html';
}

/**
 * `vite preview` como Amplify (D-199, FR-012): la política de producción solo en el HTML (lo que
 * ponen Hono y el service worker); los archivos estáticos (scripts de los workers incluidos) salen
 * sin ella, como del CDN. Con `preview.headers`, Vite las ponía en todo y escondía el fallo de los
 * workers con COEP.
 */
export function pluginCabecerasPreview(politicas: PoliticasDelBuild): Plugin {
  return {
    name: 'obravecina:cabeceras-preview',
    configurePreviewServer(servidor) {
      servidor.middlewares.use((req, res, siguiente) => {
        if (esPedidoHtml(req.url)) {
          for (const [nombre, valor] of Object.entries(politicas.produccion.cabeceras)) {
            res.setHeader(nombre, valor);
          }
        }
        siguiente();
      });
    },
  };
}

const escaparAtributo = (texto: string) =>
  texto.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** La etiqueta meta de la CSP. Sin `frame-ancestors`, que una meta no admite (FR-018). */
export function etiquetaMetaCsp(politica: PoliticaSeguridad): string {
  return `<meta http-equiv="Content-Security-Policy" content="${escaparAtributo(politica.cspMeta)}" />`;
}

/**
 * Inserta la meta CSP en el `index.html` del build de producción (D-192, FR-004), justo después de
 * `<meta charset>` y antes de cualquier `<link>` o `<script>`. Solo en `vite build`: `pnpm dev`
 * sigue con sus cabeceras de desarrollo. No toca otros HTML (el marco insertable es otro build).
 */
export function pluginCspMeta(politicas: PoliticasDelBuild): Plugin {
  return {
    name: 'obravecina:csp-meta',
    apply: 'build',
    configResolved(config) {
      for (const aviso of politicas.avisos) config.logger.warn(aviso);
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.path.endsWith('/index.html')) return html;
        const meta = etiquetaMetaCsp(politicas.produccion);
        const charset = /<meta\s+charset=[^>]*>/i;
        if (charset.test(html)) return html.replace(charset, (m) => `${m}\n    ${meta}`);
        return html.replace(/<head[^>]*>/i, (m) => `${m}\n    ${meta}`);
      },
    },
  };
}

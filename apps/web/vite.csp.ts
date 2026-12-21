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

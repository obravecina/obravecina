import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearRutasPanel, type OpcionesPanel } from './rutas/v1/panel.js';
import { crearRutasOperacion, type OpcionesOperacion } from './rutas/v1/operacion.js';
import { Hono } from 'hono';
import { numeroVigente, politicaSeguridad } from '@obravecina/domain';
import type { RepositorioPaginaPublica } from '@obravecina/ports';
import { conVistaPrevia } from './publica/og.js';
import { origenDelPedido } from './publica/origen.js';

export { origenDelPedido };
import { secureHeaders } from 'hono/secure-headers';
import { problema } from './problema.js';
import { registrarPedidos, type Registrador } from './middleware/sin-registro-de-cuerpo.js';
import { quitarIp } from './middleware/sin-ip-en-registros.js';
import { crearRutaCron, type OpcionesCron } from './rutas/cron.js';
import { crearRutasCapturas } from './rutas/v1/capturas.js';
import type { DependenciasV1 } from './rutas/v1/dependencias.js';
import { crearRutasDetectores } from './rutas/v1/detectores.js';
import { conCabecerasApiPublica, crearRutasApiPublica } from './rutas/v1/api-publica.js';
import { crearRutasObrasApi } from './rutas/v1/obras-api.js';
import { crearRutaContrato } from './rutas/v1/contrato.js';
import { crearRutasSuscripciones } from './rutas/v1/suscripciones.js';
import { crearRutasOpiniones } from './rutas/v1/opiniones.js';
import { crearRutasDisponibilidadPropuesta, crearRutasPropuestas } from './rutas/v1/propuestas.js';
import { crearRutasCasos } from './rutas/v1/casos.js';
import { crearRutaCanalesDeObra, crearRutasCanales } from './rutas/v1/canales.js';
import {
  crearRutaAreaObra,
  crearRutaFicha,
  crearRutaPreguntasFrecuentes,
} from './rutas/v1/fichas.js';
import { crearRutasResultadoObra, crearRutasResultadoPunto } from './rutas/v1/resultados.js';
import { crearRutasTemas } from './rutas/v1/temas.js';
import { crearRutasMapa, crearRutasPuntos } from './rutas/v1/puntos.js';
import { conCabecerasPublicas, crearRutasPublica } from './rutas/v1/publica.js';

/**
 * API de ObraVecina (001/research.md D-01 y D-02). Vive bajo /api: el adaptador de Node.js de
 * Amplify conserva el prefijo. No depende de ninguna nube: los adaptadores se inyectan desde
 * main y el contenedor (D-05).
 */
export interface OpcionesApp {
  readonly panel?: OpcionesPanel;
  /** Panel de la instalación (009): solo con identidad y `RepositorioOperacion`. */
  readonly operacion?: OpcionesOperacion;
  /** URL del backend que la PWA llama desde el navegador; se permite en connect-src. */
  readonly urlBackend?: string;
  /** Recibe una entrada por pedido, sin cuerpo ni consulta (FR-004). Sin él, no se anota nada. */
  readonly registrador?: Registrador;
  /** Monta `POST /api/cron` (ADR 0009). Sin estas opciones, la ruta no existe. */
  readonly cron?: OpcionesCron;
  /** Monta las rutas /api/v1 de la captura (001 historia 1). Sin ellas, esas rutas no existen. */
  readonly v1?: DependenciasV1;
}

export function crearApp(opciones: OpcionesApp = {}) {
  const connectSrc = ["'self'", ...(opciones.urlBackend ? [opciones.urlBackend] : [])];
  const app = new Hono().basePath('/api');

  if (opciones.registrador) {
    const registrador = opciones.registrador;
    app.use(
      '*',
      registrarPedidos((entrada) => {
        registrador({
          ...entrada,
          ruta: quitarIp(entrada.ruta),
          ...(entrada.error !== undefined && { error: quitarIp(entrada.error) }),
        });
      }),
    );
  }

  // Va antes de `secureHeaders` para que sus cabeceras finales (CORP cruzada) ganen en la página pública.
  app.use('/v1/publica/*', conCabecerasPublicas);
  app.use('/v1/obras/:cui/resumen', conCabecerasApiPublica);
  app.use('/v1/obras/:cui/puntos/:codigo/time-lapse', conCabecerasApiPublica);
  app.use(
    '*',
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        // Modelos y WASM solo desde este origen (D-35, D-36). 'wasm-unsafe-eval' no abre un origen.
        scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
        connectSrc,
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        workerSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"],
      },
      strictTransportSecurity: 'max-age=63072000; includeSubDomains',
      xFrameOptions: 'DENY',
      referrerPolicy: 'no-referrer',
      crossOriginOpenerPolicy: 'same-origin',
      crossOriginEmbedderPolicy: 'credentialless',
    }),
  );

  app.get('/salud', (c) => c.json({ estado: 'ok' }));
  if (opciones.panel) app.route('/v1/panel', crearRutasPanel(opciones.panel));
  if (opciones.operacion) app.route('/v1/operacion', crearRutasOperacion(opciones.operacion));
  if (opciones.cron) app.route('/cron', crearRutaCron(opciones.cron));
  app.route('/v1', crearRutaContrato());

  if (opciones.v1) {
    app.route('/v1/puntos', crearRutasResultadoPunto(opciones.v1));
    app.route('/v1/puntos', crearRutasPuntos(opciones.v1));
    app.route('/v1/obras', crearRutasObrasApi(opciones.v1));
    app.route('/v1/suscripciones', crearRutasSuscripciones(opciones.v1));
    app.route('/v1/obras', crearRutasApiPublica(opciones.v1));
    app.route('/v1/obras', crearRutasResultadoObra(opciones.v1));
    app.route('/v1/mapa', crearRutasMapa(opciones.v1));
    app.route('/v1/capturas', crearRutasCapturas(opciones.v1));
    app.route('/v1/detectores', crearRutasDetectores(opciones.v1));
    app.route('/v1/municipalidades', crearRutasTemas(opciones.v1));
    app.route('/v1/opiniones', crearRutasOpiniones(opciones.v1));
    if (opciones.v1.paginaPublica && opciones.v1.reducidas)
      app.route('/v1/publica', crearRutasPublica(opciones.v1));
    if (opciones.v1.propuestas) {
      app.route('/v1/obras', crearRutasDisponibilidadPropuesta(opciones.v1));
      app.route('/v1/propuestas', crearRutasPropuestas(opciones.v1));
    }
    app.route('/v1/obras', crearRutaAreaObra(opciones.v1));
    if (opciones.v1.casos) {
      app.route('/v1/obras', crearRutaFicha(opciones.v1));
      app.route('/v1/obras', crearRutaCanalesDeObra(opciones.v1));
      app.route('/v1/obras', crearRutaPreguntasFrecuentes(opciones.v1));
      app.route('/v1/municipalidades', crearRutasCanales(opciones.v1));
      app.route('/v1/casos', crearRutasCasos(opciones.v1));
    }
  }

  app.notFound((c) => problema(c, 404, 'no_encontrado', 'Not Found'));
  app.onError((_error, c) => problema(c, 500, 'error_interno', 'Internal Server Error'));

  return app;
}

/**
 * Lee el primer archivo que exista de la lista. Las rutas de cada archivo van escritas completas y
 * sin plantillas: el trazador de dependencias de `adapter-nodejs` trata una ruta con partes
 * variables como un patrón y recorre `static/assets/` del frontend, que no puede analizar.
 */
function primeroQueExista(candidatas: readonly string[]): string | undefined {
  const ruta = candidatas.find((c) => existsSync(c));
  return ruta === undefined ? undefined : readFileSync(ruta, 'utf8');
}

/**
 * Busca y lee el `index.html` compilado de la SPA. Prioriza `static/index.html` respecto a
 * `process.cwd()` (en Lambda, `.amplify/compute/default/static/index.html`), y recurre a rutas
 * relativas a `baseUrl` para ejecuciones locales o desde el monorepo.
 */
export function leerIndiceSpa(baseUrl: string, cwd = process.cwd()): string | undefined {
  return primeroQueExista([
    resolve(cwd, 'static/index.html'),
    fileURLToPath(new URL('../../../static/index.html', baseUrl)),
    fileURLToPath(new URL('../../apps/web/dist/index.html', baseUrl)),
    fileURLToPath(new URL('../../../../../static/index.html', baseUrl)),
  ]);
}

interface ServidorFetch {
  readonly fetch: (request: Request, env?: unknown) => Response | Promise<Response>;
}

export interface OpcionesFallbackSpa {
  /** Con él, `GET /obras/{cui}` lleva `og:*` y `twitter:card` de la instantánea (FR-016). */
  readonly paginaPublica?: RepositorioPaginaPublica;
  /** Origen absoluto para `og:image`; sin él, el origen del pedido. */
  readonly origenPublico?: string;
  /** Contenido de `insertar.html` (va dentro del bundle): con él se sirve `/insertar/obras/{cui}` con las cabeceras del marco (D-103). */
  readonly htmlInsertar?: string;
  /**
   * Cabeceras de la política del HTML de la app (014 FR-008), de `politicaSeguridad`. Sin ellas, la
   * política sin orígenes externos. Nunca se aplican al marco insertable (FR-009).
   */
  readonly cabecerasHtml?: Readonly<Record<string, string>>;
}

/**
 * Cabeceras del marco insertable (contracts/insertar.md). Sin `X-Frame-Options`, COOP, COEP ni
 * cookies; solo archivos propios y `frame-ancestors *`. La caché sale de `publica.actualizacion_max_min`.
 */
function cabecerasMarco(): Record<string, string> {
  return {
    'Content-Security-Policy': [
      "default-src 'none'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self'",
      "connect-src 'self'",
      "base-uri 'none'",
      "form-action 'none'",
      'frame-ancestors *',
    ].join('; '),
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': `public, max-age=${numeroVigente('publica.actualizacion_max_min') * 60}`,
  };
}

/**
 * Envuelve la API `/api` con un fallback GET/HEAD para rutas de la SPA (p. ej. `/panel/obras`).
 * Toda ruta bajo `/api` o `/health` (incluidas las inexistentes, 404 RFC 9457), los métodos
 * distintos de GET/HEAD y las rutas cuyo último segmento tiene extensión (archivos estáticos
 * faltantes) pasan a `api`. `/insertar/obras/{cui}` sirve el marco insertable y `/obras/{cui}`
 * agrega la vista previa en redes; sin instantánea, sirve el HTML de la SPA sin cambios.
 */
export function conFallbackSpa(
  api: ServidorFetch,
  htmlSpa: string,
  opciones: OpcionesFallbackSpa = {},
): Hono {
  const servidor = new Hono();
  const delegar = (c: { req: { raw: Request }; env: unknown }) => api.fetch(c.req.raw, c.env);
  servidor.all('/api', delegar);
  servidor.all('/api/*', delegar);
  servidor.all('/health', delegar);
  servidor.all('/health/*', delegar);
  const { htmlInsertar, paginaPublica } = opciones;
  // El marco se registra antes que todo lo demás y con sus propias cabeceras (FR-009).
  if (htmlInsertar !== undefined) {
    servidor.get('/insertar/obras/:cui', (c) => c.html(htmlInsertar, 200, cabecerasMarco()));
  }
  const cabeceras = {
    ...(opciones.cabecerasHtml ?? politicaSeguridad().cabeceras),
    'Cache-Control': 'no-cache',
  };
  if (paginaPublica) {
    servidor.get('/obras/:cui', async (c) => {
      try {
        const fila = await paginaPublica.leer(c.req.param('cui'));
        if (!fila) return c.html(htmlSpa, 200, cabeceras);
        const origen = opciones.origenPublico ?? origenDelPedido(c.req.raw);
        return c.html(conVistaPrevia(htmlSpa, fila.datos, origen), 200, cabeceras);
      } catch {
        // La vista previa es un extra: si el repositorio falla, la página sigue sirviéndose.
        return c.html(htmlSpa, 200, cabeceras);
      }
    });
  }
  servidor.get('*', (c) => {
    const ultimoSegmento = c.req.path.slice(c.req.path.lastIndexOf('/') + 1);
    if (ultimoSegmento.includes('.')) return api.fetch(c.req.raw, c.env);
    return c.html(htmlSpa, 200, cabeceras);
  });
  servidor.all('*', delegar);
  return servidor;
}

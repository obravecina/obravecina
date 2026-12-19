import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearRutasPanel, type OpcionesPanel } from './rutas/v1/panel.js';
import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { problema } from './problema.js';
import { registrarPedidos, type Registrador } from './middleware/sin-registro-de-cuerpo.js';
import { quitarIp } from './middleware/sin-ip-en-registros.js';
import { crearRutaCron, type OpcionesCron } from './rutas/cron.js';
import { crearRutasCapturas } from './rutas/v1/capturas.js';
import type { DependenciasV1 } from './rutas/v1/dependencias.js';
import { crearRutasDetectores } from './rutas/v1/detectores.js';
import { crearRutasOpiniones } from './rutas/v1/opiniones.js';
import { crearRutasDisponibilidadPropuesta, crearRutasPropuestas } from './rutas/v1/propuestas.js';
import { crearRutasCasos } from './rutas/v1/casos.js';
import { crearRutaCanalesDeObra, crearRutasCanales } from './rutas/v1/canales.js';
import { crearRutaFicha, crearRutaPreguntasFrecuentes } from './rutas/v1/fichas.js';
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
  if (opciones.cron) app.route('/cron', crearRutaCron(opciones.cron));
  if (opciones.v1) {
    app.route('/v1/puntos', crearRutasResultadoPunto(opciones.v1));
    app.route('/v1/puntos', crearRutasPuntos(opciones.v1));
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
 * Busca y lee el `index.html` compilado de la SPA. Prioriza `static/index.html` respecto a
 * `process.cwd()` (en Lambda, `.amplify/compute/default/static/index.html`), y recurre a rutas
 * relativas a `baseUrl` para ejecuciones locales o desde el monorepo.
 */
export function leerIndiceSpa(baseUrl: string, cwd = process.cwd()): string | undefined {
  const candidatas = [
    resolve(cwd, 'static/index.html'),
    fileURLToPath(new URL('../../../static/index.html', baseUrl)),
    fileURLToPath(new URL('../../apps/web/dist/index.html', baseUrl)),
    fileURLToPath(new URL('../../../../../static/index.html', baseUrl)),
  ];
  for (const ruta of candidatas) {
    if (existsSync(ruta)) return readFileSync(ruta, 'utf8');
  }
  return undefined;
}

interface ServidorFetch {
  readonly fetch: (request: Request, env?: unknown) => Response | Promise<Response>;
}

/**
 * Envuelve la API `/api` con un fallback GET/HEAD para rutas de la SPA (p. ej. `/panel/obras`).
 * Toda ruta bajo `/api` o `/health` (incluidas las inexistentes, 404 RFC 9457), los métodos
 * distintos de GET/HEAD y las rutas cuyo último segmento tiene extensión (archivos estáticos
 * faltantes) pasan a `api`.
 */
export function conFallbackSpa(api: ServidorFetch, htmlSpa: string): Hono {
  const servidor = new Hono();
  const delegar = (c: { req: { raw: Request }; env: unknown }) => api.fetch(c.req.raw, c.env);
  servidor.all('/api', delegar);
  servidor.all('/api/*', delegar);
  servidor.all('/health', delegar);
  servidor.all('/health/*', delegar);
  servidor.get('*', (c) => {
    const ultimoSegmento = c.req.path.slice(c.req.path.lastIndexOf('/') + 1);
    if (ultimoSegmento.includes('.')) return api.fetch(c.req.raw, c.env);
    return c.html(htmlSpa, 200, { 'Cache-Control': 'no-cache' });
  });
  servidor.all('*', delegar);
  return servidor;
}

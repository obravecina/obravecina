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
import { crearRutasResultadoObra, crearRutasResultadoPunto } from './rutas/v1/resultados.js';
import { crearRutasTemas } from './rutas/v1/temas.js';
import { crearRutasMapa, crearRutasPuntos } from './rutas/v1/puntos.js';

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
  }

  app.notFound((c) => problema(c, 404, 'no_encontrado', 'Not Found'));
  app.onError((_error, c) => problema(c, 500, 'error_interno', 'Internal Server Error'));

  return app;
}

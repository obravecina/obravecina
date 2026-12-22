/**
 * Política de seguridad del HTML de la app (014, D-191). Una sola función la arma para el build
 * (meta en `index.html`), el service worker y el servidor (FR-001). Pura y sin nube: el único
 * origen externo, el del bucket de fotos, entra como lista ya configurada.
 */

export type ModoPolitica = 'produccion' | 'desarrollo';

export interface OpcionesPolitica {
  /** Orígenes del bucket de fotos (siluetas firmadas y POST firmado). Se validan uno por uno. */
  readonly origenesFotos?: readonly string[];
  /** `desarrollo` agrega lo que pide el servidor de Vite (React Refresh y su WebSocket). */
  readonly modo?: ModoPolitica;
}

export interface PoliticaSeguridad {
  /** CSP completa, para la cabecera HTTP: termina en `frame-ancestors 'none'`. */
  readonly cspCabecera: string;
  /** La misma CSP sin `frame-ancestors`, que una meta no admite (FR-018). */
  readonly cspMeta: string;
  /** Todas las cabeceras de la app para el HTML (FR-005, FR-007, FR-008). */
  readonly cabeceras: Readonly<Record<string, string>>;
}

export class ErrorOrigenCsp extends Error {
  override readonly name = 'ErrorOrigenCsp';
}

/** Cámara, ubicación y sensores de movimiento solo para el propio origen; lo demás, negado (FR-007). */
const PERMISOS = [
  'camera=(self)',
  'geolocation=(self)',
  'accelerometer=(self)',
  'gyroscope=(self)',
  'magnetometer=(self)',
  'microphone=()',
  'payment=()',
  'usb=()',
  'serial=()',
  'bluetooth=()',
  'display-capture=()',
].join(', ');

const ETIQUETA = '[a-z0-9](?:[a-z0-9-]*[a-z0-9])?';
/** `https?://` + host (nombre DNS o `[::1]`) + puerto opcional sin ceros a la izquierda. */
const ORIGEN = new RegExp(
  `^https?://(\\[::1\\]|${ETIQUETA}(?:\\.${ETIQUETA})*)(?::([1-9][0-9]{0,4}))?$`,
);

/** `http:` solo hacia la propia máquina o un servicio de Docker (nombre sin puntos). */
function esHostLocal(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(hostname)
  );
}

/**
 * Valida un origen para la CSP (FR-006): `https://host[:puerto]`, o `http://` solo hacia
 * `localhost`, `127.0.0.1`, `[::1]` o un nombre de servicio sin puntos. Sin ruta, consulta,
 * credenciales ni comodines. Devuelve el origen sin espacios. El mensaje de error no repite el
 * valor: puede nombrar un bucket.
 */
export function validarOrigen(texto: string): string {
  const origen = texto.trim();
  if (origen === '') throw new ErrorOrigenCsp('El origen está vacío.');
  if (origen.includes('*')) throw new ErrorOrigenCsp('El origen no admite comodines.');
  const esquema = /^(https?):\/\//.exec(origen)?.[1];
  if (esquema === undefined) {
    throw new ErrorOrigenCsp('El origen debe empezar por https:// (o http:// en local).');
  }
  // Solo esquema://host[:puerto], en minúsculas: nada de ruta, consulta, credenciales ni `;`.
  const forma = ORIGEN.exec(origen);
  const puerto = forma?.[2];
  if (!forma || (puerto !== undefined && Number(puerto) > 65535)) {
    throw new ErrorOrigenCsp(
      'El origen debe ser esquema://host[:puerto] en minúsculas, sin ruta, barra final, consulta ni credenciales.',
    );
  }
  if (esquema === 'http' && !esHostLocal(forma[1] ?? '')) {
    throw new ErrorOrigenCsp(
      'http:// solo vale para localhost, 127.0.0.1, [::1] o un servicio local sin puntos.',
    );
  }
  return origen;
}

/**
 * Lee una lista de orígenes separada por comas (`OBRAVECINA_CSP_ORIGENES`). Vacía o ausente da una
 * lista vacía (FR-017); un origen inválido hace fallar con su posición (FR-006).
 */
export function leerOrigenesCsp(texto: string | undefined): string[] {
  const partes = (texto ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p !== '');
  return partes.map((parte, i) => {
    try {
      return validarOrigen(parte);
    } catch (error) {
      const motivo = error instanceof Error ? error.message : String(error);
      throw new ErrorOrigenCsp(`OBRAVECINA_CSP_ORIGENES: el origen n.º ${i + 1}: ${motivo}`);
    }
  });
}

/** Arma la política de la app (D-191). Lanza `ErrorOrigenCsp` si un origen no es válido. */
export function politicaSeguridad(opciones: OpcionesPolitica = {}): PoliticaSeguridad {
  const desarrollo = opciones.modo === 'desarrollo';
  const fotos = [...new Set((opciones.origenesFotos ?? []).map(validarOrigen))];
  const enLinea = desarrollo ? ["'unsafe-inline'"] : [];

  const directivas: readonly (readonly string[])[] = [
    ['default-src', "'self'"],
    // Modelos y WASM solo desde este origen (001 D-35, D-36); 'wasm-unsafe-eval' no abre orígenes.
    ['script-src', "'self'", ...enLinea, "'wasm-unsafe-eval'"],
    ['style-src', "'self'", ...enLinea],
    ['img-src', "'self'", 'data:', 'blob:', ...fotos],
    // Teselas PMTiles y glifos .pbf del mismo origen; el bucket para siluetas y subidas firmadas.
    ['connect-src', "'self'", ...fotos, ...(desarrollo ? ['ws:', 'wss:'] : [])],
    ['media-src', "'self'", 'blob:'],
    ['worker-src', "'self'", 'blob:'],
    ['font-src', "'self'"],
    ['manifest-src', "'self'"],
    ['frame-src', "'none'"],
    ['object-src', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
  ];
  const cspMeta = directivas.map((d) => d.join(' ')).join('; ');
  const cspCabecera = `${cspMeta}; frame-ancestors 'none'`;

  return {
    cspCabecera,
    cspMeta,
    cabeceras: {
      'Content-Security-Policy': cspCabecera,
      'Cross-Origin-Opener-Policy': 'same-origin',
      // COEP solo en desarrollo (D-199). En producción los workers (MapLibre, difuminado) salen del
      // CDN sin COEP, y con COEP en el documento Chrome no los carga; el difuminado ya usa un hilo
      // cuando no hay aislamiento (002 D-35). El servidor de Vite sí pone COEP en cada archivo.
      ...(desarrollo && { 'Cross-Origin-Embedder-Policy': 'credentialless' }),
      'Permissions-Policy': PERMISOS,
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  };
}

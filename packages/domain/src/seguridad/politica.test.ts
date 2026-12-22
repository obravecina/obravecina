import { describe, expect, it } from 'vitest';
import { ErrorOrigenCsp, leerOrigenesCsp, politicaSeguridad, validarOrigen } from './politica.js';

const BUCKET = 'https://fotos-demo.s3.us-east-2.amazonaws.com';

function directivas(csp: string): Map<string, string> {
  return new Map(
    csp.split('; ').map((d) => {
      const [nombre = '', ...fuentes] = d.split(' ');
      return [nombre, fuentes.join(' ')];
    }),
  );
}

describe('FR-001, FR-002: politicaSeguridad en producción', () => {
  it('FR-002: la CSP de cabecera tiene exactamente las directivas de la spec', () => {
    const { cspCabecera } = politicaSeguridad({ origenesFotos: [BUCKET] });
    expect(cspCabecera).toBe(
      [
        "default-src 'self'",
        "script-src 'self' 'wasm-unsafe-eval'",
        "style-src 'self'",
        `img-src 'self' data: blob: ${BUCKET}`,
        `connect-src 'self' ${BUCKET}`,
        "media-src 'self' blob:",
        "worker-src 'self' blob:",
        "font-src 'self'",
        "manifest-src 'self'",
        "frame-src 'none'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join('; '),
    );
  });

  it('FR-002: sin orígenes de fotos, img-src y connect-src quedan solo con lo propio', () => {
    const d = directivas(politicaSeguridad().cspCabecera);
    expect(d.get('img-src')).toBe("'self' data: blob:");
    expect(d.get('connect-src')).toBe("'self'");
  });

  it('FR-018: cspMeta es la misma política sin frame-ancestors; cspCabecera lo lleva', () => {
    const { cspCabecera, cspMeta } = politicaSeguridad({ origenesFotos: [BUCKET] });
    expect(cspMeta).not.toContain('frame-ancestors');
    expect(cspCabecera).toContain("frame-ancestors 'none'");
    expect(cspCabecera).toBe(`${cspMeta}; frame-ancestors 'none'`);
  });

  it('FR-003: sin unsafe-inline, unsafe-eval, comodines ni https: sin host', () => {
    const { cspCabecera } = politicaSeguridad({ origenesFotos: [BUCKET] });
    expect(cspCabecera).not.toContain("'unsafe-inline'");
    expect(cspCabecera).not.toContain("'unsafe-eval'");
    expect(cspCabecera).not.toContain('*');
    expect(cspCabecera).not.toMatch(/(^|\s)https?:(\s|;|$)/);
    expect(cspCabecera).not.toMatch(/(^|\s)(ws|wss):/);
  });

  it('FR-005, FR-007, D-199: cabeceras de COOP, permisos y referrer, sin COEP en producción', () => {
    const { cabeceras, cspCabecera } = politicaSeguridad();
    expect(cabeceras).toEqual({
      'Content-Security-Policy': cspCabecera,
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Permissions-Policy':
        'camera=(self), geolocation=(self), accelerometer=(self), gyroscope=(self), ' +
        'magnetometer=(self), microphone=(), payment=(), usb=(), serial=(), bluetooth=(), ' +
        'display-capture=()',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    });
  });

  it('FR-001: repite un origen una sola vez', () => {
    const d = directivas(politicaSeguridad({ origenesFotos: [BUCKET, BUCKET] }).cspCabecera);
    expect(d.get('connect-src')).toBe(`'self' ${BUCKET}`);
  });

  it('FR-006: rechaza un origen inválido aunque llegue directo a la función', () => {
    expect(() => politicaSeguridad({ origenesFotos: ['https://*.example'] })).toThrow(
      ErrorOrigenCsp,
    );
  });
});

describe('FR-001: politicaSeguridad en desarrollo', () => {
  it('agrega unsafe-inline y ws: wss: para React Refresh y el cliente de Vite', () => {
    const d = directivas(politicaSeguridad({ modo: 'desarrollo' }).cspCabecera);
    expect(d.get('script-src')).toBe("'self' 'unsafe-inline' 'wasm-unsafe-eval'");
    expect(d.get('style-src')).toBe("'self' 'unsafe-inline'");
    expect(d.get('connect-src')).toBe("'self' ws: wss:");
    expect(d.get('frame-ancestors')).toBe("'none'");
  });

  it('D-199: desarrollo conserva COEP credentialless (Vite la pone en cada archivo)', () => {
    expect(politicaSeguridad({ modo: 'desarrollo' }).cabeceras).toMatchObject({
      'Cross-Origin-Embedder-Policy': 'credentialless',
    });
  });
});

describe('FR-006: validarOrigen', () => {
  it.each([
    BUCKET,
    'https://fotos.example:8443',
    'http://localhost:8333',
    'http://127.0.0.1:8333',
    'http://[::1]:9000',
    'http://minio:9000',
    'http://seaweedfs:8333',
  ])('acepta %s', (origen) => {
    expect(validarOrigen(origen)).toBe(origen);
  });

  it('acepta espacios alrededor y los quita', () => {
    expect(validarOrigen(`  ${BUCKET} `)).toBe(BUCKET);
  });

  it.each([
    ['http hacia un dominio público', 'http://fotos.example'],
    ['http hacia una IP pública', 'http://203.0.113.7'],
    ['una ruta', `${BUCKET}/fotos`],
    ['una barra final', `${BUCKET}/`],
    ['un comodín', 'https://*.s3.amazonaws.com'],
    ['un comodín solo', '*'],
    ['un esquema sin host', 'https:'],
    ['un esquema raro', 'ftp://fotos.example'],
    ['data:', 'data:'],
    ['una consulta', `${BUCKET}?a=1`],
    ['credenciales', 'https://usuario:clave@fotos.example'],
    ['un punto y coma', "https://fotos.example; script-src 'unsafe-inline'"],
    ['una palabra clave', "'self'"],
    ['texto vacío', ''],
    ['mayúsculas', 'https://Fotos.example'],
    ['un puerto fuera de rango', 'https://fotos.example:70000'],
    ['un puerto con cero a la izquierda', 'https://fotos.example:0443'],
    ['un host vacío', 'https://'],
    ['IPv6 que no es local por http', 'http://[2001:db8::1]'],
  ])('rechaza %s', (_caso, origen) => {
    expect(() => validarOrigen(origen)).toThrow(ErrorOrigenCsp);
  });

  it('el mensaje no repite el valor rechazado', () => {
    expect(() => validarOrigen('http://bucket-secreto.example')).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('bucket-secreto') }),
    );
  });
});

describe('FR-006, FR-017: leerOrigenesCsp', () => {
  it('FR-017: vacía o ausente devuelve una lista vacía', () => {
    expect(leerOrigenesCsp(undefined)).toEqual([]);
    expect(leerOrigenesCsp('')).toEqual([]);
    expect(leerOrigenesCsp(' , ')).toEqual([]);
  });

  it('separa por comas y valida cada origen', () => {
    expect(leerOrigenesCsp(`${BUCKET}, http://localhost:8333`)).toEqual([
      BUCKET,
      'http://localhost:8333',
    ]);
  });

  it('FR-006: falla si alguno no es válido', () => {
    expect(() => leerOrigenesCsp(`${BUCKET},http://fotos.example`)).toThrow(/n\.º 2/);
  });
});

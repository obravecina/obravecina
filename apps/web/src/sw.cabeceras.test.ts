import { readFileSync } from 'node:fs';
import { politicaSeguridad } from '@obravecina/domain/seguridad';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { esRutaMarco, esSiluetaCacheable, navegacionConCabeceras } from './sw-navegacion.js';

/** 014 US2: el service worker agrega la política a las navegaciones y no toca el marco. */
const politica = politicaSeguridad({
  origenesFotos: ['https://fotos-demo.s3.us-east-2.amazonaws.com'],
});
const HTML = '<!doctype html><html><head></head><body></body></html>';

function opciones(ruta: string) {
  const url = new URL(ruta, 'https://obravecina.example');
  return { url, request: new Request(url, { mode: 'same-origin' }) } as unknown as Parameters<
    ReturnType<typeof navegacionConCabeceras>
  >[0];
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('FR-005: navegaciones servidas por el service worker', () => {
  const desdeCache = vi.fn(
    async () =>
      new Response(HTML, {
        status: 200,
        statusText: 'OK',
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-De-La-Cache': '1' },
      }),
  );

  it.each(['/mapa', '/', '/panel/entrar', '/p/K7MPQ2RX/llegada'])(
    'FR-005: %s sale con CSP (frame-ancestors), COOP, sin COEP (D-199), Permissions-Policy, Referrer-Policy y nosniff',
    async (ruta) => {
      const r = await navegacionConCabeceras(desdeCache, politica.cabeceras)(opciones(ruta));
      expect(r.status).toBe(200);
      expect(r.headers.get('content-security-policy')).toBe(politica.cspCabecera);
      expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
      expect(r.headers.get('cross-origin-opener-policy')).toBe('same-origin');
      expect(r.headers.get('cross-origin-embedder-policy')).toBeNull();
      expect(r.headers.get('permissions-policy')).toContain('camera=(self)');
      expect(r.headers.get('permissions-policy')).toContain('microphone=()');
      expect(r.headers.get('referrer-policy')).toBe('no-referrer');
      expect(r.headers.get('x-content-type-options')).toBe('nosniff');
      // Conserva lo que ya traía la copia en caché y el cuerpo.
      expect(r.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(r.headers.get('x-de-la-cache')).toBe('1');
      expect(await r.text()).toBe(HTML);
    },
  );

  it('FR-005: una respuesta que no es 200 (o es opaca) pasa sin cambios', async () => {
    const error = new Response('x', { status: 503 });
    const r = await navegacionConCabeceras(
      async () => error,
      politica.cabeceras,
    )(opciones('/mapa'));
    expect(r).toBe(error);
  });
});

describe('FR-009: el service worker no toca /insertar/*', () => {
  it('FR-009: /insertar/obras/{cui} va a la red sin pasar por la copia en caché ni cambiar cabeceras', async () => {
    const delMarco = new Response('<html>marco</html>', {
      headers: {
        'Content-Security-Policy': "default-src 'none'; frame-ancestors *",
        'Cross-Origin-Resource-Policy': 'cross-origin',
      },
    });
    const red = vi.fn(async () => delMarco);
    vi.stubGlobal('fetch', red);
    const desdeCache = vi.fn(async () => new Response(HTML));

    const r = await navegacionConCabeceras(
      desdeCache,
      politica.cabeceras,
    )(opciones('/insertar/obras/DEMO-0001'));
    expect(desdeCache).not.toHaveBeenCalled();
    expect(red).toHaveBeenCalledOnce();
    expect(r).toBe(delMarco);
    expect(r.headers.get('content-security-policy')).toContain('frame-ancestors *');
    expect(r.headers.get('cross-origin-opener-policy')).toBeNull();
    expect(r.headers.get('cross-origin-embedder-policy')).toBeNull();
  });

  it('FR-009: esRutaMarco reconoce solo /insertar/…', () => {
    expect(esRutaMarco('/insertar/obras/DEMO-0001')).toBe(true);
    expect(esRutaMarco('/insertar/')).toBe(true);
    expect(esRutaMarco('/insertar')).toBe(false);
    expect(esRutaMarco('/mapa')).toBe(false);
    expect(esRutaMarco('/obras/insertar/x')).toBe(false);
  });

  it('FR-009: sw.ts sigue dejando /insertar/ fuera del NavigationRoute (doble barrera, D-198)', () => {
    const fuente = readFileSync(new URL('./sw.ts', import.meta.url), 'utf8');
    expect(fuente).toMatch(/denylist:\s*\[[^\]]*\/\^\\\/insertar\\\/\//);
    expect(fuente).toContain('navegacionConCabeceras(');
    expect(fuente).toContain('__OBRAVECINA_CABECERAS_HTML__');
  });
});

describe('D-199: el service worker no intercepta pedidos de otros orígenes', () => {
  const PROPIO = 'https://obravecina.example';
  const BUCKET = 'https://fotos-demo.s3.us-east-2.amazonaws.com';
  const url = (texto: string) => new URL(texto);

  it('D-199: cachea la silueta firmada del bucket configurado (sin conexión, 001 D-24)', () => {
    expect(
      esSiluetaCacheable(
        url(
          `${BUCKET}/reducidas/00000000-0000-4000-8000-000000000001-silueta.webp?X-Amz-Signature=x`,
        ),
        PROPIO,
        [BUCKET],
      ),
    ).toBe(true);
    expect(esSiluetaCacheable(url(`${PROPIO}/siluetas/a-silueta.webp`), PROPIO, [])).toBe(true);
  });

  it.each([
    ['una versión reducida del bucket', `${BUCKET}/reducidas/v-abc-1280.webp?X-Amz-Signature=x`],
    ['una silueta de un origen que no es el del bucket', 'https://otro.example/a-silueta.webp'],
    ['un recurso cualquiera de otro origen', 'https://tercero.example/script.js'],
  ])('D-199: no intercepta %s', (_caso, texto) => {
    expect(esSiluetaCacheable(url(texto), PROPIO, [BUCKET])).toBe(false);
  });

  it('D-199: sin orígenes de fotos configurados, ninguna silueta de otro origen', () => {
    expect(esSiluetaCacheable(url(`${BUCKET}/reducidas/x-silueta.webp`), PROPIO, [])).toBe(false);
  });

  it('D-199: las demás rutas de sw.ts exigen el mismo origen', () => {
    const fuente = readFileSync(new URL('./sw.ts', import.meta.url), 'utf8');
    const rutas = fuente.split('registerRoute(').slice(1);
    // NavigationRoute (navegaciones, siempre del mismo origen), puntos, canales y siluetas.
    expect(rutas).toHaveLength(4);
    for (const ruta of rutas.slice(1, 3)) expect(ruta).toMatch(/sameOrigin &&/);
    expect(rutas[3]).toContain(
      'esSiluetaCacheable(url, self.location.origin, __OBRAVECINA_ORIGENES_FOTOS__)',
    );
  });
});

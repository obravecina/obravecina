import type { IndexHtmlTransformContext, ResolvedConfig } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import configuracion from './vite.config.js';
import {
  esPedidoHtml,
  etiquetaMetaCsp,
  pluginCabecerasPreview,
  pluginCspMeta,
  politicasDelBuild,
} from './vite.csp.js';

const HTML =
  '<!doctype html>\n<html lang="es-PE">\n  <head>\n    <meta charset="UTF-8" />\n' +
  '    <title>ObraVecina</title>\n    <script type="module" crossorigin src="/assets/index-a1.js"></script>\n' +
  '  </head>\n  <body><div id="root"></div></body>\n</html>';

type Manejador = (html: string, ctx: IndexHtmlTransformContext) => string;

function transformar(entorno: Record<string, string>, html = HTML, ruta = '/index.html') {
  const plugin = pluginCspMeta(politicasDelBuild(entorno));
  const hook = plugin.transformIndexHtml as { handler: Manejador };
  return hook.handler(html, { path: ruta, filename: `/raiz${ruta}` } as IndexHtmlTransformContext);
}

function contenidoMeta(html: string): string {
  return /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? '';
}

describe('FR-004, FR-018: plugin obravecina:csp-meta', () => {
  it('FR-004: inserta la meta CSP después de <meta charset> y antes de los scripts', () => {
    const html = transformar({});
    const meta = html.indexOf('http-equiv="Content-Security-Policy"');
    expect(meta).toBeGreaterThan(html.indexOf('<meta charset'));
    expect(meta).toBeLessThan(html.indexOf('<script'));
    expect(contenidoMeta(html)).toContain("default-src 'self'");
  });

  it('FR-018: la meta nunca lleva frame-ancestors', () => {
    const conBucket = transformar({
      OBRAVECINA_CSP_ORIGENES: 'https://fotos-demo.s3.us-east-2.amazonaws.com',
    });
    expect(contenidoMeta(conBucket)).not.toContain('frame-ancestors');
    expect(contenidoMeta(transformar({}))).not.toContain('frame-ancestors');
  });

  it('FR-003, FR-004: la meta de producción no trae unsafe-inline, unsafe-eval ni ws:', () => {
    const csp = contenidoMeta(transformar({}));
    expect(csp).not.toMatch(/'unsafe-inline'|'unsafe-eval'|ws:|\*/);
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
  });

  it('FR-004: sin <meta charset>, la pone como primer hijo de <head>', () => {
    const html = transformar({}, '<html><head><title>x</title></head></html>');
    expect(html).toMatch(/^<html><head>\n {4}<meta http-equiv="Content-Security-Policy"/);
  });

  it('FR-004: no toca un HTML que no es index.html', () => {
    expect(transformar({}, HTML, '/insertar.html')).toBe(HTML);
  });

  it('FR-012: solo se aplica en vite build, no en pnpm dev', () => {
    expect(pluginCspMeta(politicasDelBuild({})).apply).toBe('build');
  });
});

describe('FR-006, FR-017: OBRAVECINA_CSP_ORIGENES en el build', () => {
  it('FR-017: vacía, el build sigue con la política solo con self y un aviso', () => {
    const politicas = politicasDelBuild({});
    expect(politicas.avisos).toHaveLength(1);
    expect(politicas.avisos[0]).toContain('OBRAVECINA_CSP_ORIGENES');
    const csp = politicas.produccion.cspMeta;
    expect(csp).toContain("img-src 'self' data: blob:;");
    expect(csp).toContain("connect-src 'self';");

    const warn = vi.fn();
    const plugin = pluginCspMeta(politicas);
    (plugin.configResolved as (c: ResolvedConfig) => void)({
      logger: { warn },
    } as unknown as ResolvedConfig);
    expect(warn).toHaveBeenCalledOnce();
  });

  it.each(['http://localhost:8333', 'http://minio:9000'])(
    'FR-017: con un almacenamiento local compatible con S3 (%s) también termina bien',
    (origen) => {
      const politicas = politicasDelBuild({ OBRAVECINA_CSP_ORIGENES: origen });
      expect(politicas.avisos).toEqual([]);
      expect(politicas.produccion.cspMeta).toContain(`connect-src 'self' ${origen};`);
      expect(contenidoMeta(transformar({ OBRAVECINA_CSP_ORIGENES: origen }))).toContain(
        `img-src 'self' data: blob: ${origen};`,
      );
    },
  );

  it.each(['http://fotos.example', 'https://*.amazonaws.com', 'https://fotos.example/ruta'])(
    'FR-006: un origen inválido (%s) hace fallar el build',
    (origen) => {
      expect(() => politicasDelBuild({ OBRAVECINA_CSP_ORIGENES: origen })).toThrow(
        /OBRAVECINA_CSP_ORIGENES/,
      );
    },
  );

  it('FR-006: la variable con prefijo VITE_ no se usa', () => {
    const politicas = politicasDelBuild({ VITE_OBRAVECINA_CSP_ORIGENES: 'https://fotos.example' });
    expect(politicas.produccion.cspMeta).not.toContain('fotos.example');
  });

  it('escapa el contenido del atributo', () => {
    const meta = etiquetaMetaCsp(politicasDelBuild({}).produccion);
    expect(meta).not.toContain('"self"');
    expect(meta.match(/"/g)).toHaveLength(4);
  });
});

describe('FR-012, D-199: cabeceras de pnpm dev y de vite preview', () => {
  const config = configuracion as {
    server?: { headers?: Record<string, string> };
    preview?: { headers?: Record<string, string> };
    define?: Record<string, string>;
  };
  const produccion = politicasDelBuild(process.env).produccion.cabeceras;

  type Middleware = (
    req: { url?: string },
    res: { setHeader: (n: string, v: string) => void },
    siguiente: () => void,
  ) => void;

  function pedir(url: string): Record<string, string> {
    let middleware: Middleware | undefined;
    const plugin = pluginCabecerasPreview(politicasDelBuild({}));
    (plugin.configurePreviewServer as (s: unknown) => void)({
      middlewares: { use: (m: Middleware) => (middleware = m) },
    });
    const puestas: Record<string, string> = {};
    let siguio = false;
    middleware?.({ url }, { setHeader: (n, v) => (puestas[n] = v) }, () => (siguio = true));
    expect(siguio).toBe(true);
    return puestas;
  }

  it('FR-012: vite preview pone la política de producción en el HTML (con frame-ancestors)', () => {
    for (const ruta of ['/', '/mapa?lang=es', '/panel/entrar', '/index.html']) {
      const cabeceras = pedir(ruta);
      expect(cabeceras['Content-Security-Policy']).toContain("frame-ancestors 'none'");
      expect(cabeceras['Content-Security-Policy']).not.toMatch(/'unsafe-inline'|ws:/);
      expect(cabeceras['Permissions-Policy']).toContain('microphone=()');
    }
  });

  it('D-199: los archivos estáticos (workers incluidos), /api y el marco salen sin la política, como en Amplify', () => {
    for (const ruta of [
      '/assets/maplibre-gl-worker-abc.mjs',
      '/assets/difuminado.worker-abc.js',
      '/mapas/demostracion.pmtiles',
      '/sw.js',
      '/insertar.html',
      '/insertar/obras/DEMO-0001',
      '/api/v1/mapa/puntos',
    ]) {
      expect(pedir(ruta), ruta).toEqual({});
    }
    expect(esPedidoHtml('/mapa')).toBe(true);
    // Vite no pone cabeceras de la app en todos los archivos (ni cae en las de desarrollo).
    expect(config.preview?.headers).toEqual({});
  });

  it('D-199: la política de producción no lleva COEP; COOP sí', () => {
    expect(produccion['Cross-Origin-Embedder-Policy']).toBeUndefined();
    expect(produccion['Cross-Origin-Opener-Policy']).toBe('same-origin');
  });

  it('pnpm dev conserva unsafe-inline, ws: y COEP', () => {
    const csp = config.server?.headers?.['Content-Security-Policy'] ?? '';
    expect(csp).toContain("'unsafe-inline'");
    expect(csp).toContain('ws:');
    expect(config.server?.headers?.['Cross-Origin-Embedder-Policy']).toBe('credentialless');
  });

  it('FR-005, D-199: el service worker recibe las cabeceras y los orígenes de fotos por define', () => {
    expect(JSON.parse(config.define?.['__OBRAVECINA_CABECERAS_HTML__'] ?? '{}')).toEqual(
      produccion,
    );
    expect(JSON.parse(config.define?.['__OBRAVECINA_ORIGENES_FOTOS__'] ?? 'null')).toEqual(
      politicasDelBuild(process.env).origenesFotos,
    );
  });
});

import { describe, expect, it } from 'vitest';
import htmlIncrustado from '../../apps/web/insertar.html';
import { conFallbackSpa, origenDelPedido } from './app.js';
import { CAP_A, CUI, prepararPublica } from './rutas/v1/prueba-panel-publica.js';

/**
 * 007 US5 (FR-012, FR-013, FR-016, principio III): el marco insertable se sirve con su propia CSP,
 * la página completa no se puede insertar y la vista previa en redes sale de la instantánea.
 */
const HTML_SPA =
  '<!doctype html><html lang="es-PE"><head><title>ObraVecina</title></head><body><div id="root"></div></body></html>';
const HTML_INSERTAR =
  '<!doctype html><html><head><title>ObraVecina</title><link rel="stylesheet" href="/insertar.css" /></head>' +
  '<body><div id="marco"></div><script src="/insertar.js" defer></script></body></html>';
const CSP_MARCO =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; " +
  "base-uri 'none'; form-action 'none'; frame-ancestors *";

async function montar(conInstantanea = true) {
  const t = prepararPublica();
  if (conInstantanea) {
    await t.fotoPublicada(CAP_A);
    // El primer pedido a la API crea la instantánea de una obra visible.
    await t.app.request(`/api/v1/publica/obras/${CUI}?lang=es`);
  }
  const servidor = conFallbackSpa(t.app, HTML_SPA, {
    paginaPublica: t.paginaPublica,
    htmlInsertar: HTML_INSERTAR,
    origenPublico: 'https://obravecina.example',
  });
  return { t, servidor };
}

describe('FR-012, principio III: /insertar/obras/{cui}', () => {
  it('sirve insertar.html con la CSP del marco y sin cabeceras de la app', async () => {
    const { servidor } = await montar();
    const r = await servidor.request(`/insertar/obras/${CUI}`);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('text/html');
    expect(r.headers.get('content-security-policy')).toBe(CSP_MARCO);
    expect(r.headers.get('x-frame-options')).toBeNull();
    expect(r.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(r.headers.get('referrer-policy')).toBe('no-referrer');
    expect(r.headers.get('cross-origin-opener-policy')).toBeNull();
    expect(r.headers.get('cross-origin-embedder-policy')).toBeNull();
    expect(r.headers.get('set-cookie')).toBeNull();
    expect(await r.text()).toBe(HTML_INSERTAR);
  });

  it('Cache-Control sale de publica.actualizacion_max_min (5 min = 300 s)', async () => {
    const { servidor } = await montar();
    const r = await servidor.request(`/insertar/obras/${CUI}`);
    expect(r.headers.get('cache-control')).toBe('public, max-age=300');
  });

  it('insertar.html trae un <script src> clásico y un <link> a un archivo propio', async () => {
    const { servidor } = await montar();
    const html = await (await servidor.request(`/insertar/obras/${CUI}`)).text();
    expect(html).toMatch(/<script src="\/insertar\.js" defer><\/script>/);
    expect(html).not.toContain('type="module"');
    expect(html).toMatch(/<link rel="stylesheet" href="\/insertar\.css"/);
    expect(html).not.toMatch(/<style|style=/);
  });

  it('responde también a HEAD', async () => {
    const { servidor } = await montar();
    const r = await servidor.request(`/insertar/obras/${CUI}`, { method: 'HEAD' });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-security-policy')).toBe(CSP_MARCO);
  });

  it('la página completa y el resto de la app siguen sin poder insertarse', async () => {
    const { servidor } = await montar();
    const api = await servidor.request('/api/salud');
    expect(api.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(api.headers.get('x-frame-options')).toBe('DENY');
    for (const ruta of [`/obras/${CUI}`, '/panel/obras']) {
      const r = await servidor.request(ruta);
      expect(r.headers.get('content-security-policy') ?? '').not.toContain('frame-ancestors *');
    }
    // El marco no se sirve en rutas que no son /insertar/obras/{cui}.
    expect(await (await servidor.request('/insertar')).text()).not.toBe(HTML_INSERTAR);
  });

  it('sin htmlInsertar no existe la ruta del marco', async () => {
    const t = prepararPublica();
    const servidor = conFallbackSpa(t.app, HTML_SPA);
    const r = await servidor.request(`/insertar/obras/${CUI}`);
    expect(await r.text()).toBe(HTML_SPA);
  });
});

describe('FR-012: /api/v1/publica/* con CORS para otras webs', () => {
  it('responde Access-Control-Allow-Origin: * sin credenciales ni cookies', async () => {
    const { t } = await montar();
    for (const ruta of [
      `/api/v1/publica/obras/${CUI}?lang=es`,
      `/api/v1/publica/obras/${CUI}/puntos/K7MPQ2RX/cuadros`,
    ]) {
      const r = await t.app.request(ruta, { headers: { Origin: 'https://muni.example' } });
      expect(r.headers.get('access-control-allow-origin')).toBe('*');
      expect(r.headers.get('access-control-allow-credentials')).toBeNull();
      expect(r.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
      expect(r.headers.get('set-cookie')).toBeNull();
    }
  });
});

describe('FR-016: vista previa en redes de /obras/{cui}', () => {
  it('inserta og:title, og:description, og:image absoluta y twitter:card desde la instantánea', async () => {
    const { servidor } = await montar();
    const html = await (await servidor.request(`/obras/${CUI}`)).text();
    expect(html).toMatch(/<meta property="og:title" content="[^"]+" \/>/);
    expect(html).toMatch(/<meta property="og:description" content="[^"]+" \/>/);
    expect(html).toMatch(
      /<meta property="og:image" content="https:\/\/obravecina\.example\/api\/v1\/publica\/imagenes\/[A-Za-z0-9_-]{22}-1280\.webp" \/>/,
    );
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(html.indexOf('og:title')).toBeLessThan(html.indexOf('</head>'));
  });

  it('sin instantánea el HTML es idéntico al de la SPA', async () => {
    const { servidor } = await montar(false);
    expect(await (await servidor.request(`/obras/${CUI}`)).text()).toBe(HTML_SPA);
  });

  it('una obra inexistente sirve el HTML normal, sin error ni metadatos', async () => {
    const { servidor } = await montar();
    const r = await servidor.request('/obras/NO-EXISTE');
    expect(r.status).toBe(200);
    expect(await r.text()).toBe(HTML_SPA);
  });

  it('si el repositorio falla sirve el HTML normal', async () => {
    const { t, servidor } = await montar();
    t.paginaPublica.leer = async () => {
      throw new Error('base caída');
    };
    const r = await servidor.request(`/obras/${CUI}`);
    expect(r.status).toBe(200);
    expect(await r.text()).toBe(HTML_SPA);
  });

  it('sin el repositorio de la página pública no agrega metadatos', async () => {
    const t = prepararPublica();
    const servidor = conFallbackSpa(t.app, HTML_SPA);
    expect(await (await servidor.request(`/obras/${CUI}`)).text()).toBe(HTML_SPA);
  });
});

describe('FR-016: origen público detrás de CloudFront', () => {
  async function ogImage(cabeceras: Record<string, string>, origenPublico?: string) {
    const t = prepararPublica();
    await t.fotoPublicada(CAP_A);
    await t.app.request(`/api/v1/publica/obras/${CUI}?lang=es`);
    const servidor = conFallbackSpa(t.app, HTML_SPA, {
      paginaPublica: t.paginaPublica,
      ...(origenPublico && { origenPublico }),
    });
    const html = await (
      await servidor.request(`http://interno.local/obras/${CUI}`, { headers: cabeceras })
    ).text();
    return /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1];
  }

  it('con X-Forwarded-Proto: https y X-Forwarded-Host, og:image sale con https y el host público', async () => {
    const url = await ogImage({
      'X-Forwarded-Proto': 'https',
      'X-Forwarded-Host': 'preview.obravecina.example',
    });
    expect(url).toMatch(/^https:\/\/preview\.obravecina\.example\/api\/v1\/publica\/imagenes\//);
  });

  it('sin cabeceras usa el origen de la URL del pedido', async () => {
    expect(await ogImage({})).toMatch(/^http:\/\/interno\.local\/api\//);
  });

  it('origenPublico configurado gana sobre las cabeceras', async () => {
    const url = await ogImage({ 'X-Forwarded-Proto': 'http' }, 'https://fijo.example');
    expect(url).toMatch(/^https:\/\/fijo\.example\/api\//);
  });

  it('ignora un host reenviado inválido y un esquema que no es http ni https', () => {
    const pedido = (h: Record<string, string>) =>
      new Request('http://interno.local/x', { headers: h });
    expect(
      origenDelPedido(
        pedido({ 'x-forwarded-host': 'a.example"><script>', 'x-forwarded-proto': 'javascript' }),
      ),
    ).toBe('http://interno.local');
    expect(
      origenDelPedido(
        pedido({ 'x-forwarded-host': 'a.example, b.example', 'x-forwarded-proto': 'https, http' }),
      ),
    ).toBe('https://a.example');
  });
});

describe('FR-012: insertar.html va dentro del bundle del servidor', () => {
  it('el HTML incrustado es el del marco (script clásico y CSS propio)', () => {
    expect(htmlIncrustado).toContain('<script src="/insertar.js" defer></script>');
    expect(htmlIncrustado).toContain('<link rel="stylesheet" href="/insertar.css" />');
    expect(htmlIncrustado).not.toContain('type="module"');
  });
});

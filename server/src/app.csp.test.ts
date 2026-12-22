import { politicaSeguridad } from '@obravecina/domain';
import { describe, expect, it } from 'vitest';
import { conFallbackSpa } from './app.js';
import { CAP_A, CUI, prepararPublica } from './rutas/v1/prueba-panel-publica.js';
import { origenesFotosDelEntorno } from './seguridad-html.js';

/**
 * 014: política de seguridad del HTML. El marco insertable no cambia (FR-009, SC-003): sus
 * cabeceras se comparan byte a byte con las de antes de la 014.
 */
const HTML_SPA =
  '<!doctype html><html lang="es-PE"><head><title>ObraVecina</title></head><body><div id="root"></div></body></html>';
const HTML_INSERTAR =
  '<!doctype html><html><head><title>ObraVecina</title><link rel="stylesheet" href="/insertar.css" /></head>' +
  '<body><div id="marco"></div><script src="/insertar.js" defer></script></body></html>';

/** Instantánea de las cabeceras de `/insertar/obras/{cui}` tomada antes de la 014 (T001). */
const CABECERAS_MARCO = {
  'cache-control': 'public, max-age=300',
  'content-security-policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; " +
    "base-uri 'none'; form-action 'none'; frame-ancestors *",
  'content-type': 'text/html; charset=UTF-8',
  'cross-origin-resource-policy': 'cross-origin',
  'referrer-policy': 'no-referrer',
};

function cabeceras(r: Response): Record<string, string> {
  return Object.fromEntries([...r.headers.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

describe('FR-009, SC-003: /insertar/obras/{cui} conserva cabecerasMarco', () => {
  it('SC-003: GET responde exactamente las cabeceras de antes de la 014', async () => {
    const t = prepararPublica();
    const servidor = conFallbackSpa(t.app, HTML_SPA, { htmlInsertar: HTML_INSERTAR });
    const r = await servidor.request(`/insertar/obras/${CUI}`);
    expect(r.status).toBe(200);
    expect(cabeceras(r)).toEqual(CABECERAS_MARCO);
    expect(await r.text()).toBe(HTML_INSERTAR);
  });

  it('SC-003: con las cabeceras de la app configuradas, el marco sigue igual', async () => {
    const t = prepararPublica();
    const servidor = conFallbackSpa(t.app, HTML_SPA, {
      htmlInsertar: HTML_INSERTAR,
      cabecerasHtml: politicaSeguridad({ origenesFotos: [BUCKET] }).cabeceras,
    });
    for (const method of ['GET', 'HEAD']) {
      const r = await servidor.request(`/insertar/obras/${CUI}`, { method });
      expect(cabeceras(r)).toEqual(CABECERAS_MARCO);
    }
  });
});

const BUCKET = 'https://fotos-demo.s3.us-east-2.amazonaws.com';

describe('FR-008: el HTML de la SPA sale con la política desde Hono', () => {
  const politica = politicaSeguridad({ origenesFotos: [BUCKET] });

  async function montar() {
    const t = prepararPublica();
    await t.fotoPublicada(CAP_A);
    await t.app.request(`/api/v1/publica/obras/${CUI}?lang=es`);
    const servidor = conFallbackSpa(t.app, HTML_SPA, {
      paginaPublica: t.paginaPublica,
      htmlInsertar: HTML_INSERTAR,
      cabecerasHtml: politica.cabeceras,
    });
    return { t, servidor };
  }

  function esperarPolitica(r: Response) {
    for (const [nombre, valor] of Object.entries(politica.cabeceras)) {
      expect(r.headers.get(nombre), nombre).toBe(valor);
    }
    expect(r.headers.get('cache-control')).toBe('no-cache');
  }

  it.each(['/mapa', '/', '/panel/entrar', '/p/K7MPQ2RX/llegada'])(
    'FR-008: %s trae CSP con frame-ancestors, COOP, COEP, Permissions-Policy y Referrer-Policy',
    async (ruta) => {
      const { servidor } = await montar();
      const r = await servidor.request(ruta);
      expect(r.status).toBe(200);
      expect(await r.text()).toBe(HTML_SPA);
      esperarPolitica(r);
      expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    },
  );

  it('FR-008: HEAD /mapa trae las mismas cabeceras', async () => {
    const { servidor } = await montar();
    esperarPolitica(await servidor.request('/mapa', { method: 'HEAD' }));
  });

  it('FR-008: /obras/{cui} con vista previa, sin instantánea y con el repositorio caído', async () => {
    const { t, servidor } = await montar();
    const conVista = await servidor.request(`/obras/${CUI}`);
    expect(await conVista.text()).toContain('og:title');
    esperarPolitica(conVista);
    esperarPolitica(await servidor.request('/obras/NO-EXISTE'));
    t.paginaPublica.leer = async () => {
      throw new Error('base caída');
    };
    esperarPolitica(await servidor.request(`/obras/${CUI}`));
  });

  it('FR-008: img-src y connect-src incluyen el origen del bucket y ningún otro', async () => {
    const { servidor } = await montar();
    const csp = (await servidor.request('/mapa')).headers.get('content-security-policy') ?? '';
    const fuentes = (directiva: string) =>
      csp
        .split('; ')
        .find((d) => d.startsWith(`${directiva} `))
        ?.split(' ')
        .slice(1);
    expect(fuentes('img-src')).toEqual(["'self'", 'data:', 'blob:', BUCKET]);
    expect(fuentes('connect-src')).toEqual(["'self'", BUCKET]);
  });

  it('FR-008: sin cabecerasHtml usa la política sin orígenes externos', async () => {
    const t = prepararPublica();
    const r = await conFallbackSpa(t.app, HTML_SPA).request('/mapa');
    expect(r.headers.get('content-security-policy')).toBe(politicaSeguridad().cspCabecera);
    expect(r.headers.get('cross-origin-opener-policy')).toBe('same-origin');
  });

  it('D-199: el HTML de la SPA no lleva COEP (los workers del CDN no la traen)', async () => {
    const { servidor } = await montar();
    expect(
      (await servidor.request('/mapa')).headers.get('cross-origin-embedder-policy'),
    ).toBeNull();
  });

  it('FR-008: la API y los archivos faltantes no reciben las cabeceras del HTML', async () => {
    const { servidor } = await montar();
    const api = await servidor.request('/api/salud');
    expect(api.headers.get('permissions-policy')).toBeNull();
    const falta = await servidor.request('/assets/no-existe.js');
    expect(falta.status).toBe(404);
    expect(falta.headers.get('permissions-policy')).toBeNull();
  });

  it('FR-015: no cambia el contrato de la API (/api/salud sigue igual)', async () => {
    const { servidor } = await montar();
    expect(await (await servidor.request('/api/salud')).json()).toEqual({ estado: 'ok' });
  });
});

describe('FR-008: origenesFotosDelEntorno', () => {
  it('en Amplify arma el origen virtual del bucket con BUCKET_NAME y BUCKET_REGION', () => {
    expect(
      origenesFotosDelEntorno({ BUCKET_NAME: 'fotos-demo', BUCKET_REGION: 'us-east-2' }),
    ).toEqual({ origenes: [BUCKET], avisos: [] });
  });

  it('en Docker usa el origen de OBRAVECINA_S3_ENDPOINT', () => {
    expect(
      origenesFotosDelEntorno({ OBRAVECINA_S3_ENDPOINT: 'http://localhost:8333/' }).origenes,
    ).toEqual(['http://localhost:8333']);
  });

  it('sin almacenamiento configurado no agrega orígenes', () => {
    expect(origenesFotosDelEntorno({})).toEqual({ origenes: [], avisos: [] });
  });

  it('un valor inválido no tumba el servidor: avisa sin repetir el valor y lo omite', () => {
    const { origenes, avisos } = origenesFotosDelEntorno({
      BUCKET_NAME: 'nombre con espacios',
      BUCKET_REGION: 'us-east-2',
      OBRAVECINA_S3_ENDPOINT: 'http://almacen.example:8333',
    });
    expect(origenes).toEqual([]);
    expect(avisos).toHaveLength(2);
    expect(avisos.join(' ')).not.toMatch(/espacios|almacen\.example/);
  });
});

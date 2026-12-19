import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * 007 US5 (FR-012, FR-013, SC-004, SC-005, principio III): contrato del marco insertable. NO es de
 * UI/UX: comprueba cabeceras, pedidos, cookies y aislamiento desde una página anfitriona en otro
 * origen, con el iframe de `contracts/insertar.md` (`sandbox` sin `allow-same-origin`).
 * La API se simula con las mismas cabeceras CORS que pone el servidor (`app.insertar.test.ts`).
 * La página anfitriona es un servidor HTTP real en `127.0.0.1` (otro origen que `localhost`, pero
 * también local): una página «pública» simulada con `page.route` hace que Chromium bloquee el
 * acceso a `localhost` por las reglas de red local, y el marco nunca llegaría a cargar.
 */
const CUI = 'DEMO-0001';
const IFRAME = (origen: string, lang: 'es' | 'en') =>
  `<iframe src="${origen}/insertar/obras/${CUI}?lang=${lang}" title="Marco" loading="lazy" ` +
  'sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" ' +
  'style="width:100%;max-width:640px;aspect-ratio:3/4;border:0"></iframe>';

const CORS = { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' };
const VISTA = {
  obra: { cui: CUI, nombre: 'Obra de demostración', estado: 'activa', municipalidad: 'Muni Demo' },
  ficha: null,
  resultado: {
    ventana: 'ultimas_4_semanas',
    base: 0,
    pocasOpiniones: true,
    promedio: null,
    distribucion: null,
    temasTop: null,
  },
  puntos: [
    {
      codigo: 'K7MPQ2RX',
      nombre: 'Entrada',
      estado: 'activo',
      resultado: { base: 0, pocasOpiniones: true },
      total: 0,
      ultimo: null,
    },
  ],
  respuestas: [],
  preguntasFrecuentes: [],
  metas: [],
  generadaEn: '2026-12-19T15:00:00Z',
};

interface Anfitrion {
  readonly origen: string;
}

const abiertos: Server[] = [];

/** Sirve una página con el iframe del contrato desde otro origen (`http://127.0.0.1:{puerto}`). */
async function servirAnfitrion(iframe: string): Promise<Anfitrion> {
  const servidor: Server = createServer((_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><html lang="es"><title>Anfitrión</title><body>${iframe}</body></html>`);
  });
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
  abiertos.push(servidor);
  const { port } = servidor.address() as AddressInfo;
  return { origen: `http://127.0.0.1:${port}` };
}

/** Lo que pasó en la página, para que un fallo en CI diga por qué el marco no cargó. */
function diagnosticar(page: Page): string[] {
  const lineas: string[] = [];
  page.on('console', (m) => lineas.push(`console.${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => lineas.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) =>
    lineas.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ''}`),
  );
  page.on('response', (r) => lineas.push(`response: ${r.status()} ${r.url()}`));
  return lineas;
}

test.afterEach(async ({ page }, info) => {
  void page;
  await Promise.all(
    abiertos.splice(0).map(
      (s) =>
        new Promise((ok) => {
          s.close(ok);
          s.closeAllConnections();
        }),
    ),
  );
  if (info.status !== info.expectedStatus) {
    console.log(
      `Diagnóstico de «${info.title}»:\n${(diagnosticosPorPrueba.get(info.testId) ?? []).join('\n')}`,
    );
  }
});
const diagnosticosPorPrueba = new Map<string, string[]>();

async function simularApi(page: Page): Promise<void> {
  await page.route('**/api/v1/publica/obras/**', (r) => r.fulfill({ json: VISTA, headers: CORS }));
}

test('FR-012: el marco carga bajo sandbox sin cookies, sin pedidos a terceros y sin errores de CSP o CORS', async ({
  page,
  context,
  baseURL,
}) => {
  const origenApp = new URL(baseURL ?? 'http://localhost:5173').origin;
  diagnosticosPorPrueba.set(test.info().testId, diagnosticar(page));
  await simularApi(page);
  const anfitrion = await servirAnfitrion(IFRAME(origenApp, 'es'));
  const pedidos: string[] = [];
  const errores: string[] = [];
  page.on('request', (r) => pedidos.push(r.url()));
  page.on('console', (m) => {
    if (m.type() === 'error') errores.push(m.text());
  });
  const respuestaApi = page.waitForResponse((r) => r.url().includes('/api/v1/publica/obras/'));
  await page.goto(`${anfitrion.origen}/`);
  expect((await respuestaApi).status()).toBe(200);

  const marco = page.frameLocator('iframe');
  await expect(marco.getByRole('heading', { level: 1 })).toHaveText(VISTA.obra.nombre);

  // I1: el script clásico y el CSS propio cargaron bajo la CSP, sin errores de consola.
  expect(pedidos.some((u) => u === `${origenApp}/insertar.js`)).toBe(true);
  expect(pedidos.some((u) => u === `${origenApp}/insertar.css`)).toBe(true);
  expect(errores.filter((e) => /CORS|Content Security Policy|Refused|blocked/i.test(e))).toEqual(
    [],
  );

  // SC-004: ningún pedido fuera del origen de la app (el anfitrión es la página de prueba).
  const ajenos = pedidos.filter((u) => {
    const origen = new URL(u).origin;
    return origen !== origenApp && origen !== anfitrion.origen;
  });
  expect(ajenos).toEqual([]);
  // Principio III: ninguna cookie.
  expect(await context.cookies()).toEqual([]);
});

test('FR-012: el anfitrión no lee el marco y el marco no lee al anfitrión', async ({
  page,
  baseURL,
}) => {
  const origenApp = new URL(baseURL ?? 'http://localhost:5173').origin;
  diagnosticosPorPrueba.set(test.info().testId, diagnosticar(page));
  await simularApi(page);
  const anfitrion = await servirAnfitrion(IFRAME(origenApp, 'en'));
  await page.goto(`${anfitrion.origen}/`);
  await expect(page.frameLocator('iframe').getByRole('heading', { level: 1 })).toBeVisible();

  const desdeAnfitrion = await page.evaluate(() => {
    try {
      return document.querySelector('iframe')?.contentDocument?.body?.innerHTML ?? null;
    } catch {
      return 'bloqueado';
    }
  });
  expect(desdeAnfitrion === null || desdeAnfitrion === 'bloqueado').toBe(true);

  const marco = page.frames().find((f) => f !== page.mainFrame());
  const desdeMarco = await marco?.evaluate(() => {
    try {
      return window.parent.document.title;
    } catch {
      return 'bloqueado';
    }
  });
  expect(desdeMarco).toBe('bloqueado');
  // Origen opaco: sin almacenamiento.
  const almacenamiento = await marco?.evaluate(() => {
    try {
      return typeof localStorage === 'undefined' ? 'bloqueado' : (localStorage.length, 'leyo');
    } catch {
      return 'bloqueado';
    }
  });
  expect(almacenamiento).toBe('bloqueado');
});

test('FR-012: /insertar/* lleva las cabeceras del marco y la página completa no se puede insertar', async ({
  request,
}) => {
  const marco = await request.get(`/insertar/obras/${CUI}`);
  expect(marco.status()).toBe(200);
  const csp = marco.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("default-src 'none'");
  expect(csp).toMatch(/script-src 'self'(;|$)/);
  expect(csp).toContain('frame-ancestors *');
  expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
  expect(marco.headers()['x-frame-options']).toBeUndefined();
  expect(marco.headers()['cross-origin-resource-policy']).toBe('cross-origin');
  expect(marco.headers()['referrer-policy']).toBe('no-referrer');
  expect(marco.headers()['cross-origin-opener-policy']).toBeUndefined();
  expect(marco.headers()['cross-origin-embedder-policy']).toBeUndefined();
  expect(marco.headers()['set-cookie']).toBeUndefined();

  const completa = await request.get(`/obras/${CUI}`);
  expect(completa.headers()['content-security-policy'] ?? '').toContain("frame-ancestors 'none'");
});

for (const lang of ['es', 'en'] as const) {
  test(`SC-005: axe no halla violaciones críticas ni serias en el marco (${lang})`, async ({
    page,
  }) => {
    await simularApi(page);
    await page.goto(`/insertar/obras/${CUI}?lang=${lang}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const resultado = await new AxeBuilder({ page }).analyze();
    const graves = resultado.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious',
    );
    expect(graves, JSON.stringify(graves.map((v) => v.id))).toEqual([]);
  });
}

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * 007 US5 (FR-012, FR-013, SC-004, SC-005, principio III): contrato del marco insertable. NO es de
 * UI/UX: comprueba cabeceras, pedidos, cookies y aislamiento desde una página anfitriona en otro
 * origen, con el iframe de `contracts/insertar.md` (`sandbox` sin `allow-same-origin`).
 * La API se simula con las mismas cabeceras CORS que pone el servidor (`app.insertar.test.ts`).
 */
const CUI = 'DEMO-0001';
const ANFITRION = 'https://anfitrion.example';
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

async function simularApi(page: Page): Promise<void> {
  await page.route('**/api/v1/publica/obras/**', (r) => r.fulfill({ json: VISTA, headers: CORS }));
}

test('FR-012: el marco carga bajo sandbox sin cookies, sin pedidos a terceros y sin errores de CSP o CORS', async ({
  page,
  context,
  baseURL,
}) => {
  const origenApp = new URL(baseURL ?? 'http://localhost:5173').origin;
  await simularApi(page);
  const pedidos: string[] = [];
  const errores: string[] = [];
  page.on('request', (r) => pedidos.push(r.url()));
  page.on('console', (m) => {
    if (m.type() === 'error') errores.push(m.text());
  });
  await page.route(`${ANFITRION}/**`, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>Anfitrión</title>${IFRAME(origenApp, 'es')}`,
    }),
  );
  const respuestaApi = page.waitForResponse((r) => r.url().includes('/api/v1/publica/obras/'));
  await page.goto(`${ANFITRION}/`);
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
    return origen !== origenApp && origen !== ANFITRION;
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
  await simularApi(page);
  await page.route(`${ANFITRION}/**`, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>Anfitrión</title>${IFRAME(origenApp, 'en')}`,
    }),
  );
  await page.goto(`${ANFITRION}/`);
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

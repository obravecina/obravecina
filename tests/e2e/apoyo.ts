import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';

/**
 * API falsa para las pruebas e2e de la captura (contracts/captura.openapi.yaml). Solo datos de
 * demostración (principio X): el punto está en las coordenadas genéricas de playwright.config.ts.
 */
export const CODIGO = 'K7MPQ2RX';
export const PUNTO = { lat: -12.0464, lng: -77.0428 };
export const RUMBO_REF = 90;
/** Silueta de los bordes de `punto-demo.y4m`, para el disparo solo con silueta (FR-008). */
export const SILUETA_URL = '/siluetas/punto-demo.png';
const SILUETA = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'recursos/silueta-punto-demo.png'),
);

export interface Api {
  /** Cuerpos de `POST /v1/capturas` recibidos. */
  readonly capturas: Record<string, unknown>[];
  /** Con `true`, las capturas fallan como sin red. */
  sinRed: boolean;
}

export async function prepararApi(
  page: Page,
  {
    cui,
    disponible = true,
    parametros = {},
    siluetaUrl = null,
  }: { cui?: string; disponible?: boolean; parametros?: object; siluetaUrl?: string | null } = {},
): Promise<Api> {
  const api: Api = { capturas: [], sinRed: false };
  // FR-011: la captura no depende de WebXR.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'xr', { value: undefined });
  });
  // Playwright, con cámara y ubicación concedidas, hace que Chromium niegue la orientación.
  // Las pruebas que necesitan brújula la conceden aquí; `denegarOrientacion` la niega.
  await page.addInitScript(() => {
    const w = window as unknown as {
      denegarOrientacion?: boolean;
      permisoOrientacion?: { pedidos: number };
    };
    const estado = w.permisoOrientacion ?? { pedidos: 0 };
    w.permisoOrientacion = estado;
    Object.defineProperty(DeviceOrientationEvent, 'requestPermission', {
      configurable: true,
      value: async () => {
        estado.pedidos += 1;
        return w.denegarOrientacion ? 'denied' : 'granted';
      },
    });
  });
  if (siluetaUrl) {
    await page.route(`**${siluetaUrl}`, (r) =>
      r.fulfill({ status: 200, contentType: 'image/png', body: SILUETA }),
    );
  }
  await page.route('**/api/v1/puntos/*', (r) =>
    r.fulfill({
      json: {
        codigo: CODIGO,
        nombrePublico: 'Esquina del parque',
        ...PUNTO,
        radioM: 25,
        rumboRef: RUMBO_REF,
        inclinacionRef: 0,
        estado: 'activo',
        siluetaUrl,
        obra: { cui, nombre: 'Obra de demostración', estado: 'activa' },
        municipalidadId: 'd0000000-0000-4000-8000-000000000001',
        parametros: {
          esperaGpsS: 30,
          disparoManualTrasS: 20,
          toleranciaRumboGrados: 15,
          toleranciaInclinacionGrados: 10,
          envioPendienteMaxHoras: 24,
          ...parametros,
        },
      },
    }),
  );
  await page.route('**/api/v1/detectores', (r) =>
    r.fulfill({
      json: [
        { nombre: 'caras', version: '2023mar', bajoMeta: false },
        { nombre: 'placas', version: '2023mar', bajoMeta: true },
      ],
    }),
  );
  await page.route('**/api/v1/capturas/disponibilidad', (r) =>
    r.fulfill({
      json: disponible
        ? { disponible, yaOpino: false }
        : { disponible, motivo: 'ya_capturado_hoy', yaOpino: false },
    }),
  );
  await page.route('**/api/v1/municipalidades/*/temas', (r) =>
    r.fulfill({
      json: [
        { id: 'd0000000-0000-4000-8000-000000000041', textoEs: 'Polvo', textoEn: 'Dust' },
        { id: 'd0000000-0000-4000-8000-000000000042', textoEs: 'Ruido', textoEn: 'Noise' },
      ],
    }),
  );
  await page.route('**/api/v1/opiniones', (r) =>
    r.fulfill({ status: 201, json: { comentarioTuvoOcultamiento: false } }),
  );
  await page.route('**/api/v1/capturas', (r) => {
    if (api.sinRed) return r.abort('internetdisconnected');
    api.capturas.push(r.request().postDataJSON() as Record<string, unknown>);
    return r.fulfill({
      status: 201,
      json: {
        capturaId: '00000000-0000-4000-8000-000000000001',
        ubicacionImprecisa: false,
        expiraEn: new Date(Date.now() + 300_000).toISOString(),
        subida: { url: 'http://localhost:5173/subida-falsa', campos: { key: 'demo' } },
      },
    });
  });
  await page.route('**/subida-falsa', (r) => r.fulfill({ status: 204 }));
  await page.route('**/api/v1/capturas/*/confirmar', (r) =>
    r.fulfill({ status: 202, json: { estado: 'en_cuarentena' } }),
  );
  return api;
}

/**
 * iOS pide `DeviceOrientationEvent.requestPermission`. Denegarlo deja la guía sin brújula (FR-008).
 * Hay que llamarlo antes de abrir la página.
 */
export async function denegarOrientacion(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (window as unknown as { denegarOrientacion: boolean }).denegarOrientacion = true;
  });
}

/** Cuántas veces se pidió el permiso de orientación en esta página. */
export async function pedidosOrientacion(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (window as unknown as { permisoOrientacion?: { pedidos: number } }).permisoOrientacion
        ?.pedidos ?? 0,
  );
}

/** Emula la brújula y la inclinación del teléfono (0 es vertical). */
export async function orientar(page: Page, rumbo: number, inclinacion = 0): Promise<void> {
  await page.evaluate(
    ([r, i]) => {
      const w = window as unknown as { orientacionFalsa?: number };
      clearInterval(w.orientacionFalsa);
      w.orientacionFalsa = window.setInterval(() => {
        const datos = { alpha: (360 - r) % 360, beta: i + 90, gamma: 0, absolute: true };
        window.dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute', datos));
        window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', datos));
      }, 100);
    },
    [rumbo, inclinacion],
  );
}

/** Espera la foto protegida y la envía. Las pruebas de la 001 esperaban el envío inmediato. */
export async function enviarFotoProtegida(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: 'Enviar' })).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Enviar' }).click();
}

/** De la pantalla de captura hasta la cámara activa: acepta el aviso y las explicaciones. */
export async function abrirCamara(page: Page): Promise<void> {
  await page.goto(`/p/${CODIGO}/captura?lang=es`);
  await page
    .getByRole('button', { name: 'Acepto' })
    .click({ timeout: 3_000 })
    .catch(() => undefined);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 2);
}

/** Espera a que el Worker tenga los modelos, antes de cortar la red. */
export async function esperarModelos(page: Page): Promise<void> {
  await expect(page.getByTestId('modelos-difuminado')).toHaveAttribute('data-estado', 'listos', {
    timeout: 30_000,
  });
}

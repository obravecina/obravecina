import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test';

/**
 * Pruebas e2e de la PWA (001/research.md D-14): Chromium móvil, cámara falsa, geolocalización
 * emulada y axe (`@axe-core/playwright`) en cada prueba de accesibilidad.
 *
 * El proyecto `produccion` (014, FR-010 a FR-012) corre `tests/e2e/csp-*.spec.ts` contra el build de
 * producción servido con `vite preview` (meta CSP, cabeceras de producción y service worker), con
 * `/api` al servidor de `pnpm dev`. El origen de fotos es uno local compatible con S3: las pruebas
 * comprueban que la política lo deja pasar y bloquea cualquier otro.
 */
// 4173 lo usa la vista previa propia de rendimiento-punto.spec.ts.
const PUERTO_PRODUCCION = 4174;
// El mismo que `ORIGEN_FOTOS` de tests/e2e/csp-apoyo.ts.
const ORIGEN_FOTOS_E2E = 'http://localhost:8333';
const urlExterna = process.env.OBRAVECINA_E2E_URL;

const movil: PlaywrightTestConfig['use'] = {
  ...devices['Pixel 7'],
  permissions: ['camera', 'geolocation'],
  // Coordenadas genéricas de Lima, no las de una obra real; los puntos de las pruebas se
  // crean alrededor de ellas (principio X).
  geolocation: { latitude: -12.0464, longitude: -77.0428, accuracy: 10 },
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--use-file-for-fake-video-capture=tests/e2e/recursos/punto-demo.y4m',
    ],
  },
};

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: urlExterna ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium-movil',
      testIgnore: /csp-.*\.spec\.ts/,
      use: movil,
    },
    {
      name: 'produccion',
      testMatch: /csp-.*\.spec\.ts/,
      use: { ...movil, baseURL: urlExterna ?? `http://localhost:${PUERTO_PRODUCCION}` },
    },
  ],
  webServer: urlExterna
    ? undefined
    : [
        {
          command: 'pnpm dev',
          url: 'http://localhost:5173',
          reuseExistingServer: true,
          // US1 de la 002: las pruebas e2e usan el difuminado real, sin la bandera de desarrollo.
          timeout: 120_000,
        },
        {
          // Build de producción con el mapa real de demostración (PMTiles y glifos del mismo origen).
          // `--bypass-lock`: Vite 8 no deja levantar otra vista previa del mismo proyecto mientras
          // esta corre, y rendimiento-punto.spec.ts levanta la suya.
          command: `pnpm --filter @obravecina/web build && pnpm --filter @obravecina/web preview --port ${PUERTO_PRODUCCION} --strictPort --bypass-lock`,
          url: `http://localhost:${PUERTO_PRODUCCION}`,
          reuseExistingServer: !process.env.CI,
          timeout: 300_000,
          env: {
            OBRAVECINA_CSP_ORIGENES: ORIGEN_FOTOS_E2E,
            VITE_MAPA_PMTILES_URL: '/mapas/demostracion.pmtiles',
            VITE_MAPA_GLYPHS_URL: '/mapas/fuentes/{fontstack}/{range}.pbf',
          },
        },
      ],
});

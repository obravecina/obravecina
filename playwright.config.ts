import { defineConfig, devices } from '@playwright/test';

/**
 * Pruebas e2e de la PWA (001/research.md D-14): Chromium móvil, cámara falsa, geolocalización
 * emulada y axe (`@axe-core/playwright`) en cada prueba de accesibilidad.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: process.env.OBRAVECINA_E2E_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium-movil',
      use: {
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
      },
    },
  ],
  webServer: process.env.OBRAVECINA_E2E_URL
    ? undefined
    : {
        command: 'pnpm dev',
        url: 'http://localhost:5173',
        reuseExistingServer: true,
        // T054: difuminado falso mientras no exista 002; la app solo lo usa en desarrollo.
        env: { VITE_DIFUMINADO_FALSO: '1' },
        timeout: 120_000,
      },
});

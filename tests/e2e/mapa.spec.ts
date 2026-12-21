import { expect, test } from '@playwright/test';
import { CODIGO, PUNTO, prepararApi } from './apoyo.js';

/** T060: desde el mapa se llega al punto y, dentro del radio, se ofrece la cámara (FR-001). */

const ficha = {
  codigo: CODIGO,
  nombrePublico: 'Esquina del parque',
  ...PUNTO,
  radioM: 25,
  rumboRef: 90,
  inclinacionRef: 0,
  estado: 'activo',
  siluetaUrl: null,
  obra: { nombre: 'Obra de demostración', estado: 'activa' },
  parametros: {
    esperaGpsS: 30,
    disparoManualTrasS: 20,
    toleranciaRumboGrados: 15,
    toleranciaInclinacionGrados: 10,
    envioPendienteMaxHoras: 24,
  },
};

test('FR-001: desde el mapa se abre la llegada con la distancia y dentro del radio se ofrece la cámara', async ({
  page,
}) => {
  await prepararApi(page);
  await page.route('**/api/v1/mapa/puntos*', (r) => r.fulfill({ json: [ficha] }));

  await page.goto('/mapa?lang=es');
  await expect(page.getByRole('heading', { name: 'Mapa de obras y puntos' })).toBeVisible();

  // El marcador del lienzo también nombra el punto: la lista se elige por su enlace exacto.
  await expect(page.getByRole('button', { name: 'Ir al punto Esquina del parque' })).toBeVisible();
  const punto = page.getByRole('link', { name: 'Esquina del parque', exact: true });
  await expect(punto).toBeVisible();
  await expect(page.getByText('Obra de demostración')).toBeVisible();
  await punto.click();

  await expect(page).toHaveURL(new RegExp(`/p/${CODIGO}/llegada`));
  await expect(page.getByText(/\d+ m/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abrir la cámara' })).toBeEnabled();
});

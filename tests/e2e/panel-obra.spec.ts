import { expect, test } from '@playwright/test';

/**
 * T023 (US3): vista de la obra en el panel (FR-005, FR-006, FR-019, SC-005).
 * Con menos de 10 opiniones no hay cifra; un punto sin foto en 14 días aparece;
 * los cuatro contadores enlazan su cola; la vista local responde en menos de 3 s.
 */

const MUNI_DEMO = 'd0000000-0000-4000-8000-000000000001';
const OBRA_ID = 'd0000000-0000-4000-8000-000000000011';
const PUNTO_ID = 'd0000000-0000-4000-8000-000000000022';

test('FR-005 FR-006 FR-019 SC-005: vista de obra sin cifra bajo el mínimo, punto sin foto en 14 días y cuatro contadores en menos de 3 s', async ({
  page,
}) => {
  const hace20Dias = new Date(Date.now() - 20 * 86_400_000).toISOString();
  const sesion = {
    funcionarioId: 'func-lectura',
    municipalidadId: MUNI_DEMO,
    rol: 'lectura',
    demostracion: false,
    funcionarioPrueba: false,
    venceEn: new Date(Date.now() + 3_600_000).toISOString(),
  };

  await page.route('**/api/v1/panel/**', async (route) => {
    const ruta = new URL(route.request().url()).pathname;
    if (ruta === '/api/v1/panel/sesion') return route.fulfill({ status: 200, json: sesion });
    if (ruta === '/api/v1/panel/obras') {
      return route.fulfill({
        status: 200,
        json: [{ id: OBRA_ID, nombre: 'Parque de demostración' }],
      });
    }
    if (ruta === `/api/v1/panel/obras/${OBRA_ID}`) {
      return route.fulfill({
        status: 200,
        json: {
          obra: { id: OBRA_ID, nombre: 'Parque de demostración' },
          base: 4,
          pocasOpiniones: true,
          promedio: null,
          distribucion: null,
          temasTop: null,
          tendencia: [{ semana: '2026-12-14', base: 4, pocasOpiniones: true, promedio: null }],
          contadores: { fotos: 3, comentarios: 5, preguntas: 2, propuestas: 1 },
          puntosSinFotos: [{ puntoId: PUNTO_ID, nombre: 'Zona de juegos', ultimaFoto: hace20Dias }],
          grupoAdvertencia: { cantidad: 22, dia: '2026-12-14' },
        },
      });
    }
    if (ruta === `/api/v1/panel/obras/${OBRA_ID}/propuestas`) {
      return route.fulfill({
        status: 200,
        json: { maximo: 12, puntosActivos: [], propuestas: [] },
      });
    }
    return route.fulfill({ status: 404 });
  });

  await page.goto('/panel?lang=es');
  const enlaceObra = page.getByRole('link', { name: 'Parque de demostración' });
  await expect(enlaceObra).toBeVisible();

  const inicio = Date.now();
  await enlaceObra.click();
  await expect(page.getByRole('heading', { name: 'Parque de demostración' })).toBeVisible();
  expect(Date.now() - inicio).toBeLessThan(3_000);

  // Con menos de 10 opiniones no hay cifra de promedio.
  await expect(page.getByText(/pocas opiniones/i).first()).toBeVisible();
  await expect(page.getByText(/\/ 5/)).toHaveCount(0);

  // Punto sin foto en 14 días aparece.
  await expect(page.getByText('Zona de juegos')).toBeVisible();

  // Los cuatro contadores enlazan su cola.
  await expect(page.locator(`a[href="/panel/obras/${OBRA_ID}/fotos"]`)).toContainText('3');
  await expect(page.locator(`a[href="/panel/obras/${OBRA_ID}/comentarios"]`)).toContainText('5');
  await expect(page.locator(`a[href="/panel/obras/${OBRA_ID}/preguntas"]`)).toContainText('2');
  await expect(page.locator(`a[href="/panel/obras/${OBRA_ID}/propuestas"]`)).toContainText('1');

  // Preguntas ya tiene su pantalla de casos (006); propuestas, su cola.
  await page.locator(`a[href="/panel/obras/${OBRA_ID}/preguntas"]`).click();
  await expect(page.getByRole('heading', { name: 'Preguntas de vecinos' })).toBeVisible();

  await page.goto(`/panel/obras/${OBRA_ID}/propuestas?lang=es`);
  await expect(page.getByText('No hay propuestas en revisión.')).toBeVisible();

  // FR-019: en inglés la pantalla también está traducida.
  await page.goto(`/panel/obras/${OBRA_ID}?lang=en`);
  await expect(page.getByText(/too few opinions|few opinions/i).first()).toBeVisible();
  await expect(page.getByText(/points without photos/i)).toBeVisible();
});

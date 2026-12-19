import { expect, test, type Page } from '@playwright/test';

/**
 * T038 (US3): cola de propuestas de punto en el panel (005 FR-006, FR-007, FR-009, FR-016).
 * Cola con orden y marcas, aprobar con nombre, ajustar, fusionar, rechazar con motivo, uso con
 * teclado y en inglés. La API va simulada: aquí se prueba la pantalla, no el servidor.
 */

const MUNI = 'd0000000-0000-4000-8000-000000000001';
const OBRA_ID = 'd0000000-0000-4000-8000-000000000011';
const PUNTO_A = 'd0000000-0000-4000-8000-000000000031';
const P1 = 'd0000000-0000-4000-8000-000000000041';
const P2 = 'd0000000-0000-4000-8000-000000000042';

const cola = {
  maximo: 12,
  puntosActivos: [
    {
      id: PUNTO_A,
      codigo: 'K7MPQ2RX',
      nombrePublico: 'Entrada',
      lat: -12.04,
      lng: -77.04,
      rumbo: 90,
    },
  ],
  propuestas: [
    {
      id: P1,
      lat: -12.0401,
      lng: -77.0401,
      rumbo: 270,
      rumboOrigen: 'brujula',
      motivo: 'Desde aquí se ve todo el avance',
      creadaEn: '2026-12-10T10:00:00.000Z',
      duplicadoDe: { tipo: 'punto', id: PUNTO_A },
      areaNoCumple: 'dentro',
      motivoSugerido: 'lugar_no_seguro',
      atrasada: true,
      porVencer: '2026-12-20',
      fotoVencida: false,
      distanciaBordeM: 42,
    },
    {
      id: P2,
      lat: -12.0402,
      lng: -77.0402,
      rumbo: 180,
      rumboOrigen: 'mapa',
      motivo: 'Otra vista',
      creadaEn: '2026-12-14T10:00:00.000Z',
      atrasada: false,
      fotoVencida: true,
      distanciaBordeM: 80,
    },
  ],
};

async function simular(page: Page, rol: 'moderacion' | 'lectura' = 'moderacion') {
  const decisiones: { ruta: string; cuerpo: unknown }[] = [];
  await page.route('**/api/v1/panel/**', async (route) => {
    const peticion = route.request();
    const ruta = new URL(peticion.url()).pathname;
    if (ruta === '/api/v1/panel/sesion') {
      return route.fulfill({
        status: 200,
        json: {
          funcionarioId: 'func',
          municipalidadId: MUNI,
          rol,
          demostracion: false,
          funcionarioPrueba: false,
          venceEn: new Date(Date.now() + 3_600_000).toISOString(),
        },
      });
    }
    if (ruta === '/api/v1/panel/obras') {
      return route.fulfill({
        status: 200,
        json: [{ id: OBRA_ID, nombre: 'Parque de demostración' }],
      });
    }
    if (ruta === `/api/v1/panel/obras/${OBRA_ID}/propuestas`) {
      return route.fulfill({ status: 200, json: cola });
    }
    if (peticion.method() === 'POST' && ruta.startsWith('/api/v1/panel/propuestas/')) {
      decisiones.push({ ruta, cuerpo: JSON.parse(peticion.postData() ?? 'null') });
      return route.fulfill({ status: 200, json: { estado: 'aprobada' } });
    }
    return route.fulfill({ status: 404 });
  });
  return decisiones;
}

const abrir = (page: Page, lang: 'es' | 'en' = 'es') =>
  page.goto(`/panel/obras/${OBRA_ID}/propuestas?lang=${lang}`);

test('FR-006 FR-007: la cola muestra contador, marcas y alternativa en texto del mapa', async ({
  page,
}) => {
  await simular(page);
  await abrir(page);
  await expect(page.getByText('1 de 12 puntos activos')).toBeVisible();
  await expect(page.getByText('Posible duplicado')).toBeVisible();
  await expect(page.getByText('No cumple el área nueva')).toBeVisible();
  await expect(page.getByText('Atrasada')).toBeVisible();
  await expect(page.getByText('Foto vencida')).toBeVisible();
  await expect(page.getByText(/A 42 m del borde de la obra/)).toBeVisible();
  // Sin ratón: cada fila trae sus cuatro acciones.
  await expect(page.getByRole('button', { name: 'Aprobar', exact: true })).toHaveCount(2);
});

test('FR-006 FR-007: aprobar pide el nombre y ajustar envía la ubicación y el rumbo', async ({
  page,
}) => {
  const decisiones = await simular(page);
  await abrir(page);
  await page.getByRole('button', { name: 'Aprobar', exact: true }).first().click();
  await page.getByLabel(/Nombre público del punto/).fill('Esquina norte');
  await page.getByRole('button', { name: 'Aprobar y crear el punto' }).click();
  await expect(page.getByText('Propuesta aprobada: el punto ya está activo.')).toBeVisible();
  expect(decisiones[0]).toEqual({
    ruta: `/api/v1/panel/propuestas/${P1}/aprobar`,
    cuerpo: { nombrePublico: 'Esquina norte' },
  });

  // La API simulada devuelve siempre la misma cola: se cierra el formulario abierto de la fila.
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.getByRole('button', { name: 'Ajustar', exact: true }).first().click();
  await page.getByLabel(/Nombre público del punto/).fill('Esquina sur');
  await page.getByLabel('Rumbo en grados (0 a 359)').fill('200');
  await page.getByRole('button', { name: 'Ajustar, aprobar y crear el punto' }).click();
  expect(decisiones[1]?.cuerpo).toMatchObject({
    nombrePublico: 'Esquina sur',
    ajuste: { rumbo: 200 },
  });
});

test('FR-008 FR-009: fusionar con un punto y rechazar con motivo sugerido por el área', async ({
  page,
}) => {
  const decisiones = await simular(page);
  await abrir(page);
  await page.getByRole('button', { name: 'Fusionar', exact: true }).first().click();
  await page.locator('form').getByRole('button', { name: 'Fusionar', exact: true }).click();
  await expect(page.getByText('Propuesta fusionada con el punto elegido.')).toBeVisible();
  expect(decisiones[0]).toEqual({
    ruta: `/api/v1/panel/propuestas/${P1}/fusionar`,
    cuerpo: { puntoId: PUNTO_A },
  });

  // La API simulada devuelve siempre la misma cola: se cierra el formulario abierto de la fila.
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();

  await page.getByRole('button', { name: 'Rechazar', exact: true }).first().click();
  // «No cumple el área nueva» sugiere «Lugar no seguro» (FR-024).
  await expect(page.getByLabel('Motivo de rechazo')).toHaveValue('lugar_no_seguro');
  await page.getByLabel(/Nota interna opcional/).fill('Es una casa');
  await expect(page.getByText('Al rechazar se borra la foto de la propuesta.')).toBeVisible();
  await page.getByRole('button', { name: 'Rechazar y borrar la foto' }).click();
  expect(decisiones[1]).toEqual({
    ruta: `/api/v1/panel/propuestas/${P1}/rechazar`,
    cuerpo: { motivo: 'lugar_no_seguro', nota: 'Es una casa' },
  });
});

test('FR-016: se decide solo con el teclado, y lectura solo ve la cola', async ({ page }) => {
  const decisiones = await simular(page);
  await abrir(page);
  const rechazar = page.getByRole('button', { name: 'Rechazar', exact: true }).first();
  await rechazar.focus();
  await page.keyboard.press('Enter');
  await page.getByLabel('Motivo de rechazo').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Propuesta rechazada y foto borrada.')).toBeVisible();
  expect(decisiones).toHaveLength(1);

  const lectura = await page.context().newPage();
  await simular(lectura, 'lectura');
  await abrir(lectura);
  await expect(lectura.getByText('Tu rol puede ver la cola, pero no decidir.')).toBeVisible();
  await expect(lectura.getByRole('button', { name: 'Aprobar', exact: true })).toHaveCount(0);
});

test('FR-016: la cola está traducida al inglés', async ({ page }) => {
  await simular(page);
  await abrir(page, 'en');
  await expect(page.getByText('1 of 12 active points')).toBeVisible();
  await expect(page.getByText('Possible duplicate')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Reject', exact: true }).first()).toBeVisible();
});

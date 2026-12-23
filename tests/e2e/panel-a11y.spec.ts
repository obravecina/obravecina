import { prepararApi } from './apoyo.js';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * T047 (Polish): accesibilidad WCAG 2.2 AA y recorrido con teclado del panel municipal (FR-020).
 * Verifica con `@axe-core/playwright` en español e inglés y navegación por teclado sin ratón.
 */

const MUNI_ID = 'd0000000-0000-4000-8000-000000000001';
const OBRA_ID = 'd0000000-0000-4000-8000-000000000011';
const PUNTO_ID = 'd0000000-0000-4000-8000-000000000021';
const FOTO_ID = '00000000-0000-4000-8000-000000000501';
const RESP_ID = '00000000-0000-4000-8000-000000000601';

// PNG mínimo válido 1x1 para evitar errores de carga de imagen en la cola de fotos.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

async function prepararPanelMock(page: Page, opciones?: { alAprobar?: () => void }) {
  let haySesion = true;
  const respuestas = [
    {
      id: RESP_ID,
      obraId: OBRA_ID,
      estado: 'borrador',
      textoEs: 'Nos dijeron que había polvo; ahora se riega la calle dos veces al día.',
      textoEn: null,
      textoEnEstado: 'ausente',
      editada: false,
      publicadaEn: null,
      retiradaEn: null,
      motivoRetiro: null,
      citaOpinionId: null,
      citaFragmento: null,
      capturaId: null,
      creadaEn: '2026-12-18T12:00:00.000Z',
    },
  ];

  await page.route('**/api/v1/panel/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const ruta = url.pathname;
    const metodo = req.method();

    if (ruta === '/api/v1/panel/sesion') {
      if (!haySesion) return route.fulfill({ status: 401 });
      return route.fulfill({
        status: 200,
        json: {
          funcionarioId: 'func-admin',
          municipalidadId: MUNI_ID,
          rol: 'administracion',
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
    if (ruta === `/api/v1/panel/obras/${OBRA_ID}`) {
      return route.fulfill({
        status: 200,
        json: {
          obra: { id: OBRA_ID, nombre: 'Parque de demostración' },
          base: 12,
          pocasOpiniones: false,
          promedio: 4.2,
          distribucion: [0, 1, 2, 4, 5],
          temasTop: [{ temaId: 't1', textoEs: 'Polvo', textoEn: 'Dust', cantidad: 6 }],
          tendencia: [{ semana: '2026-12-14', base: 12, pocasOpiniones: false, promedio: 4.2 }],
          contadores: { fotos: 1, comentarios: 1, preguntas: 0, propuestas: 0 },
          puntosSinFotos: [],
          grupoAdvertencia: null,
        },
      });
    }
    if (ruta === `/api/v1/panel/obras/${OBRA_ID}/fotos`) {
      return route.fulfill({
        status: 200,
        json: [
          {
            id: FOTO_ID,
            puntoId: PUNTO_ID,
            puntoNombre: 'Entrada principal',
            capturadaEn: '2026-12-17T15:00:00.000Z',
            capturaManual: false,
            ubicacionImprecisa: false,
            corregidaEnServidor: true,
            porVencer: false,
            borrarDespuesDe: '2026-12-31T15:00:00.000Z',
          },
        ],
      });
    }
    if (ruta === `/api/v1/panel/fotos/${FOTO_ID}/imagen`) {
      return route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1X1 });
    }
    if (ruta === `/api/v1/panel/fotos/${FOTO_ID}/aprobar` && metodo === 'POST') {
      opciones?.alAprobar?.();
      return route.fulfill({
        status: 200,
        json: { id: FOTO_ID, estado: 'aprobada', objeto: `aprobadas/${FOTO_ID}.webp` },
      });
    }
    if (ruta === `/api/v1/panel/obras/${OBRA_ID}/respuestas` && metodo === 'GET') {
      return route.fulfill({
        status: 200,
        json: { publicarEnIngles: true, respuestas },
      });
    }
    if (ruta === `/api/v1/panel/obras/${OBRA_ID}/respuestas/opciones` && metodo === 'GET') {
      return route.fulfill({
        status: 200,
        json: { comentarios: [], capturas: [] },
      });
    }
    if (ruta === '/api/v1/panel/auditoria') {
      return route.fulfill({
        status: 200,
        json: [
          {
            id: '00000000-0000-4000-8000-000000000701',
            personaId: 'func-admin',
            personaNombre: 'Persona Admin',
            accion: 'respuesta.publicada',
            elementoTipo: 'respuesta',
            elementoId: RESP_ID,
            motivo: null,
            notaInterna: null,
            creadaEn: '2026-12-18T12:05:00.000Z',
          },
        ],
      });
    }
    if (ruta === '/api/v1/panel/funcionarios') {
      return route.fulfill({
        status: 200,
        json: [
          {
            id: 'func-admin',
            correo: 'admin@example.test',
            nombre: 'Persona Admin',
            estado: 'activo',
            rol: 'administracion',
            cuentaDemo: false,
            funcionarioPrueba: false,
            creadoEn: '2026-12-17T10:00:00.000Z',
            asignadoEn: '2026-12-17T10:00:00.000Z',
          },
        ],
      });
    }
    return route.fulfill({ status: 404 });
  });

  return {
    desactivarSesion: () => {
      haySesion = false;
    },
  };
}

for (const lang of ['es', 'en'] as const) {
  test(`FR-020: las pantallas del panel no tienen errores críticos de axe en ${lang}`, async ({
    page,
  }) => {
    const mock = await prepararPanelMock(page);
    const rutasAutenticadas = [
      `/panel?lang=${lang}`,
      `/panel/obras/${OBRA_ID}?lang=${lang}`,
      `/panel/obras/${OBRA_ID}/fotos?lang=${lang}`,
      `/panel/obras/${OBRA_ID}/respuestas?lang=${lang}`,
      `/panel/auditoria?lang=${lang}`,
      `/panel/funcionarios?lang=${lang}`,
    ];

    for (const ruta of rutasAutenticadas) {
      await page.goto(ruta);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const resultado = await new AxeBuilder({ page }).analyze();
      const criticos = resultado.violations.filter((v) => v.impact === 'critical');
      expect(criticos, `${ruta}: ${JSON.stringify(criticos, null, 2)}`).toEqual([]);
    }

    mock.desactivarSesion();
    await page.goto(`/panel/entrar?lang=${lang}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const resEntrar = await new AxeBuilder({ page }).analyze();
    const criticosEntrar = resEntrar.violations.filter((v) => v.impact === 'critical');
    expect(criticosEntrar, JSON.stringify(criticosEntrar, null, 2)).toEqual([]);
  });
}

test('FR-020: el panel y las acciones de moderación se recorren con teclado sin ratón', async ({
  page,
}) => {
  let aprobada = false;
  await prepararPanelMock(page, {
    alAprobar: () => {
      aprobada = true;
    },
  });

  await page.goto(`/panel/obras/${OBRA_ID}/fotos?lang=es`);
  const tarjeta = page.locator('li.panel-foto-tarjeta').first();
  await expect(tarjeta).toBeVisible();

  // Foco con teclado sobre la tarjeta y aprobación directa con la tecla `a`.
  await tarjeta.focus();
  await expect(tarjeta).toBeFocused();
  await page.keyboard.press('a');
  await expect.poll(() => aprobada).toBe(true);
  await expect(page.getByRole('status')).toContainText(/aprobada/i);

  // Recorrido por teclado hasta el formulario de respuestas.
  await page.goto(`/panel/obras/${OBRA_ID}/respuestas?lang=es`);
  const area = page.getByLabel(/Texto en español/i);
  await expect(area).toBeVisible();
  await area.focus();
  await expect(area).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel(/Citar comentario/i)).toBeFocused();
});

test('FR-014 FR-016 FR-020 SC-004 SC-005 axe en mapa y preguntas de vecinos', async ({ page }) => {
  await prepararApi(page);
  await prepararPanelMock(page);
  await page.route('**/api/v1/mapa/puntos*', (r) =>
    r.fulfill({
      json: [
        {
          codigo: 'A',
          lat: -12.0464,
          lng: -77.0428,
          nombrePublico: 'Entrada',
          obra: { nombre: 'Obra demo', cui: '1234567' },
        },
      ],
    }),
  );
  await page.route('**/casos/totales', (r) =>
    r.fulfill({
      json: {
        porEstado: { abierto: 1 },
        derivadosPorBarrera: { boton: 1, lista: 0, indeterminado: 0 },
        vencidos: 1,
      },
    }),
  );
  await page.route('**/casos', (r) =>
    r.fulfill({
      json: [
        {
          id: 'demo',
          via: 'emergencia',
          idioma: 'en',
          pregunta: 'Where?',
          estado: 'abierto',
          creadoEn: '2026-12-21T10:00:00Z',
          venceEn: '2026-12-22T10:00:00Z',
          vencido: true,
          borrador: 'sin',
        },
      ],
    }),
  );
  for (const [ruta, selector] of [
    ['/mapa', '.mapa-selector'],
    [`/panel/obras/${OBRA_ID}/preguntas`, '.casos-lista'],
  ] as const) {
    await page.goto(ruta + '?lang=es');
    await expect(page.locator(selector)).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  }
});

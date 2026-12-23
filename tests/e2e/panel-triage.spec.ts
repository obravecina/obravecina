import { expect, test } from '@playwright/test';

test('FR-014 FR-016 SC-005 SC-003 SC-006 identifica el próximo plazo y concilia vencidas sin abrir casos', async ({
  page,
}) => {
  const id = 'd0000000-0000-4000-8000-000000000011';
  const ahora = Date.now();
  const hace = (dias: number) => new Date(ahora - dias * 86400000).toISOString();
  const cola = [9, 4, 1].map((dias) => ({
    id: String(dias),
    via: 'consulta',
    idioma: 'es',
    estado: dias === 1 ? 'atencion_personal' : 'abierto',
    marca: dias === 1 ? 'sensible' : null,
    requierePersona: dias === 1,
    borrador: dias === 9 ? 'listo' : dias === 4 ? 'ficha_disponible' : 'sin',
    pregunta: 'Consulta demo',
    creadoEn: hace(dias),
    venceEn: hace(dias - 5),
    vencido: dias > 5,
  }));
  await page.route('**/api/v1/panel/**', (route) => {
    const ruta = new URL(route.request().url()).pathname;
    if (ruta.endsWith('/sesion'))
      return route.fulfill({
        json: {
          funcionarioId: 'demo',
          municipalidadId: 'demo',
          rol: 'administracion',
          venceEn: hace(-1),
        },
      });
    if (ruta.endsWith('/obras')) return route.fulfill({ json: [{ id, nombre: 'Obra demo' }] });
    if (ruta.endsWith('/casos/totales'))
      return route.fulfill({
        json: {
          porEstado: { abierto: 2, atencion_personal: 1 },
          derivadosPorBarrera: { boton: 0, lista: 0, indeterminado: 0 },
          vencidos: 1,
        },
      });
    if (ruta.endsWith('/casos')) return route.fulfill({ json: cola });
    return route.fulfill({ status: 404 });
  });
  const respuesta = page.waitForResponse((r) => r.url().endsWith('/casos'));
  await page.goto(`/panel/obras/${id}/preguntas?lang=es`);
  const filas = page.locator('.casos-lista li');
  await expect(filas).toHaveCount(3);
  await expect(filas.nth(0)).toHaveAccessibleName(/Recibida hace 9 días.*Vencida hace 4 días/);
  await expect(filas.nth(1)).toHaveAccessibleName(/Recibida hace 4 días.*Vence en 1 día/);
  await expect(filas.nth(2)).toHaveAccessibleName(/Recibida hace 1 día.*Vence en 4 días/);
  await expect(filas.nth(0)).toContainText('Borrador IA listo');
  await expect(filas.nth(1)).toContainText('Ficha disponible');
  await expect(filas.nth(2)).toContainText('Sin borrador');
  expect(await (await respuesta).text()).not.toContain('La obra termina en marzo de 2027');
  const vencidas = await filas.filter({ hasText: 'Vencida' }).count();
  await expect(
    page.locator('.casos-kpi div').filter({ hasText: 'Vencidos' }).locator('dd'),
  ).toHaveText(String(vencidas));
});

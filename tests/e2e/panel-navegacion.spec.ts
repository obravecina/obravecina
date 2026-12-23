import { test, expect } from '@playwright/test';
test('FR-010 FR-011 FR-012 SC-003 cuatro secciones en una fila y rutas de configuración', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route('**/api/v1/panel/**', (r) =>
    r.fulfill({
      json: r.request().url().endsWith('/sesion')
        ? { rol: 'administracion', venceEn: new Date(Date.now() + 3600000).toISOString() }
        : [],
    }),
  );
  await page.goto('/panel?lang=es');
  const links = page.locator('.panel-marco > nav').first().getByRole('link');
  await expect(links).toHaveCount(4);
  expect(
    await links.evaluateAll(
      (items) => new Set(items.map((i) => i.getBoundingClientRect().top)).size,
    ),
  ).toBe(1);
  const config = links.filter({ hasText: 'Configuración' });
  await config.click();
  const sub = page.locator('.panel-marco > nav').nth(1);
  await expect(sub.getByRole('link')).toHaveText([
    'General',
    'Canales y palabras clave',
    'API',
    'Webhooks',
    'Auditoría',
  ]);
  await sub.getByRole('link', { name: 'API' }).click();
  await expect(page).toHaveURL(/panel\/integracion\/claves/);
  await expect(config).toHaveAttribute('aria-current', 'page');
  await expect(sub.getByRole('link', { name: 'API' })).toHaveAttribute('aria-current', 'page');
});

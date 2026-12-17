import { expect, test } from '@playwright/test';

for (const [lang, correo, clave, frases] of [
  [
    'es',
    'Correo electrónico',
    'Contraseña',
    [
      /dirección IP/i,
      /navegador/i,
      /seguridad de tu cuenta/i,
      /12 horas/i,
      /6 horas/i,
      /personal autorizado/i,
      /no .*analítica/i,
      /auditoría/i,
    ],
  ],
  [
    'en',
    'Email',
    'Password',
    [
      /IP address/i,
      /browser/i,
      /account security/i,
      /12 hours/i,
      /6 hours/i,
      /authorized staff/i,
      /not .*analytics/i,
      /audit log/i,
    ],
  ],
] as const) {
  test('FR-019 FR-033: aviso antes de entrar en ' + lang, async ({ page }) => {
    await page.goto('/panel/entrar?lang=' + lang);
    const aviso = page.getByRole('note');
    await expect(aviso).toBeVisible();
    for (const texto of frases) await expect(aviso).toContainText(texto);
    await expect(page.getByLabel(correo)).toBeVisible();
    await expect(page.getByLabel(clave)).toBeVisible();
    await expect(page.getByRole('main').getByRole('form')).toHaveCount(1);
  });
}

test('FR-001 FR-003: el código erróneo no da acceso y se puede reintentar y cerrar', async ({
  page,
}) => {
  let paso = 0;
  await page.route('**/api/v1/panel/sesion', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 401 });
    if (route.request().method() === 'DELETE') return route.fulfill({ status: 204 });
    paso++;
    if (paso === 1) return route.fulfill({ status: 202, json: { paso: 'codigo' } });
    if (paso === 2)
      return route.fulfill({ status: 401, json: { codigo: 'credenciales_invalidas' } });
    await route.fulfill({
      json: { venceEn: new Date(Date.now() + 3600000).toISOString(), rol: 'lectura' },
    });
  });
  await page.goto('/panel/entrar?lang=es');
  await page.getByLabel('Correo electrónico').fill('prueba@example.test');
  await page.getByLabel('Contraseña').fill(crypto.randomUUID());
  await page.getByRole('button', { name: 'Continuar' }).click();
  const codigo = page.getByLabel('Código de 6 dígitos');
  await codigo.fill('000000');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toHaveCount(0);
  await codigo.fill('000001');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByLabel('Contraseña')).toBeVisible();
});

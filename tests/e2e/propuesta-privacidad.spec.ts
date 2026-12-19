import { expect, test } from '@playwright/test';
import { CODIGO, prepararApi } from './apoyo.js';

/**
 * T055: privacidad de las propuestas (005 FR-014, FR-018). La página del punto muestra el nombre
 * que puso el funcionario y nunca el motivo de la vecina; lo que viaja en la consulta de estado no
 * lleva datos del teléfono. La API va simulada.
 */

test('FR-018: la página del punto muestra el nombre público y nunca el motivo de la propuesta', async ({
  page,
}) => {
  await prepararApi(page);
  await page.goto(`/p/${CODIGO}?lang=es`);
  await expect(page.getByText('Esquina del parque').first()).toBeVisible();
  const texto = (await page.locator('body').innerText()).toLowerCase();
  expect(texto).not.toContain('motivo de la vecina');
});

test('FR-014: la consulta de estado solo manda códigos y no trae datos del teléfono', async ({
  page,
}) => {
  const pedidos: { cuerpo: string; cabeceras: Record<string, string> }[] = [];
  await page.route('**/api/v1/propuestas/estado', (route) => {
    pedidos.push({
      cuerpo: route.request().postData() ?? '',
      cabeceras: route.request().headers(),
    });
    return route.fulfill({ json: [{ estado: 'en_revision' }] });
  });
  await page.goto('/propuestas?lang=es');
  await page.getByRole('textbox').fill('ABCD-EFGH-JKMN');
  await page.getByRole('button', { name: 'Consultar' }).click();
  await expect(page.getByText('Estado: En revisión')).toBeVisible();
  expect(pedidos).toHaveLength(1);
  const cuerpo = JSON.parse(pedidos[0]?.cuerpo ?? '{}') as Record<string, unknown>;
  expect(Object.keys(cuerpo)).toEqual(['codigos']);
  for (const prohibido of ['token', 'lat', 'lng', 'ubicacion']) {
    expect(pedidos[0]?.cuerpo).not.toContain(prohibido);
  }
  // La respuesta pública tampoco trae foto, motivo ni ubicación.
  const respuesta = await page.evaluate(async () => {
    const r = await fetch('/api/v1/propuestas/estado', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ codigos: ['ABCD-EFGH-JKMN'] }),
    });
    return JSON.stringify(await r.json());
  });
  for (const prohibido of ['motivo"', 'lat', 'lng', 'foto', 'objeto']) {
    expect(respuesta).not.toContain(prohibido);
  }
});

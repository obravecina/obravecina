import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

/**
 * T018 (US2): acceso de demostración y funcionario de prueba (FR-024, FR-025, FR-038, SC-008).
 * Todas las credenciales y el secreto TOTP se generan en tiempo de ejecución; no se escribe
 * ningún secreto en el repositorio.
 */

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const MUNI_DEMO = 'd0000000-0000-4000-8000-000000000001';
const OBRA_DEMO = 'd0000000-0000-4000-8000-000000000011';
const OBRA_AJENA = '00000000-0000-4000-8000-000000000999';

function generarSecretoBase32(): string {
  const bytes = randomBytes(20);
  let salida = '';
  for (const byte of bytes) salida += BASE32[byte & 31];
  return salida;
}

function codigoTotp(secreto: string): string {
  const bits = [...secreto.replace(/=+$/, '')]
    .map((c) => BASE32.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  const clave = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const paso = Buffer.alloc(8);
  paso.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac('sha1', clave).update(paso).digest();
  const offset = mac.readUInt8(19) & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

test('FR-024 FR-025 SC-008: el botón de demostración entra sin contraseña, muestra el aviso de reinicio, no invita y no lee otra municipalidad', async ({
  page,
}) => {
  let sesion: Record<string, unknown> | null = null;

  await page.route('**/api/v1/panel/**', async (route) => {
    const req = route.request();
    const ruta = new URL(req.url()).pathname;

    if (ruta === '/api/v1/panel/sesion/demostracion' && req.method() === 'POST') {
      sesion = {
        funcionarioId: 'demo-usuario',
        municipalidadId: MUNI_DEMO,
        rol: 'moderacion',
        demostracion: true,
        funcionarioPrueba: false,
        venceEn: new Date(Date.now() + 3_600_000).toISOString(),
      };
      return route.fulfill({ status: 200, json: sesion });
    }
    if (ruta === '/api/v1/panel/sesion' && req.method() === 'GET') {
      return sesion ? route.fulfill({ status: 200, json: sesion }) : route.fulfill({ status: 401 });
    }
    if (ruta === '/api/v1/panel/obras' && req.method() === 'GET') {
      if (!sesion) return route.fulfill({ status: 401 });
      return route.fulfill({
        status: 200,
        json: [{ id: OBRA_DEMO, nombre: 'Parque de demostración' }],
      });
    }
    if (ruta === `/api/v1/panel/obras/${OBRA_AJENA}` && req.method() === 'GET') {
      return route.fulfill({ status: 404, json: { codigo: 'no_encontrado' } });
    }
    return route.fulfill({ status: 404, json: { codigo: 'no_encontrado' } });
  });

  await page.goto('/panel/entrar?lang=es');
  await expect(page.getByText(/6 horas/i).first()).toBeVisible();
  await page.getByRole('button', { name: 'Entrar como funcionario de demostración' }).click();

  await expect(
    page.getByText('Modo demostración: los datos se reinician cada 6 horas'),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Parque de demostración' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Funcionarios/i })).toHaveCount(0);

  // FR-025: el botón de demostración no entra a la pantalla de funcionarios (invitar/roles).
  await page.goto('/panel/funcionarios?lang=es');
  await expect(
    page.getByText('Modo demostración: los datos se reinician cada 6 horas'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Invitar/i })).toHaveCount(0);
  await expect(page.getByText(/no está disponible|no encontramos|no existe/i)).toBeVisible();

  // SC-008: una obra de otra municipalidad responde como si no existiera.
  await page.goto(`/panel/obras/${OBRA_AJENA}?lang=es`);
  await expect(page.getByText(/no encontramos|no está disponible|no existe/i)).toBeVisible();
});

test('FR-038 FR-025: el funcionario de prueba entra con contraseña y TOTP, con rol de moderación, y no consulta la auditoría', async ({
  page,
}) => {
  const correo = 'prueba-demo@example.test';
  const clave = randomUUID();
  const secreto = generarSecretoBase32();
  let sesion: Record<string, unknown> | null = null;
  let consultoAuditoria = false;

  await page.route('**/api/v1/panel/**', async (route) => {
    const req = route.request();
    const ruta = new URL(req.url()).pathname;

    if (ruta === '/api/v1/panel/sesion' && req.method() === 'GET') {
      return sesion ? route.fulfill({ status: 200, json: sesion }) : route.fulfill({ status: 401 });
    }
    if (ruta === '/api/v1/panel/sesion' && req.method() === 'POST') {
      const cuerpo = req.postDataJSON() as Record<string, string>;
      if (cuerpo['correo'] !== correo || cuerpo['contrasena'] !== clave) {
        return route.fulfill({ status: 401, json: { codigo: 'credenciales_invalidas' } });
      }
      if (!cuerpo['codigo']) {
        return route.fulfill({ status: 202, json: { paso: 'codigo' } });
      }
      if (cuerpo['codigo'] !== codigoTotp(secreto)) {
        return route.fulfill({ status: 401, json: { codigo: 'credenciales_invalidas' } });
      }
      sesion = {
        funcionarioId: 'funcionario-prueba',
        municipalidadId: MUNI_DEMO,
        rol: 'moderacion',
        demostracion: false,
        funcionarioPrueba: true,
        venceEn: new Date(Date.now() + 3_600_000).toISOString(),
      };
      return route.fulfill({ status: 200, json: sesion });
    }
    if (ruta === '/api/v1/panel/obras' && req.method() === 'GET') {
      return route.fulfill({
        status: 200,
        json: [{ id: OBRA_DEMO, nombre: 'Parque de demostración' }],
      });
    }
    if (ruta.startsWith('/api/v1/panel/auditoria')) {
      consultoAuditoria = true;
      return route.fulfill({ status: 403, json: { codigo: 'prohibido' } });
    }
    return route.fulfill({ status: 404, json: { codigo: 'no_encontrado' } });
  });

  await page.goto('/panel/entrar?lang=es');
  await page.getByLabel('Correo electrónico').fill(correo);
  await page.getByLabel('Contraseña').fill(clave);
  await page.getByRole('button', { name: 'Continuar' }).click();

  await page.getByLabel('Código de 6 dígitos').fill(codigoTotp(secreto));
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  await expect(page.getByRole('link', { name: 'Parque de demostración' })).toBeVisible();
  await expect(page.getByText(/Modo demostración/i)).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Auditoría/i })).toHaveCount(0);

  await page.goto('/panel/auditoria?lang=es');
  await expect(page.getByText(/no está disponible|no encontramos|no existe/i)).toBeVisible();
  expect(consultoAuditoria).toBe(false);
});

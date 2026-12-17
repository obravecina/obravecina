import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Inicio de sesión de los funcionarios en `amplify.jsonc` `backend.auth` (001/research.md D-09;
 * 004 FR-001 a FR-003). El backend solo ofrece el doble factor; la obligación la pone el servidor
 * (server/src/middleware/segundo-factor.ts).
 */
const raiz = new URL('../../', import.meta.url);

interface Auth {
  appName?: string;
  session?: { expiresIn: number; updateAge: number };
  emailAndPassword?: { enabled?: boolean; disableSignUp?: boolean; minPasswordLength?: number };
  plugins?: Record<string, { enabled?: boolean }>;
  trustedOrigins?: string[];
}

function configuracion(): { backend: { auth: Auth }; env?: Record<string, { backend?: unknown }> } {
  const texto = readFileSync(new URL('amplify.jsonc', raiz), 'utf8');
  // Quita los comentarios de línea; amplify.jsonc no tiene "//" dentro de sus cadenas.
  const sinComentarios = texto.replace(/^\s*\/\/.*$/gm, '');
  return JSON.parse(sinComentarios);
}

describe('amplify.jsonc backend.auth', () => {
  it('004 FR-002: sin registro abierto; solo entra quien fue invitado', () => {
    const { emailAndPassword } = configuracion().backend.auth;
    expect(emailAndPassword?.enabled).toBe(true);
    expect(emailAndPassword?.disableSignUp).toBe(true);
    expect(emailAndPassword?.minPasswordLength).toBeGreaterThanOrEqual(12);
  });

  it('004 FR-001 y FR-003: ofrece el doble factor con código y las passkeys', () => {
    const { plugins } = configuracion().backend.auth;
    expect(plugins?.['twoFactor']?.enabled).toBe(true);
    expect(plugins?.['passkey']?.enabled).toBe(true);
  });

  it('no ofrece entradas sin contraseña que se salten el segundo factor', () => {
    const { plugins } = configuracion().backend.auth;
    for (const plugin of ['magicLink', 'emailOtp']) {
      expect(plugins?.[plugin]?.enabled ?? false).toBe(false);
    }
  });

  it('ningún entorno reemplaza el bloque de auth (lo reemplazaría entero)', () => {
    for (const entorno of Object.values(configuracion().env ?? {})) {
      expect(entorno.backend).toBeUndefined();
    }
  });
});

it('FR-034 SC-010: Amplify y Docker fijan 12 h sin renovación, nunca siete días', () => {
  const esperado = { expiresIn: 43200, updateAge: 43200 };
  expect(configuracion().backend.auth.session).toEqual(esperado);
  expect(JSON.parse(readFileSync(new URL('platform/docker/sesion.json', raiz), 'utf8'))).toEqual(
    esperado,
  );
});

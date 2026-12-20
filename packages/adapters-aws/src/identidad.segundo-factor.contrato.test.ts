import { createHmac, randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { IdentidadAmplify, opcionesIdentidadAmplifyDesdeEntorno } from './identidad.js';

/**
 * V-2 (009 research.md V-2): con el stack local de Amplify, una sesión que hizo TOTP debe dar
 * `segundoFactor === true` en `IdentidadAmplify.sesion()`, y una cuenta sin factor, `false`.
 * Solo corre a mano con `OBRAVECINA_CONTRATO_AWS=1` y el stack local arriba
 * (`aws amplifygen3 local run`). Crea y borra cuentas `*@demo.example` solo en el stack local.
 */
const entorno = process.env;
const saltar = entorno['OBRAVECINA_CONTRATO_AWS'] !== '1' || !entorno['AMPLIFY_BACKEND_URL'];
const ejecutar = promisify(execFile);
const DURACION_SESION_S = 12 * 60 * 60;

describe.skipIf(saltar)('V-2: segundo factor en IdentidadAmplify.sesion() (stack local)', () => {
  it('TOTP da segundoFactor=true y sin factor da false', { timeout: 60_000 }, async () => {
    const sufijo = randomBytes(4).toString('hex');
    const correo = `v2-${sufijo}@demo.example`;
    const contrasena = `Clave-${randomBytes(9).toString('hex')}`;
    await crearCuentaLocal(correo, contrasena);
    try {
      // El stack local exige `Origin` en los POST con cookie; se usa el del propio backend,
      // que siempre es de confianza (backend-auth-config.md).
      const origen = new URL(entorno['AMPLIFY_BACKEND_URL'] ?? '').origin;
      const conOrigen: typeof fetch = (entrada, init) => {
        const cabeceras = new Headers(init?.headers);
        if (!cabeceras.has('origin')) cabeceras.set('origin', origen);
        return fetch(entrada, { ...init, headers: cabeceras });
      };
      const identidad = new IdentidadAmplify({
        ...opcionesIdentidadAmplifyDesdeEntorno(entorno, DURACION_SESION_S),
        fetch: conOrigen,
      });

      // Sin factor.
      const sinFactor = await identidad.iniciarSesion(correo, contrasena);
      expect(sinFactor.tipo).toBe('sesion');
      if (sinFactor.tipo !== 'sesion') return;
      expect(sinFactor.sesion.segundoFactor).toBe(false);
      expect(sinFactor.sesion.demostracion).toBe(false);

      // Alta del factor TOTP con HTTP directo (solo cookie). `configurarFactor` manda además
      // `x-amplifygen3-session` y el stack local responde 400 TOKEN_MODE_WITH_COOKIE: hallazgo
      // aparte de V-2, anotado en checklists/verificaciones.md.
      const cookie = sinFactor.cookie;
      const cabeceras = {
        origin: origen,
        apikey: entorno['AMPLIFY_BACKEND_PUBLISHABLE_KEY'] ?? '',
        cookie,
        'content-type': 'application/json',
      };
      const url = `${origen}/auth/two-factor`;
      const habilitar = await fetch(`${url}/enable`, {
        method: 'POST',
        headers: cabeceras,
        body: JSON.stringify({ password: contrasena, issuer: 'ObraVecina' }),
      });
      expect(habilitar.status).toBe(200);
      const { totpURI } = (await habilitar.json()) as { totpURI: string };
      const secreto = new URL(totpURI).searchParams.get('secret') ?? '';
      const verificar = await fetch(`${url}/verify-totp`, {
        method: 'POST',
        headers: cabeceras,
        body: JSON.stringify({ code: totp(secreto) }),
      });
      expect(verificar.status).toBe(200);

      // Entrada con contraseña y TOTP.
      const paso1 = await identidad.iniciarSesion(correo, contrasena);
      expect(paso1.tipo).toBe('segundo_factor');
      const paso2 = await identidad.iniciarSesion(correo, contrasena, totp(secreto));
      // Falla en el stack local (V-2): `iniciarSesion` rechaza porque `sesion()` da
      // `segundoFactor === false` aunque `verify-totp` respondió 200. Ver checklists/verificaciones.md.
      expect(paso2.tipo).toBe('sesion');
      if (paso2.tipo !== 'sesion') return;
      console.info('V-2 claims con TOTP:', JSON.stringify(claimsDe(paso2.sesion)));
      expect(paso2.sesion.segundoFactor).toBe(true);
      expect(paso2.sesion.demostracion).toBe(false);
    } finally {
      await borrarCuentaLocal(correo);
    }
  });
});

function claimsDe(sesion: { credencial?: string }): Record<string, unknown> | null {
  const carga = sesion.credencial?.split('.')[1];
  if (!carga) return null;
  return JSON.parse(Buffer.from(carga, 'base64url').toString('utf8')) as Record<string, unknown>;
}

async function crearCuentaLocal(correo: string, contrasena: string): Promise<void> {
  const proceso = ejecutar('aws', [
    'amplifygen3',
    'local',
    'backend',
    'user',
    'create',
    '--email',
    correo,
    '--email-verified',
  ]);
  proceso.child.stdin?.end(contrasena);
  await proceso;
}

async function borrarCuentaLocal(correo: string): Promise<void> {
  await ejecutar('aws', [
    'amplifygen3',
    'local',
    'backend',
    'user',
    'delete',
    '--email',
    correo,
    '--yes',
  ]);
}

/** TOTP de RFC 6238 (SHA-1, 6 dígitos, 30 s) con el secreto en base32. */
function totp(secretoBase32: string): string {
  const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of secretoBase32.replace(/=+$/, '').toUpperCase()) {
    bits += alfabeto.indexOf(c).toString(2).padStart(5, '0');
  }
  const bytes = Buffer.from(bits.match(/.{8}/g)?.map((b) => parseInt(b, 2)) ?? []);
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hmac = createHmac('sha1', bytes).update(contador).digest();
  const desplazamiento = (hmac[hmac.length - 1] ?? 0) & 0xf;
  const numero = (hmac.readUInt32BE(desplazamiento) & 0x7fffffff) % 1_000_000;
  return numero.toString().padStart(6, '0');
}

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
    let id = '';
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

      // `recuperacion_panel` referencia `funcionarios`: se siembra la fila de la cuenta.
      id = sinFactor.sesion.funcionarioId;
      await ejecutar('aws', [
        'amplifygen3',
        'local',
        'db',
        'query',
        `insert into public.funcionarios (id, municipalidad_id, correo, nombre, estado)
           values ('${id}', 'd0000000-0000-4000-8000-000000000001', '${correo}', 'V2 demo', 'activo')`,
      ]);
      // Alta del factor con el propio adaptador (cookie sola, con Origin).
      const origenSesion = { ip: '127.0.0.1', navegador: 'vitest' };
      const paso0 = await identidad.configurarFactor(
        sinFactor.cookie,
        contrasena,
        undefined,
        origenSesion,
      );
      expect(paso0.tipo).toBe('configurar');
      if (paso0.tipo !== 'configurar') return;
      const secreto = paso0.secreto;
      const alta = await identidad.configurarFactor(
        sinFactor.cookie,
        contrasena,
        totp(secreto),
        origenSesion,
      );
      expect(alta.tipo).toBe('sesion');
      if (alta.tipo !== 'sesion') return;
      expect(alta.sesion.segundoFactor).toBe(true);
      await identidad.cerrarSesion(new Headers({ cookie: alta.cookie }));

      // Entrada con contraseña y TOTP.
      const paso1 = await identidad.iniciarSesion(correo, contrasena);
      expect(paso1.tipo).toBe('segundo_factor');
      const paso2 = await identidad.iniciarSesion(correo, contrasena, totp(secreto));
      expect(paso2.tipo).toBe('sesion');
      if (paso2.tipo !== 'sesion') return;
      console.info('V-2 claims con TOTP:', JSON.stringify(claimsDe(paso2.sesion)));
      expect(paso2.sesion.segundoFactor).toBe(true);
      expect(paso2.sesion.demostracion).toBe(false);
    } finally {
      if (id) {
        await ejecutar('aws', [
          'amplifygen3',
          'local',
          'db',
          'query',
          `delete from public.recuperacion_panel where funcionario_id = '${id}';
           delete from public.funcionarios where id = '${id}'`,
        ]).catch(() => undefined);
      }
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

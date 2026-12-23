import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { AlmacenFotosEnMemoria } from '../../adapters-local/src/memoria.js';
import { RepositorioReducidasEnMemoria } from '../../adapters-local/src/memoria-publica.js';
import {
  probarRepositorioConfiguracion,
  probarRepositorioConservacion,
  probarRepositorioOperacion,
  type CuentaDePrueba,
  type SiembraConservacion,
  type SiembraOperacion,
  requerir,
} from '../../adapters-local/src/operacion.contrato.js';
import {
  RepositorioConfiguracionAmplify,
  RepositorioConservacionAmplify,
  RepositorioOperacionAmplify,
  RepositorioPuntosAmplify,
  opcionesBackendDesdeEntorno,
} from './backend.js';

/**
 * T047: la batería de contrato de 009 (operación, configuración y conservación) contra la Data
 * API del stack local de Amplify, con cuentas reales (la RLS ve su `auth.uid()`). Solo corre a
 * mano: `OBRAVECINA_CONTRATO_AWS=1 AMPLIFY_BACKEND_URL=http://localhost:3001
 * AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local pnpm exec vitest run
 * packages/adapters-aws/src/operacion.contrato.test.ts`, con `aws amplifygen3 local run` arriba.
 * La conservación usa el almacén en memoria: S3 no se ejercita en el stack local.
 */
const entorno = process.env;
const saltar =
  entorno['OBRAVECINA_CONTRATO_AWS'] !== '1' ||
  !entorno['AMPLIFY_BACKEND_URL'] ||
  !entorno['AMPLIFY_BACKEND_PUBLISHABLE_KEY'];
const opciones = { saltar, tiempoMs: 60_000 };
const ejecutar = promisify(execFile);

async function sql(sentencia: string): Promise<unknown[]> {
  const { stdout } = await ejecutar('aws', ['amplifygen3', 'local', 'db', 'query', sentencia]);
  return stdout.trim() ? (JSON.parse(stdout) as unknown[]) : [];
}

async function nuevaCuenta(): Promise<CuentaDePrueba> {
  const base = (entorno['AMPLIFY_BACKEND_URL'] ?? '').replace(/\/$/, '');
  const anon = { apikey: entorno['AMPLIFY_BACKEND_PUBLISHABLE_KEY'] ?? '' };
  const correo = `op-${randomBytes(5).toString('hex')}@demo.example`;
  const contrasena = `Clave-${randomBytes(9).toString('hex')}`;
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
  const entrada = await fetch(`${base}/auth/sign-in/email`, {
    method: 'POST',
    headers: { ...anon, origin: base, 'content-type': 'application/json' },
    body: JSON.stringify({ email: correo, password: contrasena }),
  });
  const cuerpo = (await entrada.json()) as { user: { id: string } };
  const cookie = (entrada.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const token = await fetch(`${base}/auth/token`, { headers: { ...anon, origin: base, cookie } });
  const { token: credencial } = (await token.json()) as { token: string };
  return { id: cuerpo.user.id, correo, credencial };
}

const siembra: SiembraOperacion = {
  async obraConArea(id, estado, area) {
    await sql(`insert into public.obras (municipalidad_id,cui,nombre,estado,area)
 values ('${id}','MAP-${alAzar(8)}','Área de prueba','${estado}','${JSON.stringify(area).replaceAll("'", "''")}')`);
  },
  async activarAdministradora(id) {
    await sql(`update public.funcionarios set estado = 'activo' where id = '${id}'`);
  },
};

const alfabeto = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const alAzar = (n: number, a = alfabeto): string =>
  Array.from({ length: n }, () => a[Math.floor(Math.random() * a.length)]).join('');

function siembraConservacion(almacen: AlmacenFotosEnMemoria): SiembraConservacion {
  return {
    async obraConPunto(municipalidadId) {
      const [obra] = (await sql(
        `insert into public.obras (municipalidad_id, cui, nombre, estado)
           values ('${municipalidadId}', 'PLZ-${alAzar(8)}', 'Obra de prueba de conservación', 'activa')
           returning id`,
      )) as { id: string }[];
      const [punto] = (await sql(
        `insert into public.puntos_foto (obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
           values ('${requerir(obra).id}', '${alAzar(8)}', 'Punto de prueba', -12.05, -77.04, 25, 90, 0, 'activo')
           returning id`,
      )) as { id: string }[];
      return { obraId: requerir(obra).id, puntoId: requerir(punto).id };
    },
    async captura(puntoId, estado, enviadaEn, objeto) {
      const [c] = (await sql(
        `insert into public.capturas (punto_id, capturada_en, enviada_en, modo_guia, id_anonimo_dia, estado, objeto)
           values ('${puntoId}', '${enviadaEn.toISOString()}', '${enviadaEn.toISOString()}', 'completa',
                   '${alAzar(43, 'abcdefghijklmnopqrstuvwxyz0123456789')}', '${estado}', '${objeto}')
           returning id`,
      )) as { id: string }[];
      await almacen.guardar(objeto, new Uint8Array([1, 2, 3]), 'image/webp');
      return requerir(c).id;
    },
    async estadoObra(obraId, estado, terminadaEn) {
      await sql(`update public.obras set estado = '${estado}' where id = '${obraId}'`);
      if (estado === 'terminada' && terminadaEn)
        await sql(
          `update public.obras set terminada_en = '${terminadaEn.toISOString()}' where id = '${obraId}'`,
        );
    },
    async existeCaptura(id) {
      return (await sql(`select id from public.capturas where id = '${id}'`)).length > 0;
    },
  };
}

probarRepositorioOperacion(
  'Amplify (stack local)',
  async () => ({
    operacion: new RepositorioOperacionAmplify(opcionesBackendDesdeEntorno()),
    puntos: new RepositorioPuntosAmplify(opcionesBackendDesdeEntorno()),
    siembra,
    nuevaCuenta,
  }),
  opciones,
);

probarRepositorioConfiguracion(
  'Amplify (stack local)',
  async () => {
    const backend = opcionesBackendDesdeEntorno();
    return {
      operacion: new RepositorioOperacionAmplify(backend),
      configuracion: new RepositorioConfiguracionAmplify(backend),
      siembra,
      nuevaCuenta,
    };
  },
  opciones,
);

probarRepositorioConservacion(
  'Amplify (stack local)',
  async () => {
    const backend = opcionesBackendDesdeEntorno();
    const almacen = new AlmacenFotosEnMemoria();
    const reducidas = new RepositorioReducidasEnMemoria();
    return {
      operacion: new RepositorioOperacionAmplify(backend),
      conservacion: new RepositorioConservacionAmplify({ ...backend, almacen, reducidas }),
      almacen,
      reducidas,
      siembra,
      siembraConservacion: siembraConservacion(almacen),
      nuevaCuenta,
    };
  },
  opciones,
);

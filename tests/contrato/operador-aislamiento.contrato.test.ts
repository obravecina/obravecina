/**
 * 009 T067 (FR-005, SC-003; D-130): con la credencial de un operador activo, ninguna consulta
 * directa a la API de datos devuelve contenido de los vecinos. Complementa T020 (la prueba de la
 * base, `tests/db/operador_aislamiento.test.sql`) por el camino HTTP:
 *  - PostgREST, si hay `OBRAVECINA_POSTGREST_URL` y `PGRST_JWT_SECRET` (`pnpm test:docker`);
 *  - la Data API del stack local de Amplify, si `OBRAVECINA_CONTRATO_AWS=1` (a mano, con
 *    `aws amplifygen3 local run` arriba, como `packages/adapters-aws/src/operacion.contrato.test.ts`).
 * Los datos son de prueba y únicos por corrida.
 */
import { execFile } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { crearClienteConCredencial } from '../../packages/adapters-aws/src/backend.js';
import { describe, expect, it } from 'vitest';

const entorno = process.env;
const ejecutar = promisify(execFile);

/** Lo que el operador no puede leer: `tabla` y el filtro de PostgREST (`?…`) que se le agrega. */
const PROHIBIDAS = [
  { tabla: 'opiniones', filtro: '' },
  { tabla: 'casos', filtro: '' },
  { tabla: 'borradores_caso', filtro: '' },
  { tabla: 'respuestas_caso', filtro: '' },
  { tabla: 'propuestas_punto', filtro: '' },
  { tabla: 'capturas', filtro: 'estado=eq.en_cuarentena' },
  { tabla: 'capturas', filtro: '' },
] as const;

/** Tablas con filas sembradas: sin ellas, «0 filas» no probaría nada. */
const CON_SEMILLAS = ['casos', 'propuestas_punto', 'capturas'] as const;

const base64url = (texto: string) => Buffer.from(texto).toString('base64url');

function jwt(secreto: string, carga: Record<string, unknown>): string {
  const cabecera = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const cuerpo = base64url(JSON.stringify({ ...carga, exp: Math.floor(Date.now() / 1000) + 120 }));
  const firma = createHmac('sha256', secreto).update(`${cabecera}.${cuerpo}`).digest('base64url');
  return `${cabecera}.${cuerpo}.${firma}`;
}

// --- PostgREST (Docker) -----------------------------------------------------------------------

const conPostgrest = Boolean(entorno['OBRAVECINA_POSTGREST_URL'] && entorno['PGRST_JWT_SECRET']);

describe.skipIf(!conPostgrest)('aislamiento del operador: PostgREST (Docker)', () => {
  const url = entorno['OBRAVECINA_POSTGREST_URL'] ?? '';
  const secreto = entorno['PGRST_JWT_SECRET'] ?? '';
  const servicio = jwt(secreto, { role: 'service_role' });

  async function pedir(token: string, metodo: string, ruta: string, cuerpo?: unknown) {
    const r = await fetch(`${url}/${ruta}`, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Prefer: 'return=representation',
      },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
    });
    const texto = await r.text();
    return { status: r.status, filas: r.ok && texto ? (JSON.parse(texto) as unknown[]) : [] };
  }

  async function operadorActivo(): Promise<string> {
    const id = `op-iso-${randomBytes(6).toString('hex')}`;
    // `invitado` primero: la base no admite un invitado con el factor confirmado.
    const alta = await pedir(servicio, 'POST', 'operadores', {
      id,
      correo: `${id}@demo.example`,
      nombre: 'Operador aislado',
      estado: 'invitado',
    });
    expect(alta.status).toBe(201);
    await pedir(servicio, 'PATCH', `operadores?id=eq.${id}`, { estado: 'activo' });
    const factor = await pedir(servicio, 'PATCH', `operadores?id=eq.${id}`, {
      factor_confirmado_en: new Date().toISOString(),
    });
    expect(factor.status).toBe(200);
    return id;
  }

  it('hay contenido de vecinos en la base (si no, la prueba no probaría nada)', async () => {
    for (const tabla of CON_SEMILLAS) {
      const r = await pedir(servicio, 'GET', `${tabla}?select=*&limit=1`);
      expect(r.filas.length, tabla).toBeGreaterThan(0);
    }
  });

  it.each(PROHIBIDAS)(
    'GET $tabla $filtro devuelve 0 filas o 401/403',
    async ({ tabla, filtro }) => {
      const id = await operadorActivo();
      const token = jwt(secreto, { role: 'authenticated', sub: id });
      const r = await pedir(token, 'GET', `${tabla}?select=*${filtro ? `&${filtro}` : ''}`);
      if (r.status === 200) expect(r.filas).toHaveLength(0);
      else expect([401, 403]).toContain(r.status);
    },
  );

  it('la auditoría municipal solo devuelve las filas del propio operador', async () => {
    const id = await operadorActivo();
    const token = jwt(secreto, { role: 'authenticated', sub: id });
    const r = await pedir(token, 'GET', 'auditoria?select=persona_id');
    expect([200, 401, 403]).toContain(r.status);
    for (const fila of r.filas as { persona_id: string }[]) expect(fila.persona_id).toBe(id);
  });

  it('sin ser operador activo con factor, tampoco ve a las administradoras', async () => {
    const id = `ajeno-${randomBytes(6).toString('hex')}`;
    const token = jwt(secreto, { role: 'authenticated', sub: id });
    for (const ruta of ['roles_funcionario?select=*', 'v_operacion_administradoras?select=*']) {
      const r = await pedir(token, 'GET', ruta);
      if (r.status === 200) expect(r.filas, ruta).toHaveLength(0);
      else expect([401, 403, 404], ruta).toContain(r.status);
    }
  });
});

// --- Data API del stack local de Amplify (a mano) ----------------------------------------------

const conAmplify =
  entorno['OBRAVECINA_CONTRATO_AWS'] === '1' &&
  Boolean(entorno['AMPLIFY_BACKEND_URL'] && entorno['AMPLIFY_BACKEND_PUBLISHABLE_KEY']);

describe.skipIf(!conAmplify)('aislamiento del operador: Data API (stack local de Amplify)', () => {
  const urlBackend = (entorno['AMPLIFY_BACKEND_URL'] ?? '').replace(/\/$/, '');
  const clave = entorno['AMPLIFY_BACKEND_PUBLISHABLE_KEY'] ?? '';

  async function sql(sentencia: string): Promise<unknown[]> {
    const { stdout } = await ejecutar('aws', ['amplifygen3', 'local', 'db', 'query', sentencia]);
    return stdout.trim() ? (JSON.parse(stdout) as unknown[]) : [];
  }

  async function operadorActivo(): Promise<string> {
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
    const anon = { apikey: clave };
    const entrada = await fetch(`${urlBackend}/auth/sign-in/email`, {
      method: 'POST',
      headers: { ...anon, origin: urlBackend, 'content-type': 'application/json' },
      body: JSON.stringify({ email: correo, password: contrasena }),
    });
    const { user } = (await entrada.json()) as { user: { id: string } };
    const cookie = (entrada.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    const respuesta = await fetch(`${urlBackend}/auth/token`, {
      headers: { ...anon, origin: urlBackend, cookie },
    });
    const { token } = (await respuesta.json()) as { token: string };
    await sql(
      `insert into public.operadores (id, correo, nombre, estado) values ('${user.id}', '${correo}', 'Operador aislado', 'invitado')`,
    );
    await sql(`update public.operadores set estado = 'activo' where id = '${user.id}'`);
    await sql(`update public.operadores set factor_confirmado_en = now() where id = '${user.id}'`);
    return token;
  }

  it.each(PROHIBIDAS)(
    'select de $tabla $filtro devuelve 0 filas o un rechazo',
    async ({ tabla, filtro }) => {
      const token = await operadorActivo();
      const cliente = crearClienteConCredencial({ urlBackend, clavePublicable: clave }, token);
      let consulta = cliente.from(tabla).select('*');
      if (filtro) {
        const [columna, valor] = filtro.split('=eq.');
        consulta = consulta.eq(columna ?? '', valor ?? '');
      }
      const { data, error } = await consulta;
      if (error) expect(error.code).toMatch(/^(401|403|42501|PGRST30\d)$/);
      else expect(data ?? []).toHaveLength(0);
    },
    60_000,
  );
});

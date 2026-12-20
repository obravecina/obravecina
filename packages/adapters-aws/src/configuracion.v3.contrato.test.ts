import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

/**
 * V-3 (009 research.md V-3, D-138): contra el stack local de Amplify, con el borrador
 * `tests/verificaciones/v3-valores-parametro.sql` ya aplicado a mano, `anon` lee el valor de
 * `valores_parametro` pero no `cambiado_por`, y el `upsert` de 005 sigue funcionando.
 * Solo corre a mano con `OBRAVECINA_CONTRATO_AWS=1` y el stack local arriba. Solo datos de
 * demostración (`*@demo.example`), todo en el stack local.
 */
const entorno = process.env;
const saltar =
  entorno['OBRAVECINA_CONTRATO_AWS'] !== '1' ||
  !entorno['AMPLIFY_BACKEND_URL'] ||
  !entorno['AMPLIFY_BACKEND_PUBLISHABLE_KEY'];
const ejecutar = promisify(execFile);

// Obra y municipalidad de demostración sembradas por las migraciones (tests/db/…).
const MUNICIPALIDAD = 'd0000000-0000-4000-8000-000000000001';
const OBRA = 'd0000000-0000-4000-8000-000000000011';
const CLAVE = 'obra.puntos_max_activos';

describe.skipIf(saltar)('V-3: valores_parametro con permisos por columna (stack local)', () => {
  const base = (entorno['AMPLIFY_BACKEND_URL'] ?? '').replace(/\/$/, '');
  const clave = entorno['AMPLIFY_BACKEND_PUBLISHABLE_KEY'] ?? '';
  const anon = { apikey: clave };

  it('anon lee valor y clave, no cambiado_por, y select=* no lo filtra', async () => {
    const correo = `v3-${randomBytes(4).toString('hex')}@demo.example`;
    const contrasena = `Clave-${randomBytes(9).toString('hex')}`;
    const { id, jwt } = await crearActor(correo, contrasena);
    try {
      await sql(
        `insert into public.funcionarios (id, municipalidad_id, correo, nombre, estado)
           values ('${id}', '${MUNICIPALIDAD}', '${correo}', 'V3 demo', 'activo');
         insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol)
           values ('${id}', '${MUNICIPALIDAD}', 'administracion')`,
      );
      const autenticado = { apikey: clave, authorization: `Bearer ${jwt}` };

      // El upsert de 005 (`onConflict: 'nivel,obra_id,clave'`), dos veces: insert y luego update.
      for (const valor of [4, 5]) {
        const r = await fetch(`${base}/rest/valores_parametro?on_conflict=nivel,obra_id,clave`, {
          method: 'POST',
          headers: {
            ...autenticado,
            'content-type': 'application/json',
            prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify({
            nivel: 'obra',
            municipalidad_id: MUNICIPALIDAD,
            obra_id: OBRA,
            clave: CLAVE,
            valor,
            cambiado_por: id,
            cambiado_en: new Date().toISOString(),
          }),
        });
        expect(r.status, await r.clone().text()).toBeLessThan(300);
      }

      // anon: valor y clave sí.
      const permitido = await fetch(
        `${base}/rest/valores_parametro?select=valor,clave&obra_id=eq.${OBRA}&clave=eq.${CLAVE}`,
        { headers: anon },
      );
      expect(permitido.status).toBe(200);
      expect(await permitido.json()).toEqual([{ valor: 5, clave: CLAVE }]);

      // anon: cambiado_por no.
      const prohibido = await fetch(`${base}/rest/valores_parametro?select=cambiado_por`, {
        headers: anon,
      });
      console.info('V-3 select=cambiado_por como anon:', prohibido.status, await prohibido.text());
      expect([401, 403]).toContain(prohibido.status);

      // anon: select=* o falla, o no trae cambiado_por.
      const todo = await fetch(`${base}/rest/valores_parametro?select=*&obra_id=eq.${OBRA}`, {
        headers: anon,
      });
      const cuerpo = await todo.text();
      console.info('V-3 select=* como anon:', todo.status, cuerpo.slice(0, 200));
      expect(cuerpo).not.toContain('cambiado_por');
      expect(cuerpo).not.toContain(id);
    } finally {
      await sql(
        `delete from public.valores_parametro where obra_id = '${OBRA}' and clave = '${CLAVE}';
         delete from public.roles_funcionario where funcionario_id = '${id}';
         delete from public.funcionarios where id = '${id}'`,
      ).catch(() => undefined);
      await ejecutar('aws', [
        'amplifygen3',
        'local',
        'backend',
        'user',
        'delete',
        '--email',
        correo,
        '--yes',
      ]).catch(() => undefined);
    }
  }, 60_000);

  async function crearActor(correo: string, contrasena: string) {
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
    const token = await fetch(`${base}/auth/token`, {
      headers: { ...anon, origin: base, cookie },
    });
    const { token: jwt } = (await token.json()) as { token: string };
    return { id: cuerpo.user.id, jwt };
  }
});

async function sql(sentencia: string): Promise<void> {
  await ejecutar('aws', ['amplifygen3', 'local', 'db', 'query', sentencia]);
}

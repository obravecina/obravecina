# Verificación V-1: contexto de la clave de API en el stack local de Amplify

Fecha: 2026-12-19 · Rama: `008-api-webhooks` · Imagen local: `public.ecr.aws/k2e6k2x7/local` 1.2.1
(PostgreSQL 17.12). Referencia: research.md D-113 y V-1; tasks.md T008–T011.

## Resultado

- **Modelo original (rol `obravecina_api`): FALLA.**
- **Modelo revisado (`anon` + funciones `SECURITY INVOKER`, sin `CREATE ROLE`, sin `SET ROLE`, sin
  `SECURITY DEFINER`): PASA en local.** Pendiente repetirlo en un preview de AWS (quickstart fila
  0.4) antes de unir el PR de US1; lo hace Marco, el agente no despliega.

## Intento 1: rol propio (falló)

`aws amplifygen3 local run` aplica `migrations/*.sql` con `amplify_admin` (el login que usa un
backend desplegado):

```text
create role obravecina_api nologin noinherit nobypassrls
→ permission denied to create role. Only roles with the CREATEROLE attribute may create roles.
```

## Intento 2: asumir un rol integrado (falló)

`amplify_admin` tiene `rolbypassrls = t`, `rolsuper = f`, `rolcreaterole = f` y solo es miembro de
`rds_extension`.

```text
begin; set local role authenticated; …  → ERROR 42501: permission denied to set role "authenticated"
begin; set local role anon; …           → ERROR 42501: permission denied to set role "anon"
```

## Intento 3: Data API como `anon` + función `SECURITY INVOKER` (pasa)

Roles: `anon` y `authenticated` tienen `rolbypassrls = f` y `rolcanlogin = f`. La Data API con la
clave publicable entra como `anon`.

1. Función de prueba `public.verificar_contexto_api(p_clave text)` (`security invoker`,
   `search_path = ''`; ahora parte de `migrations/20261219006100_rol_api.sql`). Llamada:

   ```text
   curl -X POST -H "apikey: <PUBLISHABLE_KEY>" -H "Content-Type: application/json" \
     -d '{"p_clave":"ovk_demo_ABCDEFGH_x"}' http://localhost:3001/rest/rpc/verificar_contexto_api
   → {"rol":"anon","salta_rls":false,"hash_fijado":true}
   ```

   `set_config('obravecina.clave_hash', …, true)` funciona dentro de la función.
2. RLS de `anon` aplicada, con una tabla desechable (borrada al terminar) con política
   `to anon using (dueno = current_setting('app.api_clave_hash', true))` y una función invoker que
   fija el valor: con `a` devuelve `[1]`, con `b` devuelve `[2]`, con `zz` devuelve `[]` y la
   lectura directa sin contexto devuelve `[]`.
3. `GET /rest/auditoria` como `anon` → `42501` (sin privilegios): los privilegios se aplican.
4. `aws amplifygen3 local migration apply`: la migración `…6100` se aplica sin errores.
   `aws amplifygen3 local db lint`: ninguna advertencia sobre `verificar_contexto_api`.
5. `packages/adapters-aws/src/obras-api.v1.test.ts` (3 pruebas, solo con
   `OBRAVECINA_CONTRATO_AWS=1` y el stack local arriba): pasa.
6. Stack detenido con `aws amplifygen3 local stop`.

## Notas para quien siga

- La API recibe la clave en claro y calcula `sha256` en SQL (`sha256(convert_to(clave,'UTF8'))`):
  como la clave publicable es pública, cualquiera puede llamar la función; que el hash guardado
  no sirva para llamarla evita que un volcado de `claves_api` dé acceso.
- El contexto de `set_config(..., true)` vive solo en la transacción de la llamada: cada función de
  escritura debe fijarlo y escribir dentro de la misma llamada.
- Las políticas de `anon` en `obras` y `fichas_obra` deben exigir `api_municipalidad() is not null`
  en `insert` y `update`; ninguna escritura de `anon` sin contexto de clave.
- `@aws-amplifygen3/db-js` y `pg` (T005) ya no se usan en este modelo; quedan instalados hasta que
  Marco decida si se quitan.

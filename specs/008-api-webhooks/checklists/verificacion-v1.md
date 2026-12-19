# Verificación V-1: rol `obravecina_api` en el stack local de Amplify

Fecha: 2026-12-19 · Rama: `008-api-webhooks` · Imagen local: `public.ecr.aws/k2e6k2x7/local` 1.2.1
(PostgreSQL 17.12). Referencia: research.md D-113 y V-1; tasks.md T010–T011.

## Resultado: FALLA (punto de parada T011)

La migración `migrations/20261219006100_rol_api.sql` no se aplica en el stack local de Amplify. Se
detienen las tareas marcadas [AWS]. No se probó ningún atajo (`service_role` con filtro en
servidor y `SECURITY DEFINER` están prohibidos).

## Comandos y salida

1. `aws amplifygen3 local run` (aplica `migrations/*.sql` al arrancar). Salida relevante:

   ```text
   Migration migrations/20261219006100_rol_api.sql failed: DDL failed: error returned from
   database: permission denied to create role
   DETAIL:  Only roles with the CREATEROLE attribute may create roles.
   CONTEXT:  SQL statement "create role obravecina_api nologin noinherit nobypassrls"
   PL/pgSQL function inline_code_block line 4 at SQL statement
   Applied so far: 53 of 54 migration files (42 by this run).
   ```

   La migración `20261219006000_parametros_api_webhooks.sql` sí se aplicó.

2. Atributos de los roles del stack (consulta de solo lectura con `aws amplifygen3 local db query`
   sobre `pg_roles`): `amplify_admin` (rol de la conexión, `postgresql://amplify_admin@…`) tiene
   `rolsuper = f`, `rolcreaterole = f`, `rolbypassrls = t`. Ningún rol `amplify*` tiene
   `rolcreaterole`.

3. No se escribió ni corrió `packages/adapters-aws/src/obras-api.v1.test.ts` (T010): depende de que
   el rol exista. Tampoco se pudo comprobar `grant … with set true, inherit false` ni
   `set local role obravecina_api`.

4. `aws amplifygen3 local db lint`: solo advertencias ya existentes (`unindexed_foreign_keys`,
   etc.); sin relación con esta migración, que no llegó a crear objetos. El stack se detuvo con
   `aws amplifygen3 local stop`.

## Lo que sí pasa

- En el PostgreSQL de `pnpm test:db` (superusuario `postgres`) la migración y
  `tests/db/rol_api.test.sql` pasan. Eso no prueba nada sobre Amplify: allí el rol de conexión no
  puede crear roles.

## Para Marco

Decidir cómo se obtiene el rol en Amplify (por ejemplo, si Amplify ofrece otra vía para crear un
rol desde las migraciones, o si se cambia el diseño de D-113). Hasta entonces, T010 queda abierta y
las tareas [AWS] detenidas. Si más adelante pasa en local, igual debe repetirse en un preview
(quickstart fila 0.4) antes de unir el PR de US1; el agente no despliega.

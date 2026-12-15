# Pruebas de la base (pgTAP)

Prueban RLS, grants y funciones SQL con las mismas migraciones que usa Amplify
(001/research.md D-14).

```bash
pnpm test:db
```

`ejecutar.sh`:

1. Levanta un PostgreSQL 17 con pgTAP (`platform/docker/postgres`) en Docker, solo en
   `127.0.0.1`, con el proyecto de Compose `obravecina-pruebas`.
2. Aplica `platform/docker/auth.sql`: los roles `anon`, `authenticated` y `service_role`, y
   `auth.uid()`, que lee el `sub` de `request.jwt.claims` como fuera de Amplify (D-18).
3. Aplica `migrations/*.sql` en orden.
4. Corre `tests/db/*.test.sql` con `pg_prove`.
5. Al terminar borra ese PostgreSQL de prueba y sus datos.

Cada prueba abre una transacción, simula un rol con `set local role` y `request.jwt.claims`, y
termina con `rollback`. El backend de Amplify no permite la extensión `pgtap`: estas pruebas
corren solo en Docker. En Amplify, `aws amplifygen3 local db lint` revisa RLS y grants.

# Migraciones

Migraciones SQL de PostgreSQL. Son el único SQL que se aplica: `aws amplifygen3 local migration
apply` las aplica al stack local, `aws amplifygen3 deploy` al backend del entorno y
`tests/db/ejecutar.sh` al PostgreSQL de las pruebas (001/research.md D-03; ADR 0004).

## Reglas

- **Un archivo nuevo por cambio**, creado con
  `aws amplifygen3 local migration create --description "<qué hace>"`. El nombre es
  `<marca de tiempo UTC de 14 dígitos>_<descripción>.sql`; cualquier otro `*.sql` aquí hace fallar
  `local run`, `apply` y `deploy` (`naming_error`).
  Los nombres `0002_puntos_foto.sql`, `0005_capturas.sql`, etc. de los `tasks.md` solo marcan
  el orden: el archivo real lleva la marca de tiempo que pone `migration create`.
- **Nunca se edita una migración aplicada** (`checksum_mismatch`). Se corrige con una nueva.
- Cada archivo corre en una transacción. Sin `COMMIT` dentro.
- Las tablas van en `public`. Los esquemas `auth` y `amplify` son de la plataforma: no se crean ni
  se modifican.
- Toda tabla nueva, en la misma migración: `grant`, `enable row level security` y una política
  por operación y rol, con `(select auth.uid())` (principios III y XI). `auth.uid()` devuelve
  `text`.
- Nada de `SECURITY DEFINER` ni `USING (true)` sobre datos privados.
- El rol `anon` nunca escribe en tablas; solo lee lo público.
- Cada migración es compatible con la versión anterior del código: una columna se agrega antes de
  que el código la lea y se quita solo cuando ningún código desplegado la usa.
- Los datos de referencia que la app necesita van en una migración, porque `deploy` nunca corre
  `seed.sql`.
- Solo datos de demostración (principio X).

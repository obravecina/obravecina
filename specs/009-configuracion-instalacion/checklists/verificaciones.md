# Verificaciones de arranque (V-2, V-3 y V-4)

## Estado final (T097, 2026-12-20)

| Verificación | Local | Preview |
|---|---|---|
| V-2 · `segundoFactor` tras TOTP | PASA con el fix de `IdentidadAmplify` (T041) | PASA en `preview` (Marco, T006) |
| V-3 · permisos por columna de `valores_parametro` | PASA, sin plan B; `local db lint` sin avisos nuevos | No aplica: lo prueban las migraciones |
| V-4 · `pnpm obravecina:instalar` | PASA en Docker (0, 3 y 5); en Amplify local el alta se probó con la lectura simulada | PASA en `preview` (Marco, T007) |

Falta, además, una corrida con base vacía en Amplify local (0 y luego 3), junto con T007.

Registro de las tres suposiciones de plataforma de la 009 (research.md, V-2 a V-4). Todo lo de
esta página se midió en el **stack local de Amplify** (`aws amplifygen3 local run`, gateway en `http://localhost:3001`, clave `hpk_v1.local`). Nada se corrió contra un
preview ni contra producción. Solo cuentas `*@demo.example`, creadas y borradas por la prueba.

Fecha de las corridas locales: 2026-12-19 (hora local; el servidor las fecha 2026-12-20 UTC).

## V-2 — `segundoFactor` tras entrar con TOTP

**Resultado local tras el fix (T041): PASA.** Antes del fix fallaba (`segundoFactor === false` con TOTP; punto de parada T003). El fix, aprobado por Marco, está en `IdentidadAmplify`:
`sesion()` usa `user.twoFactorEnabled` junto con la sesión válida; `configurarFactor` revoca las
demás sesiones al activar el factor, usa solo la cookie (sin `x-amplifygen3-session`: ya no hay
`TOKEN_MODE_WITH_COOKIE`) y manda `Origin`; `cerrarSesion` igual. La prueba da ahora de alta el
factor con el propio adaptador y pasa contra el stack local. Lo que sigue es el registro previo al fix.

- **Prueba**: `packages/adapters-aws/src/identidad.segundo-factor.contrato.test.ts`
  (`OBRAVECINA_CONTRATO_AWS=1 AMPLIFY_BACKEND_URL=http://localhost:3001 AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local pnpm exec vitest run packages/adapters-aws/src/identidad.segundo-factor.contrato.test.ts`).
- **Qué pasó, paso a paso**:
  1. Cuenta nueva sin factor, `iniciarSesion` → `tipo: 'sesion'`, `segundoFactor === false`,
     `demostracion === false`. **Cumple lo esperado para «sin factor».**
  2. Alta de TOTP (`/auth/two-factor/enable` y `/auth/two-factor/verify-totp`): 200 y 200.
  3. Entrada con contraseña: `tipo: 'segundo_factor'` (el backend sí exige el código).
  4. Entrada con contraseña + TOTP correcto: `verify-totp` responde **200**, pero
     `IdentidadAmplify.iniciarSesion` devuelve `rechazado` porque `sesion()` da
     `segundoFactor === false` (línea `segundoFactor: !demostracion && (claims?.aal === 'aal2' || segundoPorAmr(claims?.amr))`
     de `packages/adapters-aws/src/identidad.ts`).
- **Claims del `access_token` tras TOTP** (decodificado de `/auth/token`):
  `iat`, `sub`, `email`, `email_verified`, `name`, `role` (`authenticated`), `sid`, `exp`,
  `iss`, `aud`. **No hay `aal` ni `amr`.** La lista es la misma que la del token de la sesión
  del alta del factor, y confirma lo que decía `backend-auth-keys.md`: esos claims no existen.
- **`/auth/get-session` tras TOTP**: `session` (`expiresAt`, `token`, `createdAt`, `updatedAt`,
  `ipAddress`, `userAgent`, `userId`, `impersonatedBy`, `id`) y `user` (con
  `twoFactorEnabled: true`). **Ningún campo de la sesión dice que se pasó el segundo factor.**
- **Corrección propuesta (no aplicada; la aprueba Marco, afecta también a 004)**:
  - Better Auth no emite sesión con cookie hasta `verify-totp` cuando `user.twoFactorEnabled`
    es verdadero: el `sign-in/email` devuelve `{ twoFactorRedirect: true }` y solo una cookie de
    desafío. Entonces «hay sesión válida y `user.twoFactorEnabled === true`» implica que esa
    sesión pasó el factor. `sesion()` podría leer `user.twoFactorEnabled` de `/auth/get-session`.
  - **Hueco a cerrar antes de adoptarla**: una sesión de solo contraseña abierta *antes* de
    activar el factor sigue viva con `twoFactorEnabled: true`. Habría que revocar las demás
    sesiones al activar el factor (`configurarFactor`), o comparar `session.createdAt` con el
    momento de la confirmación del factor (hoy no se guarda).
  - Alternativa: guardar en `public` la marca de «sesión con segundo factor» que escribe el
    servidor tras `verifyTotp`, ligada al `sid`.
- **Hallazgos laterales (no son V-2, pero bloquean pruebas de contrato locales)**:
  - `IdentidadAmplify.configurarFactor` y `cerrarSesion` mandan a la vez `cookie` y
    `x-amplifygen3-session`. El stack local responde **400 `TOKEN_MODE_WITH_COOKIE`**
    («Send the session in X-AmplifyGen3-Session or as cookies, not both»). Por eso la prueba
    da de alta el factor con HTTP directo (solo cookie).
  - El stack local exige `Origin` en los POST con cookie (403 `MISSING_OR_NULL_ORIGIN`); la
    prueba inyecta el origen del propio backend con un `fetch` propio.
- **Preview (T006, Marco, 2026-12-20): PASA.** En el deployment `9ajmdtjm16` (8 migraciones
  aplicadas hasta `20261219007700_conservacion_borrado_captura`, `/health` 200) se confirmaron el
  primer ingreso en `/operacion/entrar`, el alta manual de TOTP y el acceso funcional.

## V-3 — permisos por columna y cambios de D-138 en `valores_parametro`

**Resultado local: PASA. No se activa el plan B (vista pública).** Con una salvedad que cambia
la migración real (abajo, «Decisión para T027»).

- **Borrador**: `tests/verificaciones/v3-valores-parametro.sql` (fuera de `migrations/`),
  aplicado con `aws amplifygen3 local db query "$(cat …)"` sobre el stack con las 62 migraciones
  del repositorio. Contenido: 4 `drop constraint`, `drop not null` en `municipalidad_id`,
  columnas `rango_min` y `rango_max`, forma por nivel, FK de `clave`, 3 índices únicos
  parciales, `revoke select` + `grant select (id, nivel, municipalidad_id, obra_id, punto_id,
  clave, valor, rango_min, rango_max)` a `anon` y su política `using (true)`.
- **Aplicación**: sin error en una sola transacción.
- **`aws amplifygen3 local db lint`**: línea base 41 avisos; con el borrador, 39. **Cero avisos
  nuevos**; desaparecen dos de `unindexed_foreign_keys`
  (`valores_parametro_municipalidad_id_fkey` y `valores_parametro_punto_id_fkey`, cubiertos por
  los índices parciales). Los demás son de antes (FK sin índice y `no_api_grant` de vistas y
  tablas privadas).
- **Prueba de contrato**: `packages/adapters-aws/src/configuracion.v3.contrato.test.ts`
  (mismas variables que V-2; requiere el borrador aplicado):
  - `anon` con `select=valor,clave` → 200 y `[{valor: 5, clave: 'obra.puntos_max_activos'}]`.
  - `anon` con `select=cambiado_por` → **401**, `42501` «permission denied for table
    valores_parametro».
  - `anon` con `select=*` → **401**, `42501`. **No filtra la columna: rechaza el pedido
    entero.** Cualquier cliente que haga `select=*` como `anon` sobre esta tabla fallará. Hoy
    ningún código lo hace (`parametro_vigente` nombra sus columnas y responde 200 como `anon`
    con el borrador aplicado).
  - Un administrador (`authenticated`, con fila en `funcionarios` y `roles_funcionario`) hace
    el `upsert` de 005 (`on_conflict=nivel,obra_id,clave`, `resolution=merge-duplicates`) dos
    veces (inserta y actualiza): **2xx las dos**, y el valor final es 5.
- **Hallazgo — el `upsert` de 005 ya fallaba antes del borrador**:
  - Sobre la línea base (62 migraciones, sin el borrador), un `INSERT` simple como
    `authenticated` da 201, pero el `upsert` con `merge-duplicates` sobre una fila existente da
    **403 `42501`** («no INSERT privilege»; el mensaje engaña).
  - Causa: 005 solo da `update (valor, cambiado_por, cambiado_en)` a `authenticated`, y el
    `do update set` del upsert incluye `nivel`, `municipalidad_id`, `obra_id` y `clave`.
  - Con `grant update (nivel, municipalidad_id, obra_id, clave)` el mismo pedido da 200.
  - Esto afecta a `cambiarMaximoPuntos` de `packages/adapters-aws/src/backend.ts` contra la
    Data API (no contra PostgREST de Docker con otros permisos; no se midió). El borrador ya
    incluye ese `grant` (paso 7).
- **Decisión para T027 (migración 5 de 7)**: incluir
  `grant update (rango_min, rango_max, nivel, municipalidad_id, obra_id, punto_id, clave)` a
  `authenticated` (la política `with check` sigue limitando a qué municipalidad pertenece la
  fila), o cambiar `cambiarMaximoPuntos` para que no mande las columnas de la clave. Se
  recomienda lo primero porque el servidor de la 009 también usará `upsert`.
- **Reinicio**: `aws amplifygen3 local reset --yes` dejó el stack en las 62 migraciones del
  repositorio (sin migraciones pendientes; `valores_parametro_nivel_check` vuelve a
  `nivel = 'obra'`). Solo datos locales de demostración; la prueba borró lo que creó.
- **T033 (repetido con las migraciones reales, 2026-12-19)**: `aws amplifygen3 local run`
  aplicó las 7 migraciones `20261219007000` a `…7600` sin error (`local migration list`: sin
  pendientes) y `local reset --yes` las reprodujo desde cero (69 migraciones, sin error).
  `local db lint`: **39 avisos** (línea base 41; ningún aviso nuevo de la 009: 29 `no_api_grant`
  y 10 `unindexed_foreign_keys`, todos anteriores). Un aviso nuevo, `valores_pais_clave_fkey`, se
  quitó con `valores_pais_clave_idx` en la migración generada `…7100`. Los permisos por columna
  de `anon` y el `grant update` de la clave (paso 7) van en `…7400`. Stack detenido con
  `local stop` al terminar.

## V-4 — comando de instalación con `service_role` en un backend desplegado

- **Local (T059, 2026-12-20): PASA.** `pnpm obravecina:instalar --correo operador@demo.example --nombre "Operación demo"`,
  solo contra stacks locales; nada contra un preview ni contra producción. El enlace se mostró una
  vez y aquí se oculta la clave.
  - **Docker** (proyecto de Compose propio con base nueva: `auth.sql`, `identidad.sql` y las
    migraciones; adaptadores `OBRAVECINA_NUBE=local`, PostgREST y Better Auth). Corrida 1: **código
    0**, fila `operadores` en `invitado` con `invitado_por` nulo y una entrada
    `operador.instalado` con `operador_id` nulo. Corrida 2: **código 3** («Los operadores nuevos
    se invitan desde el panel de operación»), sin filas nuevas. `--reiniciar-factor` con el
    operador aún `invitado`: código 5. Los contenedores y sus datos se borraron al terminar.
  - **Stack local de Amplify** (`aws amplifygen3 local run`, `IdentidadAmplify` y
    `RepositorioOperacionAmplify` por la Data API): la base ya tenía operadores de las pruebas de
    contrato, así que la corrida real dio **código 3**. Para el camino de alta se corrió
    `ejecutar()` con la lectura de operadores existentes simulada como vacía (el resto es real):
    **código 0**, fila `invitado`, sin factor, una entrada `operador.instalado`. No se vació la
    base: `local reset` se denegó y no se buscó otra forma. Falta, por tanto, **una corrida con
    base vacía en Amplify local** (0 y luego 3): se anota para Marco junto con T007.
  - Hallazgo: `crearContenedor()` exigía todas las variables (bucket, Bedrock) aunque el comando
    solo usa identidad y datos. Ahora acepta los puertos a validar (`['datos', 'identidad']`).
  - La contraseña temporal se genera en el comando (24 bytes) y viaja en el fragmento del
    enlace; `invitar` ganó `contrasenaTemporal` (opcional) en los tres adaptadores.
- **Preview (T007, Marco, 2026-12-20): PASA.** `pnpm obravecina:instalar` contra el deployment
  `9ajmdtjm16` con `OBRAVECINA_NUBE=aws`, `OBRAVECINA_URL_PUBLICA`, `AWS_REGION` y firma SigV4
  (`backend info` no expone `SecretKey`): código **0** en la primera corrida (operador inicial
  creado y enlace único) y código **3** en la segunda (idempotencia). El enlace no se registra aquí.
  - Requisito operativo: sin `SecretKey` en `backend info` (Amplify Gen 3), el comando necesita
    `OBRAVECINA_NUBE=aws`, `OBRAVECINA_URL_PUBLICA` y firma SigV4.

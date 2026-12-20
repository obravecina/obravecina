# Research: Configuración y operación de la instalación (009)

**Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

Decisiones D-130 a D-146. Siguen la numeración de 008 (D-109 a D-129). Antes de implementar hay
tres verificaciones de arranque (V-2 a V-4, al final), y la primera tarea de implementación las
hace.

## Hechos del código y la plataforma que condicionan el diseño

- **El catálogo ya existe**: `packages/domain/src/configuracion/catalogo.ts` tiene 65 claves, con
  `validarValor` y `valorVigente`. `tools/parametros/generar-migracion.ts` genera
  `parametros_defecto` y su prueba pgTAP, y su última salida es
  `20261219006000_parametros_api_webhooks.sql`. Las 8 claves de 008 (D-127) ya están en el
  catálogo y en la base.
- **La tabla de valores ya existe, recortada**: `valores_parametro`
  (`20261219002100_propuestas_puntos_maximo.sql`, 005) acepta solo `nivel = 'obra'` y
  `clave = 'obra.puntos_max_activos'`. Tiene `unique (nivel, obra_id, clave)`, que usa el
  `upsert ... onConflict` de los adaptadores de 005, y un disparador `validar_valor_parametro`.
  `parametro_vigente(clave, municipalidad, obra, punto)` mira el valor de obra y luego el defecto,
  y ya prometía que "la 009 sumará los demás niveles sin cambiar la firma". `anon` tiene el
  permiso de tabla pero ninguna fila visible.
- **Hay diferencias entre el inventario de la spec y el catálogo** (comprobado con un script al
  planificar):
  - Están en el catálogo y faltan en el inventario: `propuesta.cupo_retencion_semanas`,
    `propuesta.codigo_consulta_dias`, `caso.retencion_dias`, `caso.respuesta_objetivo_dias`,
    `publica.racha_min_semanas`, `publica.reducidas_por_corrida`, `publica.reducida_ancho_px`,
    `publica.ampliada_ancho_px` y `publica.webp_calidad`. Las sumaron 005 a 007 en su research.
  - Están en el inventario y faltan en el catálogo: `fotos.aprobadas_tras_cierre_dias` (nueva de
    esta spec) y `punto.nombre_max_caracteres`. Esta última hoy es la constante
    `NOMBRE_PUNTO_MAX_CARACTERES = 60` y un `check` de `puntos_foto`.
  - Un valor difiere: `propuesta.atrasada_dias` es 30 días (7–90) en la spec y 7 días (3–14) en el
    catálogo. El catálogo aplica el ajuste que Marco aprobó el 2026-12-18 (005 D-70).
- **La base no ve el doble factor.** En Amplify Gen 3, el JWT de una usuaria lleva solo `sub`,
  `email`, `email_verified`, `name`, `role` y `sid`. SQL ve todavía menos (`auth.uid()`,
  `auth.role()`, `auth.email()` y `auth.jwt()` con `sub`, `role`, `email`, `email_verified` y
  `name`). No hay claims propios (skill `aws-amplify`, `backend-auth-keys.md`). Ninguna política
  puede leer `aal` o `amr`. El servidor ya exige el segundo factor en cada sesión
  (`SesionFuncionario.segundoFactor`, 001 D-09).
- **Las tres reglas de siempre**: sin `SECURITY DEFINER` (principio XI), sin `CREATE ROLE` (008
  V-1: `amplify_admin` no puede crear ni asumir roles) y solo los roles `anon`, `authenticated` y
  `service_role`.
- **El aislamiento del contenido ciudadano ya depende de la pertenencia.** Toda política de
  `authenticated` sobre opiniones, huellas, grupos, capturas, casos, borradores, respuestas de
  casos y propuestas exige una fila en `roles_funcionario` o `funcionarios` para la municipalidad.
  Las vistas del panel y de resultados son `security_invoker = true`, y `cola_moderacion` solo la
  lee `service_role`.
- **Cómo se escribe hoy**: el panel escribe con la credencial de la funcionaria (RLS) y después
  audita con `service_role` (`datos.auditar`, patrón de 004 y 005). Invitar, dar de baja y
  reiniciar el factor pasan por el puerto `IdentidadFuncionarios` y luego por `service_role`.
- **El cron tiene un solo disparo**: `/api/cron` cada `cron.intervalo_horas` (ADR 0009), con
  reserva por ventana.

---

## D-130 · El operador queda aislado por construcción, y una prueba barre todas las tablas

**Decisión**: el operador entra a la base como `authenticated`, con su propia credencial, como
las funcionarias. No tiene filas en `funcionarios` ni en `roles_funcionario`, y un disparador
impide que las tenga (D-132). Por eso ninguna política actual sobre contenido ciudadano lo deja
pasar, sin tocarlas. Se agregan tres cosas:

1. Las tablas que el operador necesita (D-131) llevan políticas nuevas, de solo lectura, que
   exigen `public.es_operador()`.
2. **Prueba de aislamiento** `tests/db/operador_aislamiento.test.sql`. Con la credencial de un
   operador activo, comprueba sobre cada tabla y vista con contenido de vecinos que `select`
   devuelve 0 filas y que `insert`, `update` y `delete` fallan o no afectan filas. Las tablas son
   `opiniones`, `huellas_opinion`, `grupos_sospechosos`, `capturas` (todas las no aprobadas),
   `casos`, `borradores_caso`, `respuestas_caso`, `cupos_caso`, `propuestas_punto`,
   `cupos_propuesta`, las vistas `v_panel_*` y `cola_moderacion`.
3. **Guardia contra regresiones** en la misma prueba: recorre `pg_policies` y falla si una
   política sobre esas tablas menciona `operadores` o `es_operador`. Una spec futura que abra un
   hueco rompe el CI.

**Por qué**: es FR-005 y SC-003 llevados a la base, y no solo a la pantalla. No reescribe ninguna
política existente, así que no hay riesgo de regresión en 003 a 008.

**Alternativas descartadas**:
- Un rol de base propio para el operador: `CREATE ROLE` está prohibido (V-1 de 008).
- Que el operador use `service_role` filtrado en el servidor: salta la RLS, y FR-005 exige la
  base.
- Políticas restrictivas `as restrictive` que nieguen al operador en cada tabla ciudadana: duplica
  la lógica en unas 15 tablas, y hoy la pertenencia ya lo niega. La guardia de `pg_policies`
  cubre el riesgo real, que es una política futura que lo deje pasar.

## D-131 · `es_operador()` sin recursión y sin `SECURITY DEFINER`

**Decisión**: una función `SECURITY INVOKER`, `stable`, con `search_path = ''`:

```text
es_operador() → boolean
  exists (select 1 from public.operadores o
           where o.id = (select auth.uid())
             and o.estado = 'activo'
             and o.factor_confirmado_en is not null)
```

La política `select` de `operadores` para `authenticated` es solo `id = (select auth.uid())`, sin
llamar a `es_operador()`. Así la función lee la fila propia y no hay recursión de RLS (la
recursión es la razón habitual para usar `SECURITY DEFINER`, que aquí no se usa). Las otras
tablas usan `(select public.es_operador())`, que PostgreSQL evalúa una vez por consulta.

Qué ve el operador (todo de solo lectura en la base; las escrituras de D-136 las hace el servidor
con `service_role`):

| Tabla | Política nueva de `authenticated` |
|---|---|
| `operadores` | la fila propia; la lista completa la lee el servidor con `service_role` tras comprobar la sesión |
| `auditoria_instalacion` | `es_operador()` |
| `auditoria` | `persona_id = auth.uid() and es_operador()`: solo sus propias acciones (FR-006) |
| `roles_funcionario` | `rol = 'administracion' and es_operador()` |
| `funcionarios` | si es administradora y `es_operador()`; sin datos de acceso, que viven en el esquema de identidad de la plataforma |
| `valores_parametro` | todas las filas (no son contenido ciudadano), y escritura del nivel `instalacion` (D-138) |
| `avisos_operador` | los propios |

**Por qué**: sin `SECURITY DEFINER`, la única forma de saber en la base quién es operador es leer
una tabla con los permisos de quien llama.

## D-132 · Operadores y funcionarias son conjuntos disjuntos

**Decisión**: hay disparadores `before insert or update of id` en `operadores`, `funcionarios` y
`roles_funcionario`. Fallan si el mismo `id` ya está en el otro conjunto. Son `SECURITY INVOKER`.
Las altas las hace `service_role`, que ve todas las filas, así que la comprobación es completa.

**Por qué**: si una cuenta fuera operador y funcionaria a la vez, heredaría las políticas de
funcionaria y leería contenido de vecinos, lo que rompe D-130.

## D-133 · Doble factor del operador: tres capas, porque la base no ve el `aal`

**Decisión**: como la base no ve el `aal` (ver Hechos), el doble factor se exige en tres capas.

1. **Identidad**: la cuenta del operador se crea con el segundo factor obligatorio. El primer
   ingreso pasa por `configurarFactor` (flujo de 004) y no hay sesión útil sin él. El botón de
   demostración nunca alcanza a un operador: entra con una cuenta fija de la municipalidad de
   demostración, y D-132 impide que esa cuenta sea operador.
2. **Servidor**: el middleware `sesionOperador` exige `sesion.segundoFactor && !sesion.demostracion`
   y una fila activa en `operadores`. Si falta algo, responde 401 o 403 antes de tocar datos. La
   excepción de demostración no tiene ningún camino hacia este rol (FR-001).
3. **Base**: `es_operador()` exige `factor_confirmado_en is not null`. El servidor lo escribe con
   `service_role` solo después de verificar el código TOTP y de que se guarden los códigos de
   recuperación. `reiniciar factor` lo pone en `null`. Mientras sea `null`, ninguna política de
   operador deja pasar nada, aunque la credencial sea válida.

**Lo que no cubre la base**: no puede atar la política a "esta sesión hizo el segundo paso". Eso
lo garantizan las capas 1 y 2. Queda en Complexity Tracking del plan.

**Alternativas descartadas**:
- `auth.jwt() ->> 'aal'`: el claim no existe en Amplify.
- Una tabla `sesiones_operador` con el `sid`: SQL no ve el `sid`.
- `SECURITY DEFINER` para consultar las sesiones de la identidad: prohibido.

## D-134 · El primer operador se crea con un comando que nunca ejecuta un agente

**Decisión**: `pnpm obravecina:instalar --correo <correo> --nombre <nombre>` llama a
`tools/instalacion/instalar.ts`.

- Usa el adaptador de identidad (`invitar`) y una conexión `service_role` que solo existe donde
  corre el comando: SigV4 de una identidad del proyecto en AWS, o la clave de servicio local.
- Si ya hay un operador activo, no crea nada y sale con código 3 y el mensaje "los operadores
  nuevos se invitan desde el panel de operación" (US1-4).
- Si no lo hay, crea la cuenta y la fila en `operadores`
  (`estado = 'invitado'`, `invitado_por = null`), escribe `operador.instalado` en
  `auditoria_instalacion` y muestra **una sola vez** el enlace de primer ingreso, del mismo tipo
  que el de recuperación de 004 y de vida corta. No lo guarda ni lo escribe en registros.
- `--reiniciar-factor <correo>` reinicia el factor del único operador cuando también perdió los
  códigos (Edge Case 1). Solo funciona si no hay otro operador activo, y queda en la auditoría
  con motivo `comando_instalacion`.
- Se suma a la lista de scripts que solo corre Marco del ADR 0006 y de `CLAUDE.md`
  (principio XII). Las pruebas lo ejecutan contra el stack local con un adaptador en memoria.
- La web no tiene ninguna ruta que cree un operador sin una sesión de operador (FR-002). Una
  prueba de contrato recorre el router y lo verifica.

## D-135 · Invitar y dar de baja operadores

**Decisión**: con una sesión de operador, `POST /v1/operacion/operadores` invita (D-134 sin el
comando), escribe `operador.invitado` y crea una fila en `avisos_operador` por cada otro operador
activo. El panel de operación muestra los avisos pendientes al entrar y los marca vistos
(FR-023, SC-008).

`DELETE /v1/operacion/operadores/{id}` da de baja. El disparador
`operadores_ultimo_activo` (`before update of estado`, `SECURITY INVOKER`) rechaza pasar a
`de_baja` al último activo con `check_violation`. El servidor lo traduce a 409 y lo audita
(FR-024). Esto vale también para `service_role`, porque los disparadores no se saltan.

## D-136 · Alta de una municipalidad y su primera administradora

**Decisión**: `POST /v1/operacion/municipalidades` con `{nombre, pais, demostracion}`.

- El servidor comprueba la sesión de operador y escribe con `service_role` en una sola función
  SQL `crear_municipalidad(nombre, pais, demostracion, operador)` (`SECURITY INVOKER`, llamada por
  `service_role`). La función inserta la municipalidad y, si es de demostración, llama a las
  semillas que ya usa `reiniciar_demostracion()`. También escribe `municipalidad.creada` en
  `auditoria_instalacion` y en `auditoria`.
- `municipalidades_una_demostracion`, el índice único que ya existe, rechaza la segunda
  municipalidad de demostración (US2-4) y el servidor responde 409.
- El disparador `municipalidades_demostracion_fija` (`before update of es_demostracion`) rechaza
  siempre el cambio de la marca, también a `service_role` (US2-5). Como la excepción deshace la
  transacción, el servidor escribe la entrada `municipalidad.marca_rechazada` en un segundo
  pedido.
- `POST /v1/operacion/municipalidades/{id}/administradoras` reutiliza el alta de 004
  (`IdentidadFuncionarios.invitar` + `funcionarios` + `roles_funcionario` con
  `rol = 'administracion'`). Solo se permite si la municipalidad no tiene ninguna administradora
  activa. Si ya tiene, la invita ella desde el panel municipal.

**Por qué con `service_role`**: el alta toca la identidad, las semillas y dos auditorías, y la
Data API no abre transacciones de varios pedidos. Es el mismo patrón que la invitación de
funcionarias en 004. El permiso se comprueba en el servidor y la marca de demostración la
protege la base.

## D-137 · Reinicio del doble factor de la última administradora

**Decisión**: `POST /v1/operacion/municipalidades/{id}/administradoras/{fid}/reinicio-factor` con
`{motivo, canal}`. `canal` es uno de `telefono_institucional`, `presencial` u `oficio`, y `motivo`
tiene de 10 a 280 caracteres.

- El servidor llama a `contar_administradoras_activas(municipalidad)` (SQL, `SECURITY INVOKER`).
  Si hay más de una, responde 409 `otra_administradora` (US4-2).
- Si hay una sola, llama a `IdentidadFuncionarios.reiniciarSegundoFactor` (cierra sus sesiones)
  y audita en `auditoria_instalacion` y en `auditoria`, con motivo y canal (FR-004).
- No existe ningún enlace por correo para esto. La administradora configura el factor de nuevo en
  su siguiente ingreso con el flujo de 004.

## D-138 · `valores_parametro` se amplía sin romper 005

**Decisión**: una migración aditiva.

- Quita los `check` de 005 (`nivel = 'obra'`, `clave = 'obra.puntos_max_activos'`,
  `obra_id is not null`, `punto_id is null`). Quitar un `check` solo amplía lo aceptado, y el
  código de 005 sigue escribiendo filas válidas.
- Nuevos `check`:
  - `nivel in ('instalacion', 'municipalidad', 'obra', 'punto')`;
  - forma por nivel: la instalación sin ids; la municipalidad con `municipalidad_id`; la obra con
    `municipalidad_id` y `obra_id`; el punto con `municipalidad_id` y `punto_id`, y `obra_id` nulo;
  - `clave references parametros_defecto (clave)`.
- `municipalidad_id` pasa a admitir nulos (solo el nivel instalación).
- **Unicidad**: se mantiene `unique (nivel, obra_id, clave)`, que usa el `onConflict` de 005. Para
  los demás niveles hay índices únicos parciales: `(clave) where nivel = 'instalacion'`,
  `(municipalidad_id, clave) where nivel = 'municipalidad'` y `(punto_id, clave) where
  nivel = 'punto'`. Como las filas de punto llevan `obra_id` nulo, no chocan con la restricción
  de 005.
- **Rango estrechado**: columnas `rango_min` y `rango_max` (`numeric`, nulas). Son el rango que
  ese nivel deja a los de abajo (FR-009).
- **Lectura**: `anon` lee solo las columnas de valor, con `grant select (id, nivel,
  municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max)` y una política de
  `select` sobre las filas activas. Tiene que poder leerlas, porque `parametro_vigente` es
  `SECURITY INVOKER` y la llaman vistas públicas como `v_resultado_*` con
  `opinion.minimo_publicar`. Sin el valor municipal, la página pública usaría el defecto (10)
  aunque la municipalidad haya subido el mínimo, lo que debilitaría el principio V.
  `cambiado_por` y `cambiado_en` no se conceden a `anon`.
- `authenticated` lee las filas de instalación y las de su municipalidad (FR-014); el operador lee
  todas (D-131).
- **Escritura** con la credencial, como en 005:
  - administración de la municipalidad: niveles municipalidad, obra y punto de su municipalidad
    (FR-013);
  - operador: nivel instalación;
  - nadie más.
  - `delete` (volver al valor heredado) con las mismas reglas.
  - La sesión de demostración escribe solo en su municipalidad, porque su `roles_funcionario` es
    de esa municipalidad.

**Por qué no hay una tabla de valores públicos aparte**: dos tablas tendrían que mantenerse
iguales, y los permisos por columna ya separan el quién y el cuándo.

## D-139 · Resolver el valor vigente: ajustar al rango, no ignorar

**Decisión**: el valor vigente se resuelve de arriba abajo, código → país → instalación →
municipalidad → obra → punto. En cada nivel:

1. El rango que llega es la intersección del rango del catálogo con los `rango_min` y `rango_max`
   de los niveles de arriba.
2. Si el nivel fijó un valor, ese valor se **ajusta** al rango que llega. Si es de privacidad,
   además se ajusta al valor vigente de arriba: `solo_bajar` se queda en `min(propio, arriba)` y
   `solo_subir` en `max(propio, arriba)`.
3. El resultado es el vigente para el nivel siguiente.

Es lo que piden FR-009 ("pasa al límite más cercano") y el Edge Case de privacidad ("pasan al
nuevo valor"). Hoy `valorVigente` **ignora** un valor inválido. Con este cambio lo **ajusta**. El
resultado es igual en todos los datos que existen, porque solo hay valores de obra validados por
el disparador. Esto se verifica con pruebas.

- **Dominio**: `resolverParametro(clave, valoresPorNivel)` en `packages/domain` devuelve
  `{vigente, origen, rangoParaNivel(n), ajustado}`. `valorVigente` y `numeroVigente` conservan su
  firma y llaman a `resolverParametro`.
- **SQL**: `parametro_vigente` (misma firma, `stable`, `SECURITY INVOKER`) hace el mismo cálculo
  leyendo `parametros_defecto`, `valores_pais` y `valores_parametro`. La función nueva
  `parametro_resuelto(clave, nivel, municipalidad, obra, punto)` devuelve también el origen y el
  rango, para la pantalla.
- **Las dos implementaciones se prueban con los mismos vectores**:
  [contracts/vectores-herencia.json](./contracts/vectores-herencia.json) lo leen Vitest y el
  generador de pgTAP. Si el dominio y la base no coinciden, el CI falla (FR-022, SC-002).
- **Ajustar al leer, no reescribir filas**: cuando un nivel de arriba estrecha el rango, nadie
  tiene que actualizar las filas de abajo, que pueden ser de otra municipalidad y que la RLS del
  operador no deja tocar. La resolución ya devuelve el valor ajustado. El servidor (con
  `service_role`) solo escribe una entrada `configuracion.ajustada` en la auditoría de cada
  municipalidad afectada y muestra el aviso en su pantalla (FR-009).

**Alternativa descartada**: un disparador que reescriba las filas de abajo. Correría con los
permisos del operador, que no puede escribir en municipalidades, y no puede ser
`SECURITY DEFINER`.

## D-140 · El disparador valida cada escritura contra el nivel de arriba

**Decisión**: `validar_valor_parametro()` se reescribe (`create or replace`, misma firma de
disparador, `SECURITY INVOKER`). Comprueba:

- el tipo, el rango del catálogo y la lista de permitidos;
- `cambia_desde`: un nivel más bajo que el permitido falla, y `solo_codigo` falla siempre;
- el rango que llega del nivel de arriba (D-139);
- el sentido de privacidad frente al vigente de arriba;
- que `rango_min ≤ valor ≤ rango_max` y que ese rango esté dentro del que llega;
- el caso de 005: `obra.puntos_max_activos` no puede quedar por debajo de los puntos activos.

Los mensajes llevan un prefijo estable (`fuera_de_rango`, `menos_privado`,
`nivel_no_autorizado`, `solo_codigo`, `maximo_bajo_activos`). El adaptador lo traduce a los
problemas RFC 9457 de la API. Una prueba fija que siga funcionando el texto que hoy reconoce
`cambiarMaximoPuntos`.

El servidor valida antes con el dominio (`validarValor`) y responde 422 con el rango permitido
(US5-3). El disparador es la segunda línea, para una credencial que llegue directo a la Data API.

## D-141 · Perfiles de país: archivos JSON generados a una tabla

**Decisión**:

- `config/paises/<código ISO 3166-1 alfa-2 en minúsculas>.json`, validado con
  [contracts/perfil-pais.schema.json](./contracts/perfil-pais.schema.json) (JSON Schema 2020-12;
  `ajv` ya está instalado). MVP: `pe.json` (FR-017).
- `validarPerfilPais(perfil, catalogo, detectores)` en `packages/domain` comprueba lo que el
  esquema no puede comprobar:
  - cada clave de `parametros` existe y no es `solo_codigo`;
  - el nivel `pais` está permitido para esa clave;
  - el valor está dentro del rango del código y, si es de privacidad, solo va hacia más
    privacidad;
  - el detector de placas nombrado existe y su `sha256` coincide con el manifiesto de
    `tools/modelos/obtener.ts` (Edge Case: detector no vigente).
- `pnpm paises:validar` corre en el CI y en `pnpm test` (FR-016).
- `tools/parametros/generar-migracion.ts` se extiende para generar también la migración de
  `paises` (perfil sin los parámetros) y de `valores_pais` (`pais`, `clave`, `valor`,
  `rango_min`, `rango_max`), con `insert ... on conflict`. El CI corre `--check`. Así un país
  nuevo es un archivo JSON, sus textos y una migración generada, sin cambiar el código (SC-006). La
  prueba usa un perfil de demostración `zz.json` que solo existe en `tests/`.
- `municipalidades.pais text not null default 'pe' references paises (codigo)`. El valor por
  defecto deja funcionando las filas y el código anteriores.
- La zona horaria de la semana (`semana-lima.ts`, 008 D-129) pasa a leer `zonaHoraria` del perfil.
  El valor sigue siendo el mismo para Perú.

**Alternativa descartada**: leer el JSON en tiempo de ejecución desde el servidor. Las políticas y
`parametro_vigente` necesitan los valores del país dentro de la base.

## D-142 · Reconciliar el inventario con el catálogo

**Decisión**: el catálogo manda en los valores que ya están en producción.

- El inventario de la spec suma las 9 claves que agregaron 005 a 007 y corrige
  `propuesta.atrasada_dias` a 7 días (3–14), según 005 D-70. Es una tarea de documentación de
  esta 009, que no cambia ningún comportamiento.
- Entran al catálogo:
  - `fotos.aprobadas_tras_cierre_dias`: 1825 días, rango 365–1825, municipalidad, solo bajar;
  - `punto.nombre_max_caracteres`: 60, rango 30–80, solo código. Reemplaza a
    `NOMBRE_PUNTO_MAX_CARACTERES`, y el `check` de `puntos_foto` se queda en 60.
- La migración generada pasa a ser `20261219007000_parametros_configuracion.sql`.
- **SC-001 y FR-018**: `tools/parametros/buscar-numeros.ts` recorre `specs/00[1-8]*/spec.md` y
  falla si un número de comportamiento del inventario aparece sin su clave. Las ocurrencias
  permitidas se anotan explícitamente, como los ejemplos de la clarificación. Corre en el CI.
- `TAMANO_TRAMO_CSV` (100) y `TAMANO_LOTE_ENVIOS` (25) quedan fuera del catálogo, como constantes
  internas de protocolo (Assumptions de la spec).

## D-143 · Conservación de fotos: una tarea de cron y `obras.terminada_en`

**Decisión**:

- `obras.terminada_en timestamptz` (nula). El disparador `obras_marcar_terminada`
  (`SECURITY INVOKER`) la pone en `now()` cuando `estado` pasa a `terminada`, la vuelve a `null`
  si la obra se reabre (el plazo se suspende) y la renueva en el siguiente cierre. Así lo hacen la
  API (008), el CSV y el panel por igual.
- La tarea nueva del cron `fotos_conservacion`, con reserva por ventana como las demás, corre con
  `service_role`:
  1. Busca las capturas `en_cuarentena` con `enviada_en + fotos.cuarentena_max_dias ≤ ahora`,
     usando el valor vigente de su municipalidad.
  2. Busca las capturas `aprobada` de obras con `terminada_en + fotos.aprobadas_tras_cierre_dias ≤
     ahora`.
  3. Por cada captura, en este orden: sus `versiones_reducidas` (objetos y filas), el objeto
     original (`AlmacenFotos.borrar`) y la fila. Si se cae a la mitad, la siguiente corrida
     termina, porque cada paso es idempotente.
  4. Escribe una entrada por obra y por plazo en `auditoria` (`fotos.borradas_por_plazo`, con
     `cantidad`, `obra` y `plazo`, sin las fotos; FR-020) y una fila en `borrados_por_plazo`
     (`obra_id`, `plazo`, `cantidad`, `ejecutado_en`).
  5. Marca la instantánea pública para regenerarla (007).
- El time-lapse (007) lee `borrados_por_plazo` y muestra "N fotos borradas por plazo de
  conservación" (US7-2).
- Las fotos rechazadas ya se borran al rechazarlas (004 D-52). Esta spec solo lo cubre con una
  prueba que cita FR-019.
- Precisión: con el cron cada 6 horas, una foto se borra como mucho
  `cron.intervalo_horas` después de vencer. La pantalla "Por vencer" muestra la fecha de vence. La
  prueba con el reloj adelantado (SC-007) llama a la tarea directamente.
- **"Por vencer"**: `v_panel_cola_fotos` gana dos columnas al final, `vence_en` y `por_vencer`
  (cuando faltan `fotos.aviso_por_vencer_dias` o menos). La cola las ordena primero (US7-4). Que
  las columnas vayan al final mantiene compatible la vista con `create or replace view`.

## D-144 · Pantalla de configuración compartida

**Decisión**: un solo componente, `apps/web/src/configuracion/PantallaConfiguracion.tsx`. Lo
usan el panel municipal (niveles municipalidad, obra y punto) y el panel de operación (nivel
instalación). Lo alimenta `GET /v1/panel/configuracion` o `GET /v1/operacion/configuracion`
([contracts/configuracion.openapi.yaml](./contracts/configuracion.openapi.yaml)). Por cada
parámetro muestra:

- el valor vigente, con su origen;
- el rango para ese nivel;
- la explicación, con la clave `parametros.<clave>` del catálogo de mensajes;
- si la sesión puede cambiarlo;
- los botones "Guardar" y "Volver al valor heredado";
- el aviso de ajuste si un nivel de arriba lo movió.

Agrupa por prefijo de clave (`captura`, `opinion`, …) con un buscador, para cumplir SC-005 (menos
de 1 minuto). Los roles sin permiso ven todo en solo lectura (US5-6). La guardia de textos fijos
(`obravecina/sin-textos-fijos`) se aplica igual.

## D-145 · La configuración de demostración vuelve a su estado al reiniciar

**Decisión**: una nueva versión de `reiniciar_demostracion()` (como en 005 a 008) borra los
`valores_parametro` de la municipalidad de demostración, de sus obras y de sus puntos, y vuelve a
sembrar los valores de demostración, hoy solo el de 005. Nunca toca los niveles instalación ni
país (Edge Case: reinicio de demostración).

## D-146 · Puertos y adaptadores

**Decisión**:

- `packages/ports`:
  - `RepositorioOperacion`: operadores, avisos, municipalidades (alta y lectura), administradoras,
    auditoría de la instalación;
  - `RepositorioConfiguracion`: leer los valores resueltos por nivel, fijar, volver al heredado y
    listar los afectados por un estrechamiento;
  - `RepositorioConservacion`: vencidas y registrar el borrado;
  - `IdentidadFuncionarios` se reutiliza para las cuentas de operador (`invitar`,
    `reiniciarSegundoFactor`, `darDeBaja`, `configurarFactor`). La cuenta es la misma clase de
    objeto en la identidad, y el rol se decide en la base.
- Adaptadores:
  - memoria en `adapters-local/memoria-operacion.ts`, para las pruebas y el contrato;
  - PostgREST en `adapters-local/postgrest.ts`, para Docker y GCP;
  - Data API en `adapters-aws/backend.ts`, para Amplify;
  - las mismas pruebas de contrato para los tres.
- `packages/domain/configuracion/`: `resolver.ts`, `perfil-pais.ts`, `conservacion.ts`
  (vencimientos y "por vencer") y `operacion.ts` (reglas de último operador y última
  administradora, validación de motivo y canal). Todo es puro, sin nube (principio VI).

---

## Verificaciones de arranque (bloquean la parte de AWS)

| # | Qué se verifica | Cómo | Si falla |
|---|---|---|---|
| **V-2** | En el backend desplegado de Amplify, `IdentidadAmplify.sesion()` devuelve `segundoFactor = true` para una sesión que hizo TOTP. El adaptador lo deduce de `aal` y `amr` del `access_token`, que según `backend-auth-keys.md` no son claims del JWT de Amplify | Prueba de contrato `identidad.contrato.test.ts` contra el stack local de Amplify y luego, **(Marco)**, contra un preview: entrar con TOTP y leer `sesion()` | Si da `false`: el adaptador debe leer el segundo factor de otra fuente de Better Auth (la sesión creada tras `twoFactor.verifyTotp`, o `user.twoFactorEnabled` + sesión emitida). Afecta también a 004, así que se escala antes de US1 |
| **V-3** | `aws amplifygen3 local db lint` y `migration apply` aceptan sobre `valores_parametro`: `drop constraint`, `alter column ... drop not null`, índices únicos parciales y `grant select (columnas)`. Y la Data API como `anon` respeta los permisos por columna (`select=valor` funciona, `select=*` da 401/42501 sin filtrar datos) | Stack local de Amplify + prueba `adapters-aws/configuracion.test.ts` | Si el lint rechaza los permisos por columna: vista `v_valores_parametro_publicos` (`security_invoker`, sin `cambiado_por`) y `revoke select` de la tabla a `anon` |
| **V-4** | El comando de instalación puede usar la API de administración de identidad y `service_role` en un backend desplegado, con una identidad del proyecto que tenga `amplifygen3:Connect` | Stack local (cualquier SigV4 vale) y, **(Marco)**, contra el preview | Documentar en el quickstart los permisos que necesita; el comando sigue siendo solo de Marco |

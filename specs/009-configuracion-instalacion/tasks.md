---
description: "Lista de tareas de la configuración y operación de la instalación"
---

# Tasks: Configuración y operación de la instalación

**Input**: Documentos de diseño en `specs/009-configuracion-instalacion/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md)
(D-130 a D-146 y V-2 a V-4), [data-model.md](./data-model.md),
[contracts/operacion.openapi.yaml](./contracts/operacion.openapi.yaml),
[contracts/configuracion.openapi.yaml](./contracts/configuracion.openapi.yaml),
[contracts/perfil-pais.schema.json](./contracts/perfil-pais.schema.json),
[contracts/vectores-herencia.json](./contracts/vectores-herencia.json),
[contracts/comando-instalacion.md](./contracts/comando-instalacion.md),
[contracts/pantallas.md](./contracts/pantallas.md), [quickstart.md](./quickstart.md). Requiere la
001 a la 008 ya unidas a `main`.

**Tests**: la herencia, los rangos, el sentido de privacidad, los permisos del operador, el último
operador, la marca de demostración y la conservación de fotos son críticos (principio VIII,
FR-022). Sus pruebas van primero y deben fallar. Cada FR-001 a FR-024 y SC-001 a SC-008 tiene al
menos una prueba con su ID en el nombre. SC-005 (encontrar y cambiar un parámetro en menos de 1
minuto) se anota a mano en Polish. Tipos de prueba:

- pgTAP en `tests/db`;
- Vitest para el dominio, con [contracts/vectores-herencia.json](./contracts/vectores-herencia.json);
- contrato de adaptadores (memoria, PostgREST, Data API) y de rutas;
- Testing Library para las pantallas.
- **Sin E2E de UI.**

**Organization**:

- Fase 1: setup y verificaciones previas V-2 y V-3 en local.
- Fase 2: fundacional, con las migraciones `20261219007000` a `20261219007600`, el dominio puro,
  los puertos, los adaptadores y el servidor base.
- Fases 3 a 9: una por historia, de US1 a US7, en el orden de la spec. Las P1 son US1, US2, US3 y
  US5; las P2 son US4, US6 y US7.
- Cierra la fase de Polish y build-log.

Cada fase es un lote que se puede implementar y revisar por separado.

## Format: `[ID] [P?] [Story] Descripción`

- **[P]**: puede correr en paralelo (archivos distintos, sin dependencias pendientes).
- **[Story]**: historia de la especificación (US1 a US7).
- **[AWS]**: depende del resultado de V-2 o V-3 (T002 a T005).
- **(Marco)**: verificación manual que hace Marco antes de unir el PR. El agente no despliega.

## Reglas para quien implemente

- **Hexagonal** (principio VI):
  - `packages/domain` es puro: sin SDK de nube, `fetch`, `node:*`, React ni nada de `apps/web`.
  - Los SDK de nube (`@aws-amplifygen3/*`) van solo en `packages/adapters-aws`.
  - GCP reutiliza el adaptador PostgREST de `packages/adapters-local`.
  - `tools/` puede usar `node:*`.
- **Migraciones**:
  - Son siete, nuevas y aditivas, con el prefijo fijo `20261219007000` a `20261219007600`, en ese
    orden (data-model.md «Migraciones»).
  - **No** se usa `local migration create`, y no se edita una migración aplicada.
  - **Cero `SECURITY DEFINER` y cero `CREATE ROLE`**.
  - Llevan `set search_path = ''` y `(select auth.uid())`.
  - Una política por operación y rol (`anon` y `authenticated`). Las prohibidas usan
    `(select auth.uid()) is not null and false`. Después, `revoke all` y `grant` mínimos, por
    columna donde lo diga data-model.md.
  - Quitar un `check` o un `not null` solo para ampliar lo aceptado (principio XI).
- **Operador** (D-130 a D-133):
  - Nunca se toca una política ciudadana existente para "negar" al operador: queda aislado
    porque no tiene filas de pertenencia.
  - `es_operador()` se llama siempre como `(select public.es_operador())`.
  - Ninguna política de `operadores` llama a `es_operador()`, para evitar la recursión.
- **Escrituras con `service_role`**: solo las de D-136, D-137, D-143 y la auditoría, siempre
  después de comprobar la sesión en el servidor. La configuración se escribe con la credencial de
  la persona (D-138).
- **Parámetros**: los números salen del catálogo (`numeroVigente` o `resolverParametro`), nunca de
  literales (principio XIII). `TAMANO_TRAMO_CSV` y `TAMANO_LOTE_ENVIOS` quedan como constantes
  (Assumptions de la spec).
- **Cron**: hay una tarea nueva, `fotos_conservacion` (minúsculas,
  `^[a-z][a-z0-9_]{0,62}$`), idempotente, sin workflow nuevo (ADR 0009).
- **Textos**:
  - todo texto de `apps/web` va en `apps/web/src/i18n/es.ts` y `en.ts`
    (`obravecina/sin-textos-fijos`);
  - los problemas de la API van en `server/src/i18n/{es,en}.ts`;
  - el comando de instalación también usa es/en según `LANG`.
- **Solo demo** (principio X): correos `*@demo.example`, "Municipalidad Demo Norte", el perfil de
  prueba `tests/paises/zz.json`.
- **Comando de instalación**: el agente lo **escribe y lo prueba** contra el stack local o con
  adaptadores en memoria, pero **nunca lo ejecuta** contra un backend desplegado (principio XII).
- **Git**:
  - autor `mbejar <23174416+mbejar@users.noreply.github.com>`, sin `Co-authored-by`;
  - sin push a `main` ni despliegues;
  - no correr `scripts/desplegar-preview.sh` ni los demás scripts exclusivos de Marco (ADR 0006).
- **Gate de cierre de fase**: `pnpm lint && pnpm typecheck && pnpm test`. Si se tocaron
  migraciones, también `pnpm test:db` y `aws amplifygen3 local db lint`.

---

## Phase 1: Setup y verificaciones previas

**Propósito**: confirmar en el stack local las dos suposiciones de plataforma de las que depende el
diseño, antes de escribir migraciones.

- [x] T001 Crear `specs/009-configuracion-instalacion/checklists/verificaciones.md`, con una sección por verificación (V-2, V-3 y V-4) y, en cada una, comando, salida resumida, resultado y fecha. Las secciones de preview quedan marcadas «(Marco) pendiente».
- [x] T002 [AWS] Verificación **V-2 en local** (research.md V-2, quickstart 0.1). Escribir `packages/adapters-aws/src/identidad.segundo-factor.contrato.test.ts`, que se activa con `OBRAVECINA_CONTRATO_AWS=1` y se suma al script `test:contrato:aws` de `package.json`. Contra el stack local de Amplify, la prueba: crea una cuenta de demostración, activa TOTP con `configurarFactor`, entra con contraseña y código TOTP, y comprueba que `IdentidadAmplify.sesion()` devuelve `segundoFactor === true` y `demostracion === false`. También comprueba que una cuenta sin factor devuelve `segundoFactor === false`. Anotar en `checklists/verificaciones.md` los claims que trae el `access_token`.
- [x] T003 [AWS] 🛑 **PUNTO DE PARADA V-2**: si T002 da `segundoFactor === false` con TOTP, **detener** las tareas [AWS] de US1 a US4 y escalar a Marco con el resultado exacto. No buscar atajos (marcar `segundoFactor` en el servidor sin una fuente verificable). La corrección propuesta queda anotada en `checklists/verificaciones.md`: leer el segundo factor de la sesión de Better Auth emitida después de `twoFactor.verifyTotp`, o de `user.twoFactorEnabled` + sesión emitida. Esa corrección es otra tarea que Marco aprueba, porque también afecta a 004. Docker, GCP y las demás tareas siguen.
- [x] T004 [AWS] Verificación **V-3 en local** (research.md V-3, quickstart 0.3–0.4):
  - Escribir `tests/verificaciones/v3-valores-parametro.sql`, un borrador que **no** va en `migrations/`, con los cambios de D-138 sobre `valores_parametro`: `drop constraint`, `alter column municipalidad_id drop not null`, índices únicos parciales y `grant select (id, nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max)` a `anon`, más su política de `select`.
  - Aplicarlo a la base del stack local de Amplify y correr `aws amplifygen3 local db lint`.
  - Escribir `packages/adapters-aws/src/configuracion.v3.contrato.test.ts` (con `OBRAVECINA_CONTRATO_AWS=1`): como `anon` por la Data API, `select=valor,clave` funciona; `select=cambiado_por` falla con 401 o 42501; `select=*` no devuelve `cambiado_por`.
  - El `upsert` con `onConflict: 'nivel,obra_id,clave'` de 005 sigue funcionando.
  - Reiniciar el stack local a las migraciones del repositorio y anotar todo en `checklists/verificaciones.md`. Si el lint solo lee `migrations/`, se anota y se repite en T034.
- [x] T005 [AWS] 🛑 **PUNTO DE DECISIÓN V-3**: si el lint o la Data API rechazan los permisos por columna, aplicar el plan B de research.md V-3 antes de T031: la vista `v_valores_parametro_publicos` (`security_invoker`, sin `cambiado_por` ni `cambiado_en`) y `revoke select` de la tabla a `anon`. Actualizar `data-model.md` «Valor configurado» y research.md D-138 con una nota «revisada tras V-3». Si pasa, anotarlo y seguir.
- [ ] T006 (Marco) **V-2 en preview**, antes de unir el PR de US1: correr T002 contra un preview desplegado por Marco y anotar el resultado en `checklists/verificaciones.md` (quickstart 0.2).
- [ ] T007 (Marco) **V-4 en preview**, antes de unir el PR de US1: correr `pnpm obravecina:instalar` contra el preview con una identidad del proyecto que tenga `amplifygen3:Connect`, comprobar la idempotencia (código 3 en la segunda corrida) y anotar en `checklists/verificaciones.md` los permisos que necesitó (quickstart 0.5).

**Checkpoint**: V-2 y V-3 resueltas en local (o escaladas); el diseño de `valores_parametro` confirmado o revisado.

---

## Phase 2: Fundacional (bloquea todas las historias)

**Propósito**: catálogo, migraciones, dominio puro, puertos, adaptadores y servidor base.

### 2.1 Catálogo e inventario

- [x] T008 Agregar a `packages/domain/src/configuracion/catalogo.test.ts` las pruebas de las dos claves nuevas de research.md D-142 (`data-model.md` «Parámetro»): `fotos.aprobadas_tras_cierre_dias` (entero, `dias`, 1825, 365–1825, municipalidad, `solo_bajar`) y `punto.nombre_max_caracteres` (entero, `caracteres`, 60, 30–80, `solo_codigo`). Deben fallar.
- [x] T009 Agregar las dos claves a `packages/domain/src/configuracion/catalogo.ts`. Reemplazar `NOMBRE_PUNTO_MAX_CARACTERES` de `packages/domain/src/propuestas.ts` por `numeroVigente('punto.nombre_max_caracteres')`, y sus usos en `apps/web/src/panel/Propuestas.tsx` y en las pruebas. El `check` de `puntos_foto.nombre_publico` sigue en 60. Hace pasar T008.
- [x] T010 [P] Agregar a `apps/web/src/i18n/es.ts` y `en.ts` las explicaciones `parametros.<clave>` de las dos claves nuevas (la prueba `apps/web/src/i18n/parametros.test.ts` exige las dos lenguas).
- [x] T011 Alinear el inventario de `specs/009-configuracion-instalacion/spec.md` con el catálogo (research.md D-142):
  - sumar las filas de `propuesta.cupo_retencion_semanas`, `propuesta.codigo_consulta_dias`, `caso.retencion_dias`, `caso.respuesta_objetivo_dias`, `publica.racha_min_semanas`, `publica.reducidas_por_corrida`, `publica.reducida_ancho_px`, `publica.ampliada_ancho_px` y `publica.webp_calidad`, con su origen (005 a 007 research);
  - corregir `propuesta.atrasada_dias` a 7 días (3–14, citando 005 D-70).
  - Simplificar `tests/parametros/inventario.test.ts`: compara **todo** el catálogo con la tabla de la spec (defecto, rango, nivel y privacidad) y quita las tablas auxiliares `INVENTARIO_005` a `INVENTARIO_008` y las listas `CLAVES_*_009`. La prueba cita FR-018.
- [x] T012 Cambiar `ARCHIVOS.migracion` de `tools/parametros/generar-migracion.ts` a `migrations/20261219007000_parametros_configuracion.sql` y correr `pnpm parametros:generar`, que crea la migración (1 de 7) y actualiza `tests/db/parametros_defecto.test.sql`. `--check` debe quedar en verde.

### 2.2 Perfil de país y generadores (pruebas primero)

- [x] T013 [P] Escribir `packages/domain/src/configuracion/perfil-pais.test.ts` (D-141; FR-015, FR-016, FR-017). `validarPerfilPais(perfil, catalogo, detectores)` acepta `pe` y rechaza:
  - una clave que no existe;
  - una clave `solo_codigo`;
  - un nivel `pais` no permitido (clave con `cambiaDesde` más alto que país);
  - un valor fuera del rango del código;
  - un valor hacia menos privacidad;
  - un `rangoAbajo` fuera del rango;
  - un detector inexistente o con `sha256` distinto del manifiesto;
  - un `codigo` que no coincide con el nombre del archivo.

  Cada rechazo con su motivo.
- [x] T014 Crear `packages/domain/src/configuracion/perfil-pais.ts` (tipo `PerfilPais` según `contracts/perfil-pais.schema.json` y `validarPerfilPais`) y exportarlo desde `packages/domain/src/configuracion/index.ts`. Hace pasar T013.
- [x] T015 Crear `config/paises/pe.json` (FR-017; `data-model.md` «País», campos `paises.ley_datos`, `paises.politica_url`, `paises.emergencias`, `paises.identificador_obra`, `paises.zona_horaria`, `paises.idioma` y `paises.detector_placas`): `Ley 29733` y su enlace a la política, emergencias 105, 116 y 106 con claves `paises.pe.emergencias.*`, `CUI` con el patrón de 008 (`^[0-9]{7}$`), `America/Lima`, `es`, el detector de placas vigente de 002 con su `sha256` de `tools/modelos/obtener.ts`, y `parametros` vacío salvo que algún valor del país ya exista. Agregar las claves `paises.pe.emergencias.*` a `apps/web/src/i18n/es.ts` y `en.ts`.
- [x] T016 Crear `tools/paises/validar.ts` (Ajv 2020 con `contracts/perfil-pais.schema.json`, copiado a `config/paises/perfil-pais.schema.json`, más `validarPerfilPais`) y el script `paises:validar` en `package.json`. Agregar el paso al job de lint de `.github/workflows/ci.yml`. Escribir `tools/paises/validar.test.ts`, que pasa con `pe.json` y falla con perfiles rotos en memoria (FR-016).
- [x] T017 Extender `tools/parametros/generar-migracion.ts` para generar también `migrations/20261219007100_paises.sql` (migración 2 de 7, D-141):
  - tablas `paises` y `valores_pais`, con los campos de `data-model.md` «País» y «Valor del país» (`valores_pais.pais`, `valores_pais.clave`, `valores_pais.valor`, `valores_pais.rango_min` y `valores_pais.rango_max`);
  - RLS de solo lectura para `anon` y `authenticated`, sin escritura por la Data API;
  - `insert ... on conflict` desde `config/paises/*.json`;
  - `alter table municipalidades add column pais text not null default 'pe' references paises (codigo)` (`data-model.md` `municipalidades.pais`).

  Generar también `tests/db/paises.test.sql`, que comprueba que la base coincide con los JSON. `--check` cubre los archivos nuevos.
- [x] T018 Escribir `tools/parametros/generar-pruebas-herencia.ts` y su script `parametros:herencia` (con `--check`). Lee `contracts/vectores-herencia.json` y genera `tests/db/parametros_herencia.test.sql`: por cada vector, siembra los niveles en `valores_pais` y `valores_parametro` dentro de una transacción y comprueba `parametro_vigente` y `parametro_resuelto` (vigente, origen y ajustado). Generar el archivo (falla hasta T031). Sumar `--check` al CI junto al de parámetros.

### 2.3 Pruebas de base primero (deben fallar)

- [x] T019 [P] Escribir `tests/db/operadores.test.sql` (pgTAP; FR-001, FR-023, FR-024, SC-008; D-131, D-132, D-135). Comprueba:
  - las restricciones de `data-model.md` `operadores.id`, `operadores.correo` (único en minúsculas), `operadores.nombre`, `operadores.estado`, `operadores.factor_confirmado_en` y `operadores.invitado_por`;
  - que `authenticated` solo ve su propia fila y no escribe; `anon` no tiene nada;
  - `es_operador()`: verdadero solo con `estado = 'activo'` y `factor_confirmado_en` no nulo; falso para una funcionaria, un invitado, uno sin factor y uno de baja;
  - `operadores_ultimo_activo`: rechaza dar de baja al último activo, también como `service_role`;
  - `operadores_disjuntos` y sus pares en `funcionarios` y `roles_funcionario`: rechazan un `id` compartido en los dos sentidos;
  - `avisos_operador` (`data-model.md` `avisos_operador.destinatario_id`, `avisos_operador.visto_en`): el destinatario lee y marca visto solo lo suyo, y solo de `null` a una fecha;
  - `auditoria_instalacion` (`data-model.md` `auditoria_instalacion.accion`, `auditoria_instalacion.motivo`, `auditoria_instalacion.canal_verificacion` y `auditoria_instalacion.anonimizar_en`): solo se agrega, el operador la lee y la funcionaria no.
- [x] T020 [P] Escribir `tests/db/operador_aislamiento.test.sql` (pgTAP; FR-005, SC-003; D-130). Con los claims de un operador activo con factor y datos de demostración en dos municipalidades:
  - en `opiniones`, `huellas_opinion`, `grupos_sospechosos`, `capturas`, `casos`, `borradores_caso`, `respuestas_caso`, `cupos_caso`, `propuestas_punto`, `cupos_propuesta` y en cada vista `v_panel_*` y `cola_moderacion`: `select` devuelve 0 filas o falla por permisos, e `insert`, `update` y `delete` fallan o afectan 0 filas;
  - **guardia**: una consulta a `pg_policies` sobre esas tablas falla si alguna política menciona `operadores` o `es_operador`;
  - lo que sí ve: `municipalidades`, `auditoria_instalacion`, sus propias entradas de `auditoria`, las administradoras por `v_operacion_administradoras` (`data-model.md` «Lecturas del operador») y `valores_parametro`.
- [x] T021 [P] Escribir `tests/db/municipalidades_demostracion.test.sql` (pgTAP; FR-003; D-136). Comprueba:
  - `municipalidades_demostracion_fija` rechaza cambiar `data-model.md` `municipalidades.es_demostracion` en los dos sentidos, también como `service_role`;
  - una segunda municipalidad de demostración falla (índice existente);
  - `crear_municipalidad(nombre, pais, demostracion, operador)` crea, siembra la demostración solo si se pide y escribe `municipalidad.creada` en `auditoria_instalacion` y en `auditoria`;
  - `municipalidades.pais` toma el valor `'pe'` por defecto en filas viejas y rechaza un país inexistente;
  - `contar_administradoras_activas` cuenta solo `rol = 'administracion'` con `estado = 'activo'`;
  - `auditoria.elemento_tipo` acepta `municipalidad`.
- [x] T022 [P] Escribir `tests/db/valores_parametro_niveles.test.sql` (pgTAP; FR-009 a FR-014; D-138, D-140). Comprueba:
  - la forma por nivel (`data-model.md` `valores_parametro.nivel`, `valores_parametro.municipalidad_id`, `valores_parametro.obra_id`, `valores_parametro.punto_id`): instalación sin ids, punto sin `obra_id`, etc.;
  - la FK `valores_parametro.clave`;
  - los índices únicos parciales;
  - **compatibilidad con 005**: el `insert ... on conflict (nivel, obra_id, clave)` de obra sigue funcionando y `maximo_bajo_activos` sigue apareciendo en el mensaje;
  - el disparador, con sus prefijos `fuera_de_rango`, `menos_privado`, `nivel_no_autorizado` y `solo_codigo` frente al vigente y al rango de arriba (`data-model.md` `valores_parametro.rango_min` y `valores_parametro.rango_max`);
  - RLS:
    - `anon` lee el valor pero no `cambiado_por` ni `cambiado_en`;
    - una funcionaria de lectura ve las filas de instalación y de su municipalidad y no escribe;
    - administración escribe los niveles municipalidad, obra y punto de su municipalidad y no los de otra;
    - el operador escribe solo el nivel instalación y lee todo;
    - la cuenta de demostración escribe solo en su municipalidad;
    - el `delete` (volver al heredado) sigue las mismas reglas.
- [x] T023 [P] Escribir `tests/db/conservacion_fotos.test.sql` (pgTAP; FR-019, FR-020, SC-007; D-143). Comprueba:
  - `obras_marcar_terminada` (`data-model.md` `obras.terminada_en`): la fecha se pone al terminar, se borra al reabrir y se renueva al volver a cerrar;
  - `capturas_vencidas_por_plazo(ahora, limite)`: devuelve las capturas en cuarentena vencidas según `fotos.cuarentena_max_dias` de su municipalidad y las aprobadas de obras terminadas según `fotos.aprobadas_tras_cierre_dias`; ninguna de obras activas ni reabiertas; solo la ejecuta `service_role`;
  - `borrados_por_plazo` (`data-model.md` `borrados_por_plazo.plazo`, `borrados_por_plazo.cantidad`): `anon` lee las de obras visibles y solo escribe `service_role`;
  - `v_panel_cola_fotos` tiene `vence_en` y `por_vencer` al final y conserva las columnas anteriores.
- [x] T024 [P] Escribir `tests/db/configuracion_demo.test.sql` (pgTAP; Edge Case de reinicio; D-145): con valores de instalación, de la demostración y de otra municipalidad, `reiniciar_demostracion()` vuelve los de la demostración a su semilla y no toca los de instalación, los de otra municipalidad, `paises` ni `valores_pais`. Sigue sin `SECURITY DEFINER` y con `execute` solo para `service_role`.

### 2.4 Migraciones

- [x] T025 Crear `migrations/20261219007200_operadores.sql` (migración 3 de 7; D-131 a D-135):
  - tablas `operadores` (`data-model.md` `operadores.*`), `avisos_operador` (`data-model.md` `avisos_operador.*`) y `auditoria_instalacion` (`data-model.md` `auditoria_instalacion.*`);
  - `es_operador()` (`stable`, `security invoker`);
  - los disparadores `operadores_ultimo_activo`, `operadores_disjuntos` (y sus pares en `funcionarios` y `roles_funcionario`) y `proteger_auditoria_instalacion`;
  - RLS y `grant` según data-model.md.

  Hace pasar T019.
- [x] T026 Crear `migrations/20261219007300_operador_lecturas.sql` (migración 4 de 7; D-131, D-136, D-137):
  - las políticas `roles_funcionario_select_operador`, `funcionarios_select_operador` y `auditoria_select_operador`;
  - la vista `v_operacion_administradoras` (`security_invoker`);
  - el `check` ampliado de `auditoria.elemento_tipo`;
  - el disparador `municipalidades_demostracion_fija`;
  - las funciones `crear_municipalidad` y `contar_administradoras_activas` (`security invoker`, `execute` solo para `service_role`).

  Hace pasar T021 y la parte «lo que sí ve» de T020.
- [x] T027 Crear `migrations/20261219007400_valores_parametro_niveles.sql` (migración 5 de 7; D-138 a D-140; o el plan B de T005):
  - quitar los `check` de 005 y agregar los nuevos de forma por nivel;
  - `municipalidad_id` sin `not null`;
  - FK de `clave`;
  - columnas `rango_min` y `rango_max`;
  - índices únicos parciales;
  - `validar_valor_parametro()` reescrita;
  - políticas por operación y rol, y permisos por columna;
  - `parametro_vigente` con la herencia completa y ajuste (misma firma);
  - `parametro_resuelto` y `parametros_resueltos` (`data-model.md` «Funciones de configuración»).

  Hace pasar T022 y T018.
- [x] T028 Crear `migrations/20261219007500_conservacion_fotos.sql` (migración 6 de 7; D-143): `obras.terminada_en` con su disparador (que marca las obras ya terminadas con `now()` al migrar), la tabla `borrados_por_plazo`, las funciones `capturas_vencidas_por_plazo` y `registrar_borrado_por_plazo`, y `create or replace view v_panel_cola_fotos` con `vence_en` y `por_vencer` al final. Hace pasar T023.
- [x] T029 Crear `migrations/20261219007600_configuracion_reinicio_demo.sql` (migración 7 de 7; D-145): `create or replace function public.reiniciar_demostracion()` con el cuerpo de `20261219006800_api_reinicio_demo.sql` más el borrado y la nueva siembra de `valores_parametro` de la demostración (municipalidad, obras y puntos); sin `SECURITY DEFINER`; `execute` solo para `service_role`. Hace pasar T024.
- [x] T030 Comprobar que `migrations/20261219007100_paises.sql` (generada en T017) queda antes de `…7200` en el orden de aplicación, que `tests/db/paises.test.sql` pasa y que las filas viejas de `municipalidades` quedan con `pais = 'pe'`.
- [x] T031 Correr `pnpm parametros:herencia --check` y `pnpm test:db`: T018 a T024 y todas las pruebas anteriores de 001 a 008 en verde. Si un vector de herencia falla, se corrige la función SQL, no el vector, salvo que el vector contradiga research.md D-139.
- [x] T032 Corregir las pruebas pgTAP anteriores que fallen solo porque ahora las funcionarias de lectura y `anon` ven las filas de `valores_parametro` (D-138). Anotar cada cambio en el commit; ninguna prueba de privacidad ciudadana se debilita.
- [x] T033 [AWS] `aws amplifygen3 local migration apply` con las siete migraciones y `aws amplifygen3 local db lint` sin advertencias nuevas (repite V-3 con la migración real si T004 lo pidió). Anotar en `checklists/verificaciones.md`.
- [x] T034 Revisión: `grep -rniE "security definer|create role" migrations/20261219007*.sql` no encuentra nada; `pnpm parametros:generar --check` y `pnpm parametros:herencia --check` en verde.

### 2.5 Dominio (pruebas primero)

- [x] T035 [P] Escribir `packages/domain/src/configuracion/resolver.test.ts` (D-139; FR-008, FR-009, FR-010, SC-002): carga `specs/009-configuracion-instalacion/contracts/vectores-herencia.json` y, por cada vector, comprueba que `resolverParametro(clave, niveles)` devuelve `vigente`, `origen` y `ajustado`, y que `rangoParaNivel` es la intersección del catálogo con los `rangoAbajo` de arriba. `valorVigente` y `numeroVigente` conservan su firma y dan el mismo `vigente`.
- [x] T036 Crear `packages/domain/src/configuracion/resolver.ts` (`resolverParametro`, `ValoresPorNivel` con `punto` y `rangoAbajo`, `Origen`) y cambiar `valorVigente` en `catalogo.ts` para que lo use (ajusta en vez de ignorar). Hace pasar T035 y las pruebas existentes de `catalogo.test.ts`. Si alguna espera "ignorar", se cambia citando D-139.
- [x] T037 [P] Escribir `packages/domain/src/configuracion/validar-todo.test.ts` (FR-009, FR-010, SC-002): recorre **todo** `catalogo` y, por cada parámetro configurable y cada nivel permitido, comprueba que `validarValor` rechaza `min − paso` y `max + paso` (`fuera_de_rango`), un nivel más bajo que `cambiaDesde` (`nivel_no_autorizado`), un valor hacia menos privacidad frente a la referencia (`menos_privado`) y un valor fuera del `rangoAbajo` que llega. Los `solo_codigo` siempre dan `solo_codigo`.
- [x] T038 Ampliar `validarValor` en `packages/domain/src/configuracion/catalogo.ts` con el rango que llega (`rangoArriba`) y validar el `rangoAbajo` propio (`validarRangoAbajo`). Hace pasar T037.
- [x] T039 [P] Escribir `packages/domain/src/configuracion/operacion.test.ts` (FR-004, FR-024; D-135, D-137): `puedeDarDeBaja(operadores, id)` falla con `ultimo_operador`; `puedeReiniciarFactor(administradorasActivas)` solo con una; `validarReinicio({motivo, canal})` según `data-model.md` `auditoria_instalacion.motivo` y `auditoria_instalacion.canal_verificacion`; `validarInvitacion` según `data-model.md` `operadores.correo` y `operadores.nombre`; `validarNuevaMunicipalidad` según `data-model.md` `municipalidades.pais` y la longitud de nombre de 001.
- [x] T040 Crear `packages/domain/src/configuracion/operacion.ts` y exportarlo. Hace pasar T039.
- [x] T041 [P] Escribir `packages/domain/src/configuracion/conservacion.test.ts` (FR-019; D-143): `venceEn(captura, obra, parametros)` para la cuarentena (desde `enviada_en`) y para las aprobadas (desde `terminada_en`, `null` si la obra no está terminada); `porVencer(venceEn, ahora, fotos.aviso_por_vencer_dias)`; con la obra reabierta no vence.
- [x] T042 Crear `packages/domain/src/configuracion/conservacion.ts` y exportarlo. Hace pasar T041.

### 2.6 Puertos

- [x] T043 Agregar a `packages/ports/src/index.ts` (D-146):
  - `RepositorioOperacion`: operadores (listar, crear, activar, confirmar factor, dar de baja), avisos (pendientes, marcar visto), municipalidades (crear con `crear_municipalidad`, listar, ficha), administradoras (crear la primera, contar activas), auditoría de la instalación (agregar, página) y auditoría municipal propia;
  - `RepositorioConfiguracion`: `resueltos(nivel, ámbito)`, `fijar(actor, nivel, ámbito, clave, valor, rangoAbajo?, version?)`, `volverAlHeredado(...)`, `afectadasPorEstrechamiento(clave, nivel)`;
  - `RepositorioConservacion`: `vencidas(ahora, limite)`, `borrarCaptura(id)`, `registrarBorrado(obra, plazo, cantidad, ahora)`;
  - los tipos `OperadorPanel`, `ParametroResueltoPanel` (según `contracts/configuracion.openapi.yaml` `ParametroResuelto`) y `ResultadoFijar`, con los motivos de D-140.

  `IdentidadFuncionarios` no cambia.

### 2.7 Adaptadores

- [x] T044 [P] Escribir la batería de contrato compartida `packages/adapters-local/src/operacion.contrato.ts` (sin `it` propios; exporta `probarRepositorioOperacion(fabrica)`, `probarRepositorioConfiguracion(fabrica)` y `probarRepositorioConservacion(fabrica)`). Cubre:
  - los casos de T039 y T041 a través del repositorio;
  - los motivos de `fijar` (`fuera_de_rango`, `menos_privado`, `nivel_no_autorizado`, `solo_codigo`, `version_cambiada`);
  - `volverAlHeredado`;
  - `afectadasPorEstrechamiento`;
  - la idempotencia de `borrarCaptura`.
- [x] T045 Crear `packages/adapters-local/src/memoria-operacion.ts` (repositorios en memoria, con `resolverParametro` del dominio) y `memoria-operacion.test.ts`, que corre la batería de T044.
- [x] T046 Agregar los repositorios de 009 a `packages/adapters-local/src/postgrest.ts` (credencial del actor para la configuración y las lecturas del operador; `service_role` para las altas, la auditoría y la conservación, D-136 y D-143) y correr la batería de T044 en `packages/adapters-local/src/docker.test.ts` contra PostgREST (`pnpm test:docker`).
- [x] T047 [AWS] Agregar los repositorios de 009 a `packages/adapters-aws/src/backend.ts`, con el mismo reparto de credenciales, la traducción de los prefijos del disparador a `ResultadoFijar` y la conservación del texto que reconoce `cambiarMaximoPuntos` (T022). Correr la batería de T044 en `packages/adapters-aws/src/backend.contrato.test.ts` contra el stack local (`pnpm test:contrato:aws`).
- [x] T048 [P] Agregar `borrarCaptura` (objeto original y versiones reducidas, con `AlmacenFotos.borrar`, idempotente) a la conservación de los tres adaptadores, con prueba en memoria y en SeaweedFS (`packages/adapters-local/src/seaweedfs.ts`).
- Nota de T048: hizo falta la migración `20261219007700_conservacion_borrado_captura.sql` (no planeada): `service_role` recibe `delete` sobre `capturas`, la FK `respuestas.captura_id` pasa a `on delete set null` y `validar_respuesta()` deja que una respuesta retirada solo ponga `captura_id` en null. Con pgTAP en `tests/db/conservacion_borrado.test.sql`.

### 2.8 Servidor base

- [x] T049 [P] Escribir `server/src/middleware/sesion-operador.test.ts` (FR-001; D-133). Sin sesión → 401. Con sesión sin `segundoFactor`, con sesión de demostración, de una funcionaria, de un operador `invitado` o de baja → 403 `no_operador`, que queda en `auditoria_instalacion` como `acceso.rechazado` sin IP. Un operador activo con factor pasa y deja `operador` en el contexto de Hono.
- [x] T050 Crear `server/src/middleware/sesion-operador.ts`. Hace pasar T049.
- [x] T051 [P] Agregar a `server/src/i18n/es.ts` y `en.ts` los títulos y detalles de los problemas de 009: `no_operador`, `ultimo_operador`, `demostracion_existente`, `marca_demostracion_fija`, `ya_tiene_administradora`, `correo_de_operador`, `otra_administradora`, `fuera_de_rango`, `menos_privado`, `nivel_no_autorizado`, `solo_codigo`, `sin_permiso` y `version_cambiada` (estos tres últimos si no existen ya).
- [x] T052 [P] Escribir `server/src/rutas/v1/operacion.rutas.test.ts` (FR-002, FR-005; contrato de rutas): recorre el router montado y comprueba que ninguna ruta `POST` o `PUT` crea operadores sin pasar por `sesionOperador`, que no existe ninguna ruta bajo `/v1/operacion/` con `opiniones`, `comentarios`, `preguntas`, `casos` ni `fotos` (404), y que cada ruta de `contracts/operacion.openapi.yaml` y `contracts/configuracion.openapi.yaml` existe con su método.
- [x] T053 Crear `server/src/rutas/v1/operacion.ts` (router con `sesionOperador`, sin rutas todavía) y `server/src/rutas/v1/configuracion.ts` (router vacío). Conectarlos en `server/src/contenedor.ts` y `server/src/arranque.ts` solo si el contenedor ofrece `RepositorioOperacion` y `RepositorioConfiguracion` (patrón actual). T052 queda pasando en su parte negativa; las rutas se suman en cada historia.

**Checkpoint**: migraciones, dominio, puertos, adaptadores y servidor base listos; `pnpm test`, `pnpm test:db` y el lint de Amplify en verde.

---

## Phase 3: User Story 1 - Instalar ObraVecina y crear el primer operador (Priority: P1) 🎯 MVP

**Goal**: el primer operador se crea solo con el comando de instalación. Entra con el doble
factor configurado e invita o da de baja a otros operadores, pero nunca al último.

**Independent Test**: quickstart 2.1–2.6. En una base vacía se corre el comando, se entra y se
configura el factor antes de ver `/operacion`. Sin sesión no hay forma de crear un operador. Un
segundo operador invitado genera un aviso, y la baja del último da 409.

### Pruebas primero (deben fallar)

- [x] T054 [P] [US1] Escribir `tools/instalacion/instalar.test.ts` (FR-002; US1-1, US1-4; Edge Case 1; `contracts/comando-instalacion.md`), con identidad y repositorio en memoria. Comprueba:
  - código 0 con el enlace mostrado una sola vez y nunca escrito en registros;
  - código 3 si ya hay un operador activo;
  - código 4 si el correo es de una funcionaria;
  - `--reiniciar-factor`: código 0 con un solo operador activo y 5 con otro activo;
  - deshacer: si falla la fila, la cuenta recién creada se da de baja;
  - mensajes en es y en.
- [x] T055 [P] [US1] Escribir `server/src/rutas/v1/operacion.operadores.test.ts` (FR-023, FR-024, SC-008):
  - `GET /v1/operacion/sesion` devuelve los avisos pendientes;
  - `POST /v1/operacion/avisos/{id}/visto` → 204;
  - `GET /v1/operacion/operadores` → 200;
  - `POST /v1/operacion/operadores` → 201, con un aviso por cada otro operador activo y `operador.invitado` en la auditoría; 409 si el correo es de una funcionaria; 422 con un cuerpo inválido;
  - `DELETE /v1/operacion/operadores/{id}` → 204; con el último activo → 409 `ultimo_operador` y `operador.baja_rechazada` en la auditoría.
- [x] T056 [P] [US1] Escribir `server/src/rutas/v1/operacion.primer-ingreso.test.ts` (FR-001; US1-2): un operador `invitado` que completa `configurarFactor` (contraseña, TOTP y códigos de recuperación) pasa a `activo` con `factor_confirmado_en` y `operador.activado`; antes de eso, toda ruta de `/v1/operacion` responde 403.
- [x] T057 [P] [US1] Escribir `apps/web/src/operacion/Entrar.test.tsx` y `apps/web/src/operacion/Operadores.test.tsx` con Testing Library (FR-021, FR-023, FR-024):
  - el primer ingreso pide contraseña, TOTP y que se guarden los códigos antes de mostrar el inicio;
  - el banner de avisos se puede marcar como visto;
  - "Dar de baja" está desactivado, con su explicación, para el último activo;
  - todos los textos salen del catálogo (sin textos fijos) y los controles tienen etiqueta.

### Implementación

- [x] T058 [US1] Crear `tools/instalacion/instalar.ts` (D-134, `contracts/comando-instalacion.md`), con los adaptadores elegidos por el mismo `contenedor` que el servidor (sin SDK de nube fuera de `packages/adapters-*`), y el script `obravecina:instalar` en `package.json`. Hace pasar T054.
- [x] T059 [US1] Verificación **V-4 en local** (quickstart 0.5): correr `pnpm obravecina:instalar --correo operador@demo.example --nombre "Operación demo"` contra el stack local de Amplify y contra Docker, dos veces cada uno (códigos 0 y 3). Anotarlo en `checklists/verificaciones.md`. Nunca contra un preview ni contra producción (T007 es de Marco).
- [x] T060 [US1] Actualizar `docs/adr/0006-agentes-y-sus-limites.md` (tabla «Scripts que solo corre Marco») y `CLAUDE.md` (lista de scripts de las reglas del proyecto) con `pnpm obravecina:instalar` (`tools/instalacion/instalar.ts`): «crea el primer operador o reinicia su doble factor; los agentes pueden editarlo y probarlo, nunca ejecutarlo contra un backend desplegado».
- [x] T061 [US1] Implementar en `server/src/rutas/v1/operacion.ts` las rutas de sesión, avisos y operadores, y el paso a `activo` con `factor_confirmado_en` tras `configurarFactor` (reutilizando la ruta de factor de 004 si el actor es operador), con auditoría en `auditoria_instalacion`. Hace pasar T055 y T056.
- [x] T062 [US1] Crear `apps/web/src/operacion/Entrar.tsx`, `Inicio.tsx` (banner de avisos), `Operadores.tsx` y la entrada `apps/web/src/operacion/main.tsx` o la ruta `/operacion` de la SPA, según `contracts/pantallas.md`. Agregar las claves `operacion.*` a `apps/web/src/i18n/es.ts` y `en.ts`. Hace pasar T057.

**Checkpoint**: US1 funciona sola (quickstart 2.1–2.6). Marco hace T006 y T007 antes de unir.

---

## Phase 4: User Story 2 - Dar de alta una municipalidad y su primera administradora (Priority: P1)

**Goal**: el operador crea municipalidades (como máximo una de demostración, con la marca fija) e
invita a la primera administradora.

**Independent Test**: quickstart 2.7–2.9. Se crea "Municipalidad Demo Norte" (`pe`) con su
administradora, que entra con doble factor y ve su panel vacío. Una segunda de demostración da
409, y el cambio de la marca da 409 y queda auditado.

### Pruebas primero (deben fallar)

- [x] T063 [P] [US2] Escribir `server/src/rutas/v1/operacion.municipalidades.test.ts` (FR-003, FR-006; US2-1 a US2-5):
  - `POST /v1/operacion/municipalidades` → 201, hereda el país y queda en las dos auditorías; 409 `demostracion_existente`; 422 con un país que no existe (`data-model.md` `municipalidades.pais`);
  - `PATCH` de `demostracion` → 409 `marca_demostracion_fija`, con `municipalidad.marca_rechazada` escrita en un segundo pedido;
  - `POST .../administradoras` → 201 con `rol = 'administracion'` y doble factor exigido al entrar; 409 `ya_tiene_administradora`; 409 `correo_de_operador`.
- [x] T064 [P] [US2] Escribir `apps/web/src/operacion/Municipalidades.test.tsx` con Testing Library: lista con nombre, país y marca; la casilla "de demostración" solo aparece en el alta y está desactivada, con su explicación, si ya hay una; el formulario de invitación valida correo y nombre; muestra los errores 409 con su texto.

### Implementación

- [x] T065 [US2] Implementar en `server/src/rutas/v1/operacion.ts` las rutas `GET`/`POST /municipalidades`, el `PATCH` que siempre rechaza la marca y `POST /municipalidades/{id}/administradoras` (`IdentidadFuncionarios.invitar` + `funcionarios` + `roles_funcionario` con `service_role`, auditoría en `auditoria_instalacion` y en `auditoria`). Hace pasar T063.
- [x] T066 [US2] Crear `apps/web/src/operacion/Municipalidades.tsx`, con las claves i18n. Hace pasar T064.

**Checkpoint**: US2 funciona sola (quickstart 2.7–2.9).

---

## Phase 5: User Story 3 - El operador no ve lo que dicen los vecinos (Priority: P1)

**Goal**: el operador no puede leer opiniones, comentarios, preguntas, casos ni fotos sin aprobar,
ni por pantalla ni por consulta directa. En la auditoría municipal ve solo sus propias acciones.

**Independent Test**: quickstart 2.10–2.12. Con datos de demostración, las consultas directas a
la Data API o PostgREST devuelven 0 filas. La ficha muestra solo los datos de alta, las
administradoras y la configuración. La auditoría municipal muestra solo las entradas del
operador.

### Pruebas primero (deben fallar)

- [x] T067 [P] [US3] Escribir `tests/contrato/operador-aislamiento.contrato.test.ts` (FR-005, SC-003): con la credencial de un operador activo, contra PostgREST (`pnpm test:docker`) y, con `OBRAVECINA_CONTRATO_AWS=1`, contra la Data API del stack local, `GET` de `opiniones`, `casos`, `borradores_caso`, `respuestas_caso`, `propuestas_punto` y `capturas?estado=eq.en_cuarentena` devuelve 0 filas o 401/403. Complementa T020 por el camino HTTP.
- [x] T068 [P] [US3] Escribir `server/src/rutas/v1/operacion.ficha-auditoria.test.ts` (FR-006; US3-2, US3-3):
  - `GET /v1/operacion/municipalidades/{id}` devuelve solo `Municipalidad` + `administradoras` (sin otras propiedades: se comprueba contra `contracts/operacion.openapi.yaml` `FichaMunicipalidad`);
  - `GET .../auditoria` devuelve solo las entradas con `persona_id` del operador;
  - `GET /v1/operacion/auditoria` pagina y filtra por `accion`.
- [x] T069 [P] [US3] Escribir `apps/web/src/operacion/Ficha.test.tsx` y `Auditoria.test.tsx` con Testing Library: la ficha no tiene pestañas ni enlaces de opiniones, comentarios, preguntas, casos ni fotos; la auditoría muestra la acción, la fecha, el motivo y el canal.

### Implementación

- [x] T070 [US3] Implementar en `server/src/rutas/v1/operacion.ts` la ficha (con `v_operacion_administradoras` y la credencial del operador) y las dos rutas de auditoría. Hace pasar T068.
- [x] T071 [US3] Crear `apps/web/src/operacion/Ficha.tsx` y `Auditoria.tsx`, con las claves i18n. Hace pasar T069. Correr T067 (verde).

**Checkpoint**: US3 funciona sola (quickstart 2.10–2.12). Con esto se cumple todo P1 salvo la configuración (US5).

---

## Phase 6: User Story 4 - Reiniciar el doble factor de la última administradora (Priority: P2)

**Goal**: el operador reinicia el factor solo si es la única administradora activa, con motivo y
canal, y nunca con un enlace por correo.

**Independent Test**: quickstart 2.13. Con una sola administradora funciona y queda en las dos
auditorías; con dos da 409 `otra_administradora`.

### Pruebas primero (deben fallar)

- [x] T072 [P] [US4] Escribir `server/src/rutas/v1/operacion.reinicio-factor.test.ts` (FR-004; US4-1 a US4-3):
  - 204 con una sola administradora activa: `IdentidadFuncionarios.reiniciarSegundoFactor` llamado, sus sesiones cerradas y entradas en `auditoria_instalacion` y `auditoria` con `motivo` y `canal_verificacion` (`data-model.md` `auditoria_instalacion.motivo`, `auditoria_instalacion.canal_verificacion`);
  - 409 `otra_administradora`;
  - 422 sin motivo, con un motivo corto o con un canal desconocido;
  - no se envía ningún correo con enlace (`Notificador` falso sin llamadas).
- [x] T073 [P] [US4] Escribir `apps/web/src/operacion/ReinicioFactor.test.tsx` con Testing Library: el botón solo aparece con una administradora activa; el formulario exige motivo y canal y pide confirmación; muestra el 409 con su texto.

### Implementación

- [x] T074 [US4] Implementar la ruta `POST .../administradoras/{fid}/reinicio-factor` en `server/src/rutas/v1/operacion.ts`, con `puedeReiniciarFactor` y `validarReinicio` del dominio y `contar_administradoras_activas`. Hace pasar T072.
- [x] T075 [US4] Crear `apps/web/src/operacion/ReinicioFactor.tsx` y conectarlo en `Ficha.tsx`, con las claves i18n. Hace pasar T073.

**Checkpoint**: US4 funciona sola (quickstart 2.13).

---

## Phase 7: User Story 5 - Ver y cambiar la configuración dentro del rango (Priority: P1)

**Goal**: cada nivel ve todos sus parámetros con el valor vigente, el origen, el rango y la
explicación; cambia los suyos dentro del rango y vuelve al heredado. Cada cambio queda auditado y
rige desde la siguiente acción.

**Independent Test**: quickstart 2.14–2.15. Una administradora de demostración cambia
`obra.puntos_max_activos`, recibe 422 fuera de rango y por menos privacidad, y vuelve al
heredado. El operador estrecha el rango y la obra muestra el aviso de ajuste.

### Pruebas primero (deben fallar)

- [ ] T076 [P] [US5] Escribir `server/src/rutas/v1/configuracion.panel.test.ts` (FR-011 a FR-014; US5-1 a US5-6):
  - `GET /v1/panel/configuracion?nivel=municipalidad|obra|punto` devuelve todos los parámetros del nivel con `vigente`, `origen`, `rango`, `puedeCambiar` y `ajustado` (`contracts/configuracion.openapi.yaml` `ParametroResuelto`);
  - `PUT` → 200 con `configuracion.cambiada` (anterior y nuevo) en `auditoria`;
  - 422 `fuera_de_rango` con `rango`, 422 `menos_privado`, 422 `nivel_no_autorizado` y 403 `solo_codigo`;
  - 403 `sin_permiso` para lectura y moderación (que sí ven), y para la cuenta de demostración fuera de su municipalidad;
  - 409 `version_cambiada` con un `If-Match` viejo;
  - `DELETE` → 200 con `configuracion.restablecida`;
  - el siguiente pedido ya usa el valor nuevo, sin caché que lo retrase (FR-011);
  - la ruta de 005 `obra.puntos_max_activos` sigue respondiendo igual.
- [ ] T077 [P] [US5] Escribir `server/src/rutas/v1/configuracion.operacion.test.ts` (FR-009, FR-013): `GET /v1/operacion/configuracion` (nivel instalación, y con `municipalidadId` en solo lectura); `PUT` que estrecha `rangoAbajo` o sube la privacidad devuelve `afectadas`, cada municipalidad afectada recibe `configuracion.ajustada` en su `auditoria` y su `GET` muestra `ajustado: true`; un `PUT` de un parámetro de nivel país da 422 `nivel_no_autorizado`.
- [ ] T078 [P] [US5] Escribir `apps/web/src/configuracion/PantallaConfiguracion.test.tsx` con Testing Library (FR-012, FR-021; SC-005; `contracts/pantallas.md`):
  - agrupa por prefijo y el buscador filtra por nombre o clave;
  - muestra el origen, el rango y el sentido de privacidad;
  - el campo numérico respeta `min`, `max` y `step`;
  - un error 422 muestra el rango;
  - "Volver al valor heredado" solo aparece con un valor propio;
  - el aviso de ajuste;
  - el modo de solo lectura con su texto;
  - los "solo código" sin controles;
  - sin textos fijos.

### Implementación

- [ ] T079 [US5] Crear `server/src/configuracion/casos-uso.ts`: validar con `validarValor` del dominio antes de escribir, escribir con la credencial (`RepositorioConfiguracion.fijar`) y auditar con `service_role`. En la instalación, calcular `afectadasPorEstrechamiento` y escribir `configuracion.ajustada`. Sin caché de valores entre pedidos.
- [ ] T080 [US5] Implementar las rutas de `contracts/configuracion.openapi.yaml` en `server/src/rutas/v1/configuracion.ts` (panel) y en `server/src/rutas/v1/operacion.ts` (instalación), con `If-Match`. Hace pasar T076 y T077.
- [ ] T081 [US5] Crear `apps/web/src/configuracion/PantallaConfiguracion.tsx` (D-144) y las claves `configuracion.*` en `apps/web/src/i18n/es.ts` y `en.ts`. Comprobar que cada clave del catálogo tiene `parametros.<clave>.nombre` y `.ayuda` en las dos lenguas, ampliando `apps/web/src/i18n/parametros.test.ts`. Hace pasar T078.
- [ ] T082 [US5] Conectar la pantalla en el panel municipal (`/panel/configuracion`, `/panel/obras/:id/configuracion`, `/panel/obras/:id/puntos/:pid/configuracion`, con enlaces desde `apps/web/src/panel/Panel.tsx` y `Obra.tsx`) y en la operación (`/operacion/configuracion` y la sección de solo lectura de `Ficha.tsx`). Ampliar `apps/web/src/panel/Obra.test.tsx` con el enlace.

**Checkpoint**: US5 funciona sola (quickstart 2.14–2.15). Todo P1 completo.

---

## Phase 8: User Story 6 - Perfiles de país versionados (Priority: P2)

**Goal**: cada país vive en `config/paises/<código>.json`. Un país nuevo se agrega por PR sin
cambiar el código, y la app usa del perfil la zona horaria, las emergencias y el identificador de
obra.

**Independent Test**: quickstart (pruebas de perfil). Con `tests/paises/zz.json`, el validador y
el generador funcionan sin tocar el código. Una municipalidad de ese país hereda sus emergencias,
su zona horaria y su identificador. Un perfil roto rompe el CI.

### Pruebas primero (deben fallar)

- [ ] T083 [P] [US6] Escribir `tests/paises/zz.json` (perfil de demostración válido, con un valor de `opinion.ventana_semanas` y un `rangoAbajo`) y `tests/paises/perfil-nuevo.test.ts` (SC-006; US6-1 a US6-3): con el directorio de perfiles apuntado a una copia temporal que incluye `zz.json`, `paises:validar` pasa; el generador produce las filas de `paises` y `valores_pais` de `zz` sin cambios en `packages/`, `server/` ni `apps/`; `resolverParametro` con el país `zz` da origen `pais`; un `zz.json` con un valor menos privado o un detector no vigente hace fallar la validación.
- [ ] T084 [P] [US6] Escribir `server/src/rutas/v1/perfil-pais.test.ts` (FR-015, FR-017; US6-1): una municipalidad `pe` expone en la ficha pública y en los casos de emergencia (006) los números 105, 116 y 106 y la ley `Ley 29733`, leídos del perfil; la semana de 008 D-129 usa `zonaHoraria` del perfil; el patrón del CUI de `obras-api` sale del perfil.

### Implementación

- [ ] T085 [US6] Crear `packages/domain/src/configuracion/paises.ts` (registro de perfiles cargados desde `config/paises/*.json` en tiempo de build con `with { type: 'json' }`, `perfilDe(codigo)`) y reemplazar los literales `America/Lima` de `packages/domain/src/semana-lima.ts`, `packages/domain/src/identificador-rotativo.ts`, `apps/web/src/publica/Timelapse.tsx`, `apps/web/src/publica/tipos.ts` y `apps/web/src/insertar/main.ts` por la zona del perfil de la municipalidad (por defecto `pe`). Reemplazar el patrón del CUI de `packages/domain/src/obras-api.ts` por `perfilDe(pais).identificadorObra.patron`.
- [ ] T086 [US6] Mover los números de emergencia que están fijos en `apps/web/src/i18n/es.ts` y `en.ts` (casos de emergencia de 006) a la lectura del perfil (`numero` + `paises.<código>.emergencias.<servicio>`), y exponer `pais` y sus emergencias en la ficha pública de la municipalidad. Hace pasar T084.
- [ ] T087 [US6] Correr T083 (verde) y documentar en `config/paises/README.md` (corto, es) cómo se agrega un país: archivo JSON, textos `paises.<código>.*`, `pnpm paises:validar` y `pnpm parametros:generar` con una migración nueva.

**Checkpoint**: US6 funciona sola. Agregar un país es un archivo JSON, sus textos y una migración generada.

---

## Phase 9: User Story 7 - Plazos de conservación de fotos (Priority: P2)

**Goal**: las fotos en cuarentena sin moderar y las aprobadas de obras cerradas se borran al
cumplir su plazo, con aviso previo en la cola y rastro en la auditoría y en el time-lapse.

**Independent Test**: quickstart 2.16–2.18. Con el reloj adelantado, la tarea borra lo vencido y
nada de obras activas o reabiertas. La cola muestra "Por vencer" y el time-lapse indica los
borrados.

### Pruebas primero (deben fallar)

- [ ] T088 [P] [US7] Escribir `server/src/rutas/cron.conservacion.test.ts` (FR-019, FR-020, SC-007; D-143), con reloj adelantado y adaptadores en memoria:
  - la tarea `fotos_conservacion` borra las capturas en cuarentena al cumplir `fotos.cuarentena_max_dias`;
  - borra las aprobadas de una obra terminada al cumplir `fotos.aprobadas_tras_cierre_dias`;
  - no borra nada de obras activas ni reabiertas;
  - escribe una entrada `fotos.borradas_por_plazo` por obra y por plazo, con `cantidad` y sin datos de las fotos;
  - registra `borrados_por_plazo`;
  - marca la instantánea pública como sucia;
  - es idempotente y retoma un borrado interrumpido;
  - respeta su reserva por ventana (`RegistroCron`).
- [ ] T089 [P] [US7] Escribir la prueba de rechazo inmediato (FR-019; US7-3) en `server/src/rutas/v1/panel.test.ts` o en el archivo de moderación existente: una foto rechazada se borra al rechazarla (comportamiento de 004 D-52 con el ID de 009).
- [ ] T090 [P] [US7] Ampliar `apps/web/src/panel/Fotos.test.tsx` (US7-4): las fotos con `por_vencer` van primero, con la etiqueta "Por vencer" y la fecha `vence_en`. Escribir `apps/web/src/publica/Timelapse.borrados.test.tsx` (US7-2): con borrados de la obra se muestra el aviso con cantidad y fecha.

### Implementación

- [ ] T091 [US7] Crear la tarea `fotos_conservacion` en `server/src/rutas/cron.ts` (`RepositorioConservacion` + `AlmacenFotos` + auditoría con `service_role`; límite por corrida con `publica.reducidas_por_corrida` u otra clave existente, sin literales) y conectarla en `server/src/arranque.ts`. Hace pasar T088.
- [ ] T092 [US7] Agregar `vence_en` y `por_vencer` al tipo de la cola en los adaptadores (`postgrest.ts`, `backend.ts`, memoria) y en `packages/ports/src/index.ts` (`ElementoColaFotos`); ordenar primero las que están por vencer en `apps/web/src/panel/Fotos.tsx`. Exponer los borrados en la instantánea pública (007) y mostrarlos en `apps/web/src/publica/Timelapse.tsx`, con las claves i18n. Hace pasar T089 y T090.

**Checkpoint**: US7 funciona sola (quickstart 2.16–2.18).

---

## Phase 10: Polish y build-log

- [ ] T093 [P] Escribir `tools/parametros/buscar-numeros.ts` y su script `parametros:buscar-numeros` (FR-018, SC-001; D-142): recorre `specs/00[1-8]*/spec.md` y falla si un valor por defecto del inventario aparece como número de comportamiento sin su clave al lado. Las ocurrencias permitidas van en una lista explícita, con su motivo. Agregarlo al CI. Escribir `tools/parametros/buscar-numeros.test.ts`.
- [ ] T094 Actualizar `specs/001-*/spec.md` a `specs/008-*/spec.md` para que cada número de comportamiento del inventario cite su clave del catálogo (FR-018), sin cambiar ningún comportamiento ni ningún requisito. `pnpm parametros:buscar-numeros` en verde.
- [ ] T095 [P] Completar la trazabilidad: `pnpm test --grep "FR-0"` y los nombres de las pruebas pgTAP muestran cada FR-001 a FR-024 y SC-001 a SC-004 y SC-006 a SC-008 (agregar el ID a los `it(...)` que falten). SC-005 se anota a mano en `docs/build-log.md` tras cronometrar a una persona que no conoce el panel buscando y cambiando un parámetro.
- [ ] T096 [P] Revisión de seguridad:
  - `grep -rniE "security definer|create role" migrations/` sin resultados nuevos;
  - ningún secreto ni enlace de primer ingreso en el repositorio ni en los registros (prueba de que `instalar.ts` no escribe el enlace en `console.error` ni en archivos);
  - ninguna IP en `auditoria_instalacion`;
  - `@aws-amplifygen3/*` solo en `packages/adapters-aws`;
  - `tests/db/operador_aislamiento.test.sql` sigue en verde con todas las migraciones.
- [ ] T097 Actualizar `specs/009-configuracion-instalacion/checklists/verificaciones.md` con el estado final de V-2, V-3 y V-4 (local hecho; preview «(Marco) pendiente» o su resultado) y marcar el seguimiento de plan.md.
- [ ] T098 Agregar a `docs/build-log.md` una entrada «Fases de la 009» con:
  - las tareas hechas;
  - el resultado de V-2, V-3 y V-4 (local y, si Marco ya lo hizo, preview);
  - los desvíos;
  - las filas nuevas de «Uso del skill aws-amplify»: claims del JWT en `backend-auth-keys.md`, permisos por columna, `db lint` y migraciones aditivas. Sin mencionar el concurso.
- [ ] T099 Correr el gate completo:
  - `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`;
  - `pnpm parametros:generar --check`, `pnpm parametros:herencia --check`, `pnpm paises:validar` y `pnpm parametros:buscar-numeros`;
  - `aws amplifygen3 local db lint`;
  - las filas de `quickstart.md` que aplican en local.

  `pnpm test:docker` queda para el CI si esta máquina no tiene Docker en marcha.

---

## Dependencias y orden de ejecución

### Entre fases

- **Fase 1** (T001–T007): T002 → T003 y T004 → T005 bloquean solo las tareas [AWS]. T006 y T007 las hace Marco antes de unir US1.
- **Fase 2** (T008–T053): bloquea todas las historias. T005 (decisión de V-3) va antes de T027.
- **US1** (Fase 3) depende de la Fase 2. **US2** y **US3** dependen de la Fase 2 y usan el router de US1 (T061) solo para la sesión. Se pueden hacer después de US1 o en paralelo si T061 ya está.
- **US4** depende de US2 (necesita la ficha con administradoras, T065) y de US3 (T070, `Ficha.tsx`).
- **US5** depende solo de la Fase 2 para el panel municipal; la parte de operación usa el router de US1.
- **US6** depende de la Fase 2 (T014–T017). Es independiente de US1 a US5.
- **US7** depende de la Fase 2 (T028, T041–T042, T048). Es independiente del operador.
- **Polish** (T093–T099) va al final; T094 puede empezar en cuanto T011 esté hecho.

### Orden fino

- Catálogo: T008 → T009 → T011 → T012; T010 en paralelo tras T009.
- País: T013 → T014 → T015 → T016 y T017 → T030.
- Herencia: T018 (genera la prueba, falla) → T027 → T031; T035 → T036.
- Pruebas de base (T019–T024) → migraciones (T025–T029) → T031–T034.
- Puertos (T043) → T044 → T045, T046 y T047; T048 en paralelo.
- Servidor: T049 → T050; T052 → T053.
- `apps/web/src/i18n/es.ts` y `en.ts` los tocan T010, T015, T062, T066, T071, T075, T081, T086 y T092. Sus [P] solo valen entre ramas de trabajo distintas.
- `server/src/rutas/v1/operacion.ts` lo tocan T053, T061, T065, T070, T074 y T080: en serie.

### Oportunidades de paralelismo

- Fase 1: T002 y T004 juntas tras T001.
- Fase 2: T019–T024 juntas; T035, T037, T039 y T041 juntas; T049, T051 y T052 juntas; T046, T047 y T048 juntas tras T045.
- US1: T054–T057 juntas. US2: T063–T064. US3: T067–T069. US4: T072–T073. US5: T076–T078. US6: T083–T084. US7: T088–T090.
- Con equipo: tras la Fase 2, US6 y US7 en paralelo con US1 a US5.

### Ejemplo de paralelismo (Fundacional, pruebas de base)

```text
T019 tests/db/operadores.test.sql
T020 tests/db/operador_aislamiento.test.sql
T021 tests/db/municipalidades_demostracion.test.sql
T022 tests/db/valores_parametro_niveles.test.sql
T023 tests/db/conservacion_fotos.test.sql
T024 tests/db/configuracion_demo.test.sql
```

### Ejemplo de paralelismo (US5)

```text
T076 server/src/rutas/v1/configuracion.panel.test.ts
T077 server/src/rutas/v1/configuracion.operacion.test.ts
T078 apps/web/src/configuracion/PantallaConfiguracion.test.tsx
```

## Estrategia de implementación

### Lotes sugeridos

| Lote | Tareas | Contenido |
|---|---|---|
| 1 | T001–T007 | Verificaciones V-2 y V-3 en local (parar si V-2 falla en AWS) |
| 2 | T008–T018 | Catálogo, inventario, perfil de país y generadores |
| 3 | T019–T034 | Pruebas de base y migraciones |
| 4 | T035–T042 | Dominio |
| 5 | T043–T053 | Puertos, adaptadores y servidor base |
| 6 | T054–T062 | US1 (MVP) |
| 7 | T063–T071 | US2 y US3 |
| 8 | T072–T075 | US4 |
| 9 | T076–T082 | US5 |
| 10 | T083–T087 | US6 |
| 11 | T088–T092 | US7 |
| 12 | T093–T099 | Polish y build-log |

- **MVP (US1)**: Setup + Fundacional + US1. Parar y validar con quickstart 2.1–2.6. Marco hace
  V-2 y V-4 en preview (T006, T007) antes de unir.
- **Incremental**: US2, US3 y US5 completan el valor P1; luego US4, US6 y US7. Cada historia se
  prueba sola.
- **Un PR por lote o grupo de lotes**, con `pnpm lint`, `pnpm typecheck`, `pnpm test` y
  `pnpm test:db` en verde. No se despliega ni se corre ningún script de Marco.

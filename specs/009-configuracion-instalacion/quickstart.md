# Quickstart: validar la 009 de punta a punta

Es una guía de validación, no de implementación. Los detalles están en
[contracts/](./contracts/), [data-model.md](./data-model.md) y [research.md](./research.md).

- Solo datos de demostración (principio X).
- Ningún paso despliega, promueve ni borra datos fuera del stack local (principio XII). Lo marcado
  **(Marco)** lo hace él.
- El comando de instalación contra un backend que no sea local también es **(Marco)**.

## Requisitos

- `pnpm install`.
- Docker para `tests/db/ejecutar.sh` (pgTAP) y `tests/docker/ejecutar.sh` (PostgREST +
  SeaweedFS).
- El stack local de Amplify (`aws amplifygen3 local …`) para V-2 a V-4 y para el contrato de
  `adapters-aws`.
- No hay variables nuevas. El comando de instalación usa las mismas que el servidor.

## 0 · Verificaciones de arranque (bloquean la parte de AWS)

| # | Paso | Resultado esperado |
|---|---|---|
| 0.1 (V-2) | `identidad.contrato.test.ts` contra el stack local de Amplify: entrar con TOTP y leer `sesion()` | `segundoFactor === true`. Si es `false`, se detiene US1 en AWS y se escala (research.md V-2) |
| 0.2 (V-2) | **(Marco)** repite 0.1 contra un preview | Igual |
| 0.3 (V-3) | `aws amplifygen3 local migration apply` con `20261219007400_valores_parametro_niveles.sql`, y después `aws amplifygen3 local db lint` | Aplica sin error y sin advertencias nuevas |
| 0.4 (V-3) | `adapters-aws/configuracion.test.ts`: como `anon`, `select=valor` en `valores_parametro` funciona y `select=cambiado_por` falla | Pasa. Si el lint rechaza los permisos por columna, se usa el plan B de V-3 |
| 0.5 (V-4) | Comando de instalación contra el stack local | Crea el operador. **(Marco)** valida los permisos contra el preview antes de producción |

## 1 · Pruebas automáticas (primero en lo crítico, FR-022)

```bash
pnpm lint && pnpm typecheck
pnpm parametros:generar --check   # catálogo, parametros_defecto, paises y valores_pais iguales
pnpm paises:validar               # cada config/paises/*.json contra el esquema y el catálogo
pnpm test                         # dominio (herencia con vectores), servidor, contrato en memoria
pnpm test:db                      # RLS del operador, valores_parametro, disparadores, conservación
pnpm test:docker                  # contrato contra PostgREST
```

| Área | Pruebas (citan su FR o SC) | Esperado |
|---|---|---|
| Herencia y rangos | `configuracion/resolver.test.ts` y `tests/db/parametros_herencia.test.sql`, generadas desde [vectores-herencia.json](./contracts/vectores-herencia.json) | Mismos resultados en el dominio y en SQL (FR-008 a FR-010, SC-002) |
| Validación por parámetro | Prueba que recorre **todo** el catálogo: fuera de rango, menos privado, nivel no autorizado y solo código | El 100 % se rechaza (SC-002) |
| Aislamiento del operador | `tests/db/operador_aislamiento.test.sql` | 0 filas y escrituras rechazadas en todas las tablas ciudadanas; la guardia de `pg_policies` está en verde (FR-005, SC-003) |
| Doble factor del operador | Middleware `sesionOperador`: sin factor → 401/403; sesión de demostración → 403; `factor_confirmado_en = null` → `es_operador()` falso | FR-001 |
| Rutas | Contrato del router: ninguna ruta crea un operador sin sesión, y no existe `/v1/operacion/**/opiniones` (ni comentarios, preguntas, casos o fotos) | FR-002, FR-005 |
| Disjuntos y último operador | `tests/db/operadores.test.sql` | FR-024, SC-008 |
| Marca de demostración | `tests/db/municipalidades_demostracion.test.sql`: no se puede cambiar, tampoco como `service_role`; no puede haber una segunda | FR-003 |
| Conservación | `cron.conservacion.test.ts` con el reloj adelantado, y `tests/db/conservacion_fotos.test.sql` | SC-007 |
| Perfil de país | `perfil-pais.test.ts` con `pe.json` y un `zz.json` de demostración solo en `tests/` | FR-015 a FR-017, SC-006 |
| Inventario | `tools/parametros/buscar-numeros.ts` sobre `specs/00[1-8]*/spec.md` | FR-018, SC-001 |

## 2 · Recorrido manual en el stack local

| # | Paso | Resultado esperado | US |
|---|---|---|---|
| 2.1 | Base vacía: `pnpm obravecina:instalar --correo operador@demo.example --nombre "Operación demo"` | Muestra el enlace una sola vez; código 0 | US1-1 |
| 2.2 | Repetir 2.1 | Código 3, "los operadores nuevos se invitan desde el panel" | US1-4 |
| 2.3 | Abrir el enlace: fijar contraseña, configurar TOTP y guardar los códigos | Recién entonces se ve `/operacion` | US1-2 |
| 2.4 | Sin sesión, `POST /api/v1/operacion/operadores` | 401 | US1-3 |
| 2.5 | Invitar a `operador2@demo.example`; el operador 2 entra y configura su factor; el operador 1 vuelve a entrar | El operador 1 ve el aviso del alta; está en `/operacion/auditoria` | US1-5 |
| 2.6 | Dar de baja al operador 2; después intentar dar de baja al operador 1 | La primera funciona; la segunda da 409 `ultimo_operador` y queda auditada | US1-6 |
| 2.7 | Crear "Municipalidad Demo Norte" (`pe`, sin demostración) e invitar a su administradora | Hereda los valores de `pe`; la administradora configura el factor y ve su panel vacío | US2-1, US2-2 |
| 2.8 | Crear otra municipalidad de demostración (las semillas ya tienen una) | 409 `demostracion_existente` | US2-4 |
| 2.9 | `PATCH` de la marca de demostración de "Municipalidad Demo Norte" | 409 `marca_demostracion_fija` y queda auditado | US2-5 |
| 2.10 | Con sesión de operador, `GET` directo a la Data API o PostgREST de `opiniones`, `casos`, `capturas?estado=eq.en_cuarentena` | 0 filas | US3-1 |
| 2.11 | Ficha de la municipalidad de demostración | Solo datos de alta, administradoras y configuración | US3-2 |
| 2.12 | Auditoría de la municipalidad de demostración desde la operación | Solo las entradas del propio operador | US3-3 |
| 2.13 | Reiniciar el doble factor de la única administradora de "Municipalidad Demo Norte" (motivo y canal); intentar lo mismo en una municipalidad con dos | Lo primero funciona y queda en las dos auditorías; lo segundo da 409 `otra_administradora` | US4 |
| 2.14 | Administradora de demostración: (a) poner `obra.puntos_max_activos` en 10 en una obra; (b) ponerlo en 40; (c) poner `opinion.comentario_max_caracteres` en 400; (d) intentar cambiar `opinion.huella_red_horas`; (e) volver al valor heredado en (a) | (a) Origen "Obra"; (b) 422 `fuera_de_rango` con el rango 3–30; (c) 422 `menos_privado` (solo puede bajar desde 280); (d) 422 `nivel_no_autorizado` (es de nivel instalación); (e) vuelve a 12 y queda auditado | US5 |
| 2.15 | Operador: estrechar `obra.puntos_max_activos` en la instalación a 5–8 | La obra de 2.14 muestra un aviso de ajuste; su auditoría tiene `configuracion.ajustada` | FR-009 |
| 2.16 | Reloj adelantado `fotos.cuarentena_max_dias` y llamar a la tarea `fotos_conservacion` | La foto sin moderar desaparece de la cola; hay una entrada `fotos.borradas_por_plazo` | US7-1 |
| 2.17 | Cerrar una obra, adelantar `fotos.aprobadas_tras_cierre_dias` y correr la tarea; repetir con la obra reabierta | Se borran y el time-lapse lo indica; con la obra reabierta no se borra nada | US7-2, SC-007 |
| 2.18 | Foto a 3 días o menos de su plazo | Aparece primero en la cola, con "Por vencer" | US7-4 |
| 2.19 | Reinicio de la demostración (`reiniciar_demostracion()` como `service_role`) | La configuración de la demostración vuelve a sus valores; los valores de la instalación no cambian | D-145 |

## 3 · Antes del PR

- `pnpm lint`, `pnpm typecheck` y `pnpm test` en verde; `pnpm test:db` y `pnpm test:docker` en
  verde o, si Docker no está disponible, anotados para el CI.
- Las filas de "Uso del skill aws-amplify" agregadas en `docs/build-log.md`.
- **(Marco)**: V-2 y V-4 contra un preview, y la actualización del ADR 0006 con el comando de
  instalación.

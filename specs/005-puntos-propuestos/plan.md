# Implementation Plan: Puntos propuestos por vecinos

**Branch**: `005-puntos-propuestos` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/005-puntos-propuestos/spec.md`

## Summary

Una vecina, sin cuenta, propone un punto de foto desde fuera de la obra. Envía la ubicación, el
rumbo de la cámara, una primera foto difuminada y un motivo corto. El servidor revisa otra vez la
distancia al borde del área, que el lugar esté fuera de la obra, la hora de captura y el cupo
semanal. Marca los posibles duplicados en las dos direcciones y entrega un código de propuesta.
En el panel, moderación o administración aprueba (con nombre público y ajuste opcional), fusiona
con un punto activo o rechaza con uno de cinco motivos. Aprobar crea el punto con su QR, y la foto
entra a la cola de moderación normal. El máximo de puntos activos por obra lo garantiza un
disparador en la base. La vecina sigue cada propuesta con su código hasta que se archiva.

La propuesta no guarda nada del teléfono. El cupo vive en un registro aparte, sin hora y sin
referencia a la propuesta. La ubicación y el motivo se anulan al archivar.

Base común: [001/plan.md](../001-captura-guiada/plan.md) y
[001/research.md](../001-captura-guiada/research.md) (D-01 a D-26), más D-41 y D-42 de la 003 y
D-50 a D-58 de la 004. Decisiones propias: [research.md](./research.md) (D-59 a D-71).

## Technical Context

**Language/Version**: TypeScript ~6.0 sobre Node.js 24.

**Primary Dependencies**: Las de la 001. No hay dependencias nuevas. La geometría sigue en
`packages/domain/src/geo.ts`, sin PostGIS (D-06). El identificador semanal reutiliza el ámbito
`propuesta_semana`, que ya existe (D-07). El filtro de datos personales es el de la 003 (D-42).
Las fotos usan `AlmacenFotos` y la revisión del servidor de la 002.

**Storage**: PostgreSQL con RLS. Tablas nuevas `propuestas_punto`, `cupos_propuesta` y
`valores_parametro` (esta última con el alcance mínimo de D-66). Columnas nuevas `origen` y
`propuesta_id` en `capturas`, donde `id_anonimo_dia` pasa a admitir nulo solo para
`origen = 'propuesta'`. Políticas y disparadores nuevos en `puntos_foto`, `capturas` y `obras`.
El `CHECK` de `auditoria.elemento_tipo` se amplía. En el teléfono, una entrada de tipo `propuesta`
en `cola_envio` y el almacén `mis_propuestas`. Detalle en [data-model.md](./data-model.md).

**Testing**: Vitest con fast-check para la geometría, el duplicado, el cupo y la semana. pgTAP para
RLS, el máximo con concurrencia, la separación del cupo y la auditoría. Playwright para la
propuesta de punta a punta, el panel y el idioma. El conjunto de duplicados de SC-003 va en
`tools/evaluacion/duplicados-propuestas.json`.

**Target Platform**: Igual que la 001: PWA, API Hono, Amplify en `us-east-2`, y el stack local con
PostgREST, SeaweedFS y Better Auth.

**Project Type**: Funcionalidad de vecinos y del panel dentro del monorepo (PWA y API).

**Performance Goals**: Una propuesta se completa en menos de 2 minutos en el 80% de los casos
(SC-001). La revisión de distancia, área y duplicado recorre decenas de puntos por obra en memoria
y responde en menos de 300 ms en el servidor local. La cola del panel carga en menos de 3 s con 4G,
como la 004 (SC-005).

**Constraints**:

- La propuesta no guarda token, identificador, IP ni huella. El cupo va en `cupos_propuesta`, sin
  hora ni referencia (FR-014, FR-019, D-61).
- El servidor vuelve a revisar distancia, área, hora de captura y cupo. El cupo se gasta solo al
  confirmar (FR-020, FR-021, D-67).
- La precisión del GPS se aplica del lado conservador. Una obra sin área no acepta propuestas
  (D-60).
- Las decisiones corren con la credencial del funcionario, a través de funciones
  `SECURITY INVOKER`. Políticas con `(select auth.uid())`, sin `SECURITY DEFINER` (D-64).
- El máximo de puntos activos se aplica en la base, con bloqueo de la obra (SC-006, D-64).
- Rechazar borra el objeto antes de confirmar (FR-009, como 004 D-52).
- La foto de una propuesta pendiente no vive más que `fotos.cuarentena_max_dias` (009 FR-019,
  D-70).
- El código se consulta por el cuerpo del pedido y se guarda con hash (D-62).
- Ningún SDK de nube fuera de `packages/adapters-*` (principio VI).
- No se toca el backlog diferido de pruebas de punta a punta de interfaz: mosaicos del mapa y CSP,
  verificación de la silueta (`K7MPQ2RX`), guía de brújula e inclinación en el teléfono,
  difuminado manual de zonas extra y estilo de estado activo de la encuesta.
- No se edita la especificación 009 en esta rama. Su inventario suma las dos claves nuevas y el
  nuevo defecto de `propuesta.atrasada_dias` fuera de esta rama (D-70, D-71).

**Scale/Scope**: Decenas de puntos y propuestas por obra. Cinco historias: proponer, revisiones
automáticas, decisión, estado para la vecina, límites.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple | Estado |
|---|---|---|
| I. Privacidad primero | Foto difuminada en el teléfono y revisada en el servidor (FR-002). La propuesta no se une al teléfono: el cupo va aparte, sin hora ni referencia (D-61). El motivo se filtra (D-42) y solo lo ve la municipalidad. Rechazar borra la foto. La foto pendiente sigue el plazo de cuarentena (D-70). Al archivar se anulan la ubicación y el motivo (D-69). El código va en el cuerpo, no en la URL. **Interpretación**: el principio dice que la ubicación del vecino se descarta. Aquí la ubicación guardada es la del **lugar propuesto**, que la vecina entrega a propósito para que sea un punto público. No queda unida a ninguna persona, y la especificación la fija así (FR-014). | ✅ con nota |
| II. Vecinos sin cuenta | Propuesta y consulta sin cuenta, con un código de propuesta. El panel sigue con doble factor; la excepción de demostración no cambia. | ✅ |
| III. Seguridad verificable | RLS en las tres tablas nuevas, una política por operación y rol. `anon` no escribe y no lee propuestas. Las decisiones corren con la credencial del funcionario. El máximo lo garantiza un disparador con bloqueo. Lectura solo ve. | ✅ |
| IV. La IA ayuda, no decide | Esta especificación no usa IA. El filtro es determinista y una persona decide cada propuesta. | ✅ |
| V. Sentimiento sobre la obra | No toca opiniones ni resultados. | ✅ |
| VI. Abierto y portable | Geometría en el dominio, sin PostGIS. Fotos por `AlmacenFotos`. La misma migración corre en Amplify y en el stack local. | ✅ |
| VII. Costo controlado | Sin IA ni servicios nuevos. La revisión recorre datos de la obra en memoria. | ✅ |
| VIII. Pruebas primero | Distancia, área, duplicado, cupo, permisos y máximo tienen prueba antes de implementarse (FR-017). Cada FR-### tiene una prueba con su ID (ver [quickstart.md](./quickstart.md)). | ✅ |
| IX. Bilingüe, claro y accesible | Textos de vecino y de panel, estados, errores y motivos en `es.ts` y `en.ts` (FR-016). Las acciones del panel funcionan con teclado. El mapa tiene alternativa en texto. | ✅ |
| X. Solo datos de demostración | Semillas en la municipalidad de demostración, con coordenadas generadas desde el área y sin direcciones reales. | ✅ |
| XI. Amplify como lo indican AWS y su skill | Migraciones nuevas en `migrations/`, compatibles con la anterior: columnas nullable y `CHECK` ampliados, sin editar las ya aplicadas. `db lint` en el CI. Al implementar, se consulta el skill de Amplify antes de tocar `amplify.jsonc`. Este plan no lo toca. | ✅ |
| XII. Agentes con límites | Este plan no despliega ni borra datos. El PR solo trae artefactos de especificación. | ✅ |
| XIII. Configurable con valores seguros | Todos los números salen del catálogo. Dos claves nuevas, de privacidad, solo hacia abajo. El cambio del máximo queda en la auditoría con el valor anterior y el nuevo, y vale desde la acción siguiente. Ningún parámetro alarga la vida de una foto sin moderar (D-70). | ✅ |

**Resultado**: pasa, con la nota del principio I. Re-evaluado después de la fase 1: sin cambios.

## Project Structure

### Documentation (this feature)

```text
specs/005-puntos-propuestos/
├── plan.md
├── research.md                    # D-59 a D-71
├── data-model.md
├── quickstart.md
├── contracts/propuestas.openapi.yaml
├── contracts/pantallas.md
└── tasks.md                       # /speckit-tasks
```

### Source Code (repository root)

```text
packages/domain/src/
├── geo.ts                         # + dentroDelArea, distanciaAlBordeM (D-60)
├── propuestas.ts                  # lugar, duplicado, transiciones, cupo, archivo (D-60 a D-69)
├── motivos-rechazo-propuesta.ts   # cinco motivos (D-71)
├── codigo-propuesta.ts            # generar, normalizar, hash (D-62)
├── panel-roles.ts                 # + puedeDecidirPropuesta, puedeCambiarMaximoPuntos
└── configuracion/catalogo.ts      # 8 claves del inventario + 2 nuevas (D-71)
server/src/
├── rutas/v1/propuestas.ts         # disponibilidad, reservar, confirmar, estado
├── rutas/v1/panel.ts              # cola, decisiones, puntos, máximo
└── rutas/cron.ts                  # cupos, reservas vencidas, archivo, área, fotos vencidas
apps/web/src/
├── propuesta/                     # /obras/:cui/proponer y /propuestas
├── cola/                          # entrada de tipo propuesta en cola_envio
├── panel/Propuestas.tsx           # de aviso a cola con acciones
├── i18n/es.ts
└── i18n/en.ts
migrations/                        # propuestas_punto, cupos_propuesta, valores_parametro,
                                   # capturas.origen, políticas, disparadores, auditoría
tools/evaluacion/duplicados-propuestas.json
```

**Structure Decision**: Igual que la 001 y la 004. La propuesta es otra zona de `apps/web` y otra
ruta de `server`. La base garantiza los permisos y el máximo. El dominio decide la geometría, el
duplicado y el cupo sin nube.

## Decisiones confirmadas (2026-12-18)

1. **D-66**: se crea `valores_parametro` con la forma de la 009, limitada por ahora a
   `obra.puntos_max_activos`, para que FR-026 funcione antes de la 009.
2. **D-70**: `propuesta.atrasada_dias` baja a 7 días por defecto, rango 3 a 14, para que la
   propuesta se resalte antes de que venza su foto (`fotos.cuarentena_max_dias`). Cambia en la 005.
   El inventario de la 009 se actualiza fuera de esta rama (checklist).
3. **Principio I**: se acepta la interpretación de la tabla de arriba. No hace falta enmendar la
   constitución.
4. **Agregados**: entrada en `/obras/:cui/proponer` y filtro de datos personales en el nombre
   público (D-64, D-71).

## Prerrequisitos fuera del código (los hace Marco)

- Nada que desplegar en este paso. No se corre `scripts/desplegar-preview.sh`.
- Las credenciales de AWS siguen fuera del repositorio. Este trabajo no las usa.

## Complexity Tracking

Sin violaciones de la constitución que justificar. La nota del principio I es una interpretación
que la especificación ya fija (FR-014), no una excepción.

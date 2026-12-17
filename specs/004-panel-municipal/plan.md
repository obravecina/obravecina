# Implementation Plan: Panel municipal y moderación

**Branch**: `docs/004-plan-tareas` | **Date**: 2026-12-17 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/004-panel-municipal/spec.md`

## Summary

Los funcionarios entran al panel con contraseña y un código de autenticación. Ven cada obra de su
municipalidad, moderan fotos y comentarios, deciden grupos sospechosos y publican respuestas
"nos dijeron, hicimos". La publicación escribe `respuesta.publicada` en `eventos_salida` en la
misma acción. Cada acto queda en una auditoría que solo admite altas. Los roles viven en
`roles_funcionario` y se leen en cada acción. Lectura solo ve, también en `grupos_sospechosos`.

La municipalidad de demostración sigue teniendo el botón sin doble factor. Además tiene un
funcionario de prueba con contraseña y código, para recorrer el inicio de sesión real. El
servicio de inicio de sesión vence a las 12 horas y no alarga ese tope. La IP y el navegador de
la sesión no entran a la auditoría y se borran al cerrar o vencer.

Base común: [001/plan.md](../001-captura-guiada/plan.md) y
[001/research.md](../001-captura-guiada/research.md) (D-01 a D-19). Decisiones propias:
[research.md](./research.md) (D-50 a D-58).

## Technical Context

**Language/Version**: TypeScript ~6.0 sobre Node.js 24.

**Primary Dependencies**: Las de la 001. El inicio de sesión sigue detrás de
`IdentidadFuncionarios` (D-18): Better Auth gestionado en Amplify y Better Auth propio en
Docker. El SDK no sale de `packages/adapters-*`. El borrado de fotos usa `AlmacenFotos.borrar`,
que ya existe.

**Storage**: PostgreSQL con RLS. Tablas nuevas `funcionarios`, `actividad_panel`, `respuestas`,
`eventos_salida` y `auditoria`. Columnas nuevas en `capturas` y en `roles_funcionario`. Políticas
nuevas sobre `grupos_sospechosos` y `opiniones`, sin editar la migración ya aplicada. El objeto
de la foto sigue en el almacén (`cuarentena/`, `revisadas/`, `aprobadas/`).

**Testing**: Vitest para roles, motivos, sesión y el evento. pgTAP para RLS, auditoría
solo-agregar y aislamiento. Playwright para el panel en español e inglés y para el teclado.

**Target Platform**: Igual que la 001: PWA, API Hono, Amplify en `us-east-2`, y el stack local
con PostgREST, SeaweedFS y Better Auth.

**Project Type**: Funcionalidad del panel dentro del monorepo (PWA y API).

**Performance Goals**: La vista de una obra carga en menos de 3 segundos con datos móviles 4G
(SC-005). Aprobar una foto es una acción desde la fila de la cola (SC-004).

**Constraints**:

- Roles solo en `roles_funcionario`. La credencial no los lleva (FR-017).
- Lectura tiene `SELECT` y no puede actualizar `grupos_sospechosos` ni el estado de sus opiniones
  (FR-037). Las políticas usan `(select auth.uid())`. Sin `SECURITY DEFINER`.
- Auditoría solo-agregar. El nombre se quita al vencer el plazo. El reinicio de demostración es
  la única baja, y solo de esa municipalidad (FR-015, FR-026, FR-032).
- Doble factor obligatorio, salvo el botón de la municipalidad de demostración (FR-024). El
  funcionario de prueba sí lo usa (FR-038).
- El servicio de inicio de sesión vence a las 12 horas y el uso no alarga ese tope (FR-034).
- La IP y el navegador no se copian a la auditoría ni a analítica, y se borran con la sesión
  (FR-035).
- Ningún SDK de nube fuera de `packages/adapters-*` (principio VI).
- Rechazar una foto borra el objeto en la misma acción, antes de confirmar (FR-008).
- Publicar escribe exactamente un `respuesta.publicada`. Un borrador, una edición o un retiro no
  lo escriben (FR-036).

**Scale/Scope**: Un panel por municipalidad, con las colas de la obra y la auditoría filtrable.
Las colas de preguntas y de puntos propuestos se cuentan aquí; sus acciones llegan con las
especificaciones 005 y 006.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple | Estado |
|---|---|---|
| I. Privacidad primero | La foto rechazada se borra del almacén. La nota interna y el motivo no salen a la página pública. La IP y el navegador de la sesión no entran a la auditoría y se borran al cerrar o vencer. | ✅ |
| II. Vecinos sin cuenta | El panel es solo de funcionarios. El doble factor es obligatorio. La única excepción sigue siendo el botón de la municipalidad de demostración. El funcionario de prueba usa código de autenticación. | ✅ |
| III. Seguridad verificable | RLS con `(select auth.uid())`, una política por operación y rol, sin `SECURITY DEFINER`. Lectura no actualiza grupos. La auditoría no se edita ni se borra desde el panel. Los permisos se vuelven a leer en cada acción. | ✅ |
| IV. La IA ayuda, no decide | La versión en inglés se propone y una persona la aprueba antes de publicarla. Publicar la respuesta es esa aprobación: no hay un rol `aprobador` aparte. | ✅ |
| V. Sentimiento sobre la obra | El panel muestra los agregados de la 003, con la regla de `opinion.minimo_publicar`. Los grupos separados se ven como advertencia. | ✅ |
| VI. Abierto y portable | Identidad, borrado de fotos y purga de sesiones van por puertos. Los SDK quedan en los adaptadores. La misma migración corre en Amplify, en el stack local y, después, en Google Cloud. | ✅ |
| VII. Costo controlado | La traducción al inglés solo se pide cuando la municipalidad la activó. No se llama a la IA al guardar un borrador. | ✅ |
| VIII. Pruebas primero | Permisos, aislamiento, rechazo con borrado y el evento de salida tienen prueba antes de la implementación (FR-021). Cada FR-### tiene una prueba con su ID. | ✅ |
| IX. Bilingüe, claro y accesible | Textos del panel en `es.ts` y `en.ts`. Teclado y WCAG 2.2 AA (FR-019, FR-020). | ✅ |
| X. Solo datos de demostración | Semillas y pruebas usan la municipalidad de demostración. Las credenciales del funcionario de prueba no entran al repositorio. | ✅ |
| XI. Amplify como lo indican AWS y su skill | Migración nueva, compatible con la anterior. Políticas con `(select auth.uid())`, sin `SECURITY DEFINER`. El tope de 12 horas se fija en `backend.auth` y el servidor aplica el valor de la municipalidad. Al implementar, se consulta el skill de Amplify antes de tocar `amplify.jsonc`. | ✅ |
| XII. Agentes con límites | Este plan no despliega ni borra datos. El PR solo trae artefactos de especificación. | ✅ |
| XIII. Configurable con valores seguros | Inactividad, tope de sesión, nota interna y largo de la respuesta salen del catálogo. El tope de 12 horas es el máximo del rango y nadie puede subirlo. | ✅ |

**Resultado**: pasa. Re-evaluado después de la fase 1: sin cambios.

## Project Structure

### Documentation (this feature)

```text
specs/004-panel-municipal/
├── plan.md
├── research.md          # D-50 a D-58
├── data-model.md
├── quickstart.md
├── contracts/panel.openapi.yaml
├── contracts/pantallas.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
packages/domain/src/
├── panel-roles.ts               # los tres roles y qué puede hacer cada uno (D-50)
├── motivos-rechazo.ts           # lista cerrada de cinco (D-52)
└── respuestas.ts                # borrador, publicar, editar, retirar, evento (D-53)
packages/ports/src/index.ts      # IdentidadFuncionarios ampliado (D-51, D-54)
packages/adapters-aws/           # sesión de 12 h, purga y borrado; sin SDK fuera de aquí
packages/adapters-local/         # lo mismo sobre Better Auth propio y SeaweedFS
server/src/
├── middleware/segundo-factor.ts # ya exige el segundo factor; se completa con inactividad
├── rutas/v1/panel.ts
└── rutas/cron.ts                # purga de sesiones y reinicio de demostración
apps/web/src/panel/              # pantallas; textos solo por el catálogo
apps/web/src/i18n/es.ts
apps/web/src/i18n/en.ts
migrations/                      # funcionarios, actividad, respuestas, eventos, auditoría, RLS
amplify.jsonc                    # session.expiresIn y session.updateAge en 43200 (D-51)
```

**Structure Decision**: Igual que la 001. El panel es otra zona de `apps/web` y otra ruta de
`server`. La base sigue siendo la garantía de los roles: el cambio de una foto, de un grupo o de
una respuesta corre con la credencial del funcionario, no con `service_role`, para que la
política se aplique en cada pedido (D-55).

## Prerrequisitos fuera del código (los hace Marco)

- Fijar el vencimiento en el entorno ya desplegado, cuando toque desplegar. Este plan solo deja
  el valor en `amplify.jsonc`. No se corre `scripts/desplegar-preview.sh`.
- Crear en la municipalidad de demostración al funcionario de prueba y entregar la contraseña y
  el alta del código por un canal que no sea el repositorio (FR-038).
- Las credenciales de AWS siguen fuera del repositorio. Este trabajo no las usa.

## Complexity Tracking

Sin violaciones de la constitución que justificar.

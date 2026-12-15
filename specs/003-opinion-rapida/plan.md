# Implementation Plan: Opinión de 10 segundos

**Branch**: `003-opinion-rapida` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/003-opinion-rapida/spec.md`

## Summary

Después de enviar la foto, el vecino da una calificación de 1 a 5, marca hasta `opinion.temas_max_por_opinion`
temas de su municipalidad y, si quiere, deja un comentario, todo en 10 segundos. El servidor valida que hubo
una captura real sin guardar la unión con ella y aplica una opinión por teléfono, punto y semana
con un identificador que rota. Filtra nombres, DNI y teléfonos del comentario y lo deja solo para
la moderación municipal. Los resultados se calculan en vistas que imponen la regla de `opinion.minimo_publicar`
opiniones en las últimas `opinion.ventana_semanas` semanas. Una huella de red temporal
(`opinion.huella_red_horas`) separa los grupos
coordinados sin bloquear a nadie. La adopción de puntos por correo queda para el piloto (fuera del MVP).

Base común: [001/plan.md](../001-captura-guiada/plan.md) y
[001/research.md](../001-captura-guiada/research.md) (D-01 a D-16). Decisiones propias:
[research.md](./research.md) (D-40 a D-49).

## Technical Context

**Language/Version**: TypeScript ~6.0 sobre Node.js 24.

**Primary Dependencies**: Las de la 001, más la criptografía de Node (`node:crypto`: HMAC). La
adopción, con AES-256-GCM y el puerto `Notificador`, queda para el piloto (D-48).

**Storage**: Las tablas `temas`, `opiniones`, `huellas_opinion`, `grupos_sospechosos`, y las vistas de resultados ([data-model.md](./data-model.md)).

**Testing**:

- Vitest con fast-check: semana de Lima, identificador semanal, filtro de datos personales,
  umbrales de grupos y regla de 10.
- pgTAP: RLS de comentarios, vistas con la regla de 10, borrado de huellas.
- Playwright: el flujo de 10 segundos y la accesibilidad de la escala.

**Target Platform**: Igual que la 001.

**Project Type**: Funcionalidad de la PWA y la API dentro del monorepo.

**Performance Goals**: La pantalla aparece de inmediato después del envío; registrar la opinión y
detectar grupos tarda menos de 300 ms en el servidor.

**Constraints**:

- Ningún dato que identifique al teléfono de forma permanente (FR-007).
- La IP nunca se guarda ni se registra (FR-019).
- El comentario nunca es público (FR-009).
- Regla de `opinion.minimo_publicar` en la base (D-45).
- El filtro de datos personales no usa IA (D-42).

**Scale/Scope**: Hasta unas 1000 opiniones por semana en el piloto; hasta 8 temas por
municipalidad.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple | Estado |
|---|---|---|
| I. Privacidad primero | Identificador semanal con clave que se borra; sin unión con la captura; IP solo como huella de `opinion.huella_red_horas`; comentario filtrado sin original; el MVP no guarda correos. | ✅ |
| II. Vecinos sin cuenta | Opinión sin cuenta y sin contacto. | ✅ |
| III. Seguridad verificable | RLS con comentarios solo para la municipalidad; `anon` solo lee vistas; límites de envío. | ✅ |
| IV. La IA ayuda, no decide | No hay IA en esta especificación; el filtro es determinista. | ✅ n/a |
| V. Sentimiento sobre la obra | La escala pregunta por la obra; las metas y los resultados son agregados, nunca sobre personas. | ✅ |
| VI. Abierto y portable | Reglas en el dominio; vistas SQL estándar; sin SDK de nube en el núcleo. | ✅ |
| VII. Costo controlado | Detección por consulta acotada a un punto y un día; sin IA. | ✅ |
| VIII. Pruebas primero | Los límites de envío (FR-006) y el filtro (FR-008) se prueban antes (FR-018). | ✅ |
| IX. Bilingüe, claro y accesible | Temas con texto es/en; escala con etiquetas y teclado (FR-014). | ✅ |
| X a XII | Semillas de demostración; migraciones con RLS; nada se despliega. | ✅ |
| XIII. Configurable con valores seguros | Cada número de comportamiento se lee del catálogo de parámetros (001/research.md D-17) por su clave; las pruebas usan los valores por defecto del catálogo, no literales. | ✅ |

**Resultado**: pasa. Re-evaluado después de la fase 1: sin cambios.

## Project Structure

### Documentation (this feature)

```text
specs/003-opinion-rapida/
├── plan.md
├── research.md          # D-40 a D-49
├── data-model.md
├── quickstart.md
├── contracts/opinion.openapi.yaml
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
packages/domain/src/
├── opiniones.ts                 # reemplaza la regla actual (D-41)
├── semana-lima.ts
├── filtro-datos-personales.ts   # D-42; lo reutilizan 005 y 006
├── grupos-coordinados.ts        # D-44
└── resultados.ts                # opinion.minimo_publicar y opinion.ventana_semanas
packages/ports/src/index.ts      # RepositorioOpiniones (actualizado), RepositorioTemas,
server/src/
├── rutas/v1/opiniones.ts
├── rutas/v1/resultados.ts
├── middleware/sin-ip-en-registros.ts
└── cron/                        # huellas vencidas
apps/web/src/opinion/            # pantalla de 10 s, escala, temas, comentario
migrations/                      # temas, opiniones, huellas, grupos, vistas
tools/evaluacion/comentarios.json
```

**Structure Decision**: Igual que la 001. El filtro de datos personales va en el dominio porque
lo comparten 003, 005 y 006.

## Prerrequisitos fuera del código (los hace Marco)

- Ninguno propio de la 003 en el MVP. La adopción por correo (D-48), con sus secretos y el
  proveedor de correo, queda para el piloto.

## Complexity Tracking

Sin violaciones de la constitución que justificar.

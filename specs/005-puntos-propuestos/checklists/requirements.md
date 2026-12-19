# Specification Quality Checklist: Puntos propuestos por vecinos

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-14
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Notes

- "Dirección" se interpreta como la dirección hacia la que mira la cámara, por la regla de
  duplicados en grados; queda anotado en Assumptions.
- Las decisiones abiertas (qué pasa con una obra en su máximo de puntos, quién ve la propuesta
  pendiente) las confirmó `/speckit-clarify` en la sesión del 2026-12-14.
- La sesión del 2026-12-18 cerró ocho decisiones más: dónde vive el identificador del cupo
  semanal, qué propuestas gastan cupo, la revalidación de las propuestas enviadas sin conexión,
  qué es desactivar un punto, los duplicados entre propuestas pendientes, el cambio de área, la
  vigencia del código y quién cambia el máximo de puntos. Quedan en FR-019 a FR-026, con
  escenarios, casos borde, entidades y SC-007 y SC-008.
- FR-006 se alineó con los roles de la especificación 004: moderación o administración deciden
  propuestas.
- Pendiente fuera de esta especificación (no se edita `specs/009` en la rama
  `005-puntos-propuestos`). El inventario de la especificación 009 debe:
  - sumar `propuesta.cupo_retencion_semanas` (2 semanas, rango 1–2, I, ↓, 005 FR-019);
  - sumar `propuesta.codigo_consulta_dias` (90 días, rango 30–180, M, ↓, 005 FR-025);
  - cambiar `propuesta.atrasada_dias` de 30 días (rango 7–90) a 7 días (rango 3–14), para que no
    supere `fotos.cuarentena_max_dias` (research.md D-70).
- El plan (2026-12-18) confirmó: `valores_parametro` con la forma de la 009, limitada a
  `obra.puntos_max_activos` (D-66); la interpretación del principio I sobre la ubicación del lugar
  propuesto; la entrada `/obras/:cui/proponer` y el filtro de datos personales en el nombre
  público.

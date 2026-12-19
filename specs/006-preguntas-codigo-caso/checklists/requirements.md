# Specification Quality Checklist: Preguntas con código de caso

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

- La descripción nombra la IA como parte del comportamiento; la especificación no elige modelo
  ni proveedor (queda para el plan, detrás de un puerto).
- La historia 7 (agrupar preguntas) está marcada como opcional en el MVP, como pide la
  descripción.
- Las decisiones abiertas (cómo se detectan los temas sensibles sin la IA, si las respuestas son
  públicas, cuándo se cierra un caso) las confirma `/speckit-clarify`.

## Pendiente para la 009

- Sumar al inventario de parámetros de la 009 las dos claves nuevas de la 006 (research.md
  D-92), sin editar la 009 en esta rama:
  - `caso.retencion_dias`: 90 días; 30–180; municipalidad; ↓ (solo bajar); 006 FR-026.
  - `caso.respuesta_objetivo_dias`: 3 días; 1–10; municipalidad; 006 FR-029.
- Las claves `caso.pregunta_max_caracteres`, `caso.preguntas_por_telefono_dia` y
  `caso.cierre_sin_reaccion_dias` (y `ia.tope_mensual_usd`, por D-79) ya están en el
  inventario: solo entran al catálogo del código.
- El perfil de país de la 009 (FR-015) debe absorber `packages/domain/src/datos/perfil-pais-pe.json`
  (D-81).

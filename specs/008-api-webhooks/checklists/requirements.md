# Specification Quality Checklist: Contrato de API y webhooks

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

- Esta especificación describe un contrato para equipos técnicos que integran otros sistemas. Las
  rutas, los nombres de eventos, la firma HMAC-SHA256 y OpenAPI 3.1 son el producto que reciben,
  no detalles de implementación; por eso se nombran. No se elige lenguaje, framework ni base de
  datos.
- Las decisiones abiertas (cómo se autentican los clientes, si la lectura es pública) las confirma
  `/speckit-clarify`.

## Seguimiento para 009

No se edita `specs/009` en esta fase. La 009 debe incorporar lo siguiente a su inventario de
parámetros (research.md D-127; plan.md «Seguimiento para 009»). Mientras tanto, la prueba
`tests/parametros/inventario.test.ts` compara las tres claves nuevas con `INVENTARIO_008`.

- [ ] `webhook.timeout_envio_seg` · 10 s · 2–10 s · instalación · sin sentido de privacidad ·
      008 Clarificaciones (SSRF), D-112, D-114
- [ ] `obra.area_max_vertices` · 500 · 4–2000 · instalación · — · 008 Clarificaciones (área), D-123
- [ ] `obra.area_max_km2` · 25 (decimal) · 0,01–500 · instalación · — · 008 Clarificaciones
      (área), D-123
- [ ] Confirmar que las 5 filas ya inventariadas (`webhook.reintentos_max_horas`,
      `webhook.rotacion_secreto_horas`, `webhook.tolerancia_marca_tiempo_min`,
      `api.limite_sin_clave_por_min`, `api.limite_con_clave_por_min`) citan D-127.

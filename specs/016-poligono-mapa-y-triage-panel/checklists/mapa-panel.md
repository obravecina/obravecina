# Checklist de requisitos: mapa, triage, costo y accesibilidad (016)

**Purpose**: Probar la calidad de los requisitos del área en el mapa y del triage del panel (no la
implementación)
**Created**: 2026-12-21
**Feature**: [spec.md](../spec.md)

## Contrato y costo

- [x] CHK001 ¿Está justificada la elección entre extender `/mapa/puntos` y un endpoint aparte, con costo y caché? [Clarity, Clarifications]
- [x] CHK002 ¿Está dicho que `/mapa/puntos` no cambia? [Consistency, Spec §FR-004]
- [x] CHK003 ¿Están definidas las respuestas para obra sin área, `inactiva` e inexistente? [Completeness, Spec §FR-001]
- [x] CHK004 ¿Están cuantificados la caché y la revalidación (`max-age`, `ETag`, `304`)? [Clarity, Spec §FR-002]
- [x] CHK005 ¿Hay un criterio medible de «una sola vez por obra»? [Measurability, Spec §FR-005, SC-001]

## Privacidad y mismo origen

- [x] CHK006 ¿Está explícito que el pedido del área no lleva datos del vecino? [Spec §FR-003]
- [x] CHK007 ¿Está explícito que no hay orígenes nuevos (014)? [Spec §FR-009, SC-002]
- [x] CHK008 ¿Está explícito que la cola nunca lleva el texto del borrador? [Spec §FR-012, SC-005]

## Mapa

- [x] CHK009 ¿El orden de capas (calles < área < marcadores) está definido? [Clarity, Spec §FR-006]
- [x] CHK010 ¿Está definido que el área no es interactiva? [Spec §FR-007]
- [x] CHK011 ¿Está definido el comportamiento si falla el pedido del área? [Edge Case, Spec §FR-008]
- [x] CHK012 ¿El uso en el minimapa respeta las props de la 011? [Consistency, Spec §FR-010]

## Triage

- [x] CHK013 ¿La regla de vencimiento es la misma que la de `vencido` y del mini-KPI de la 013? [Consistency, Spec §FR-011, §FR-015, SC-003]
- [x] CHK014 ¿Están definidos los estados en los que se muestra o no el vencimiento? [Completeness, Spec §FR-014]
- [x] CHK015 ¿Están definidos los tres valores del chip y su regla? [Clarity, Clarifications, P-1]
- [x] CHK022 ¿La etiqueta y la ayuda de «Ficha disponible» evitan que se lea como un caso ya respondido? [Clarity, Spec §FR-016]
- [x] CHK016 ¿Está definido que no se agregan columnas a la fila de la 013? [Consistency, Spec §FR-017]

## Accesibilidad (WCAG 2.2 AA)

- [x] CHK017 ¿La vencida se transmite con texto e ícono, no solo color (1.4.1)? [Spec §FR-014]
- [x] CHK018 ¿El borde del área tiene un contraste mínimo cuantificado (1.4.11)? [Spec §FR-006]
- [x] CHK019 ¿El triage forma parte del nombre accesible de la fila? [Spec §FR-018]
- [x] CHK020 ¿Hay una alternativa textual al polígono (lista «Por obra» de la 013)? [Clarifications]

## Base de datos

- [x] CHK021 ¿La migración es aditiva, conserva `security_invoker` y evita `SECURITY DEFINER`? [Spec §FR-011, §FR-020]

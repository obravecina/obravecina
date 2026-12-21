# Checklist de requisitos: seguridad del HTML (014)

**Purpose**: Probar la calidad de los requisitos de la política (OWASP ASVS 5.0 N2, capítulo V3)
**Created**: 2026-12-21
**Feature**: [spec.md](../spec.md)

## Completitud

- [x] CHK001 ¿Está listada cada directiva CSP con sus fuentes exactas? [Spec §FR-002]
- [x] CHK002 ¿Está prohibido explícitamente `'unsafe-inline'`, `'unsafe-eval'` y todo comodín? [Spec §FR-003]
- [x] CHK003 ¿Está definido cómo llega la política a cada forma de servir el HTML (estático, SW, servidor)? [Clarifications, §FR-004, §FR-005, §FR-008]
- [x] CHK004 ¿Está definido el único origen externo permitido y cómo se configura? [Spec §FR-006]
- [x] CHK005 ¿Está definida la `Permissions-Policy` con lo concedido y lo negado? [Spec §FR-007]
- [x] CHK006 ¿Está definida la conducta en desarrollo para no romper React Refresh? [Edge Case]

## Coherencia

- [x] CHK007 ¿Queda explícito que `cabecerasMarco` no cambia y cómo se prueba? [Spec §FR-009, §SC-003]
- [x] CHK008 ¿Las directivas cubren MapLibre, PMTiles, glifos `.pbf`, ONNX/WASM, workers, `uqr` y la copia sin conexión? [Clarifications, §FR-010]
- [x] CHK009 ¿Las siluetas firmadas y la subida firmada quedan cubiertas en `img-src` y `connect-src`? [Clarifications, §FR-002]

## Medibilidad

- [x] CHK010 ¿Hay un criterio objetivo de «cero violaciones» y «cero terceros»? [Spec §SC-001, §SC-002]
- [x] CHK011 ¿Hay una verificación automática en el CI del `dist/`? [Spec §FR-013]

## Riesgos y huecos

- [x] CHK012 ¿Está documentado el riesgo de la primera visita sin `frame-ancestors`? [Plan, «Riesgo aceptado»]
- [x] CHK013 ¿Está decidido qué hacer con la diferencia entre `spa_fallback` de `amplify.jsonc` y el parche del manifiesto del script? [D-196: opción «a», Marco, 2026-12-21]
- [x] CHK016 ¿Está definido que el despliegue falla de forma explícita sin el origen de S3 y que los builds de CI, local y Docker no? [Spec §FR-016, §FR-017]
- [x] CHK017 ¿Está explícito que la meta no lleva `frame-ancestors` y que el service worker no pisa `cabecerasMarco`? [Spec §FR-009, §FR-018]
- [ ] CHK015 ¿Está confirmado en `preview` qué rutas salen del estático y cuáles de Hono? [Gap → SC-004, verificación de Marco]
- [x] CHK014 ¿Está definido qué pasa con un origen inválido o ausente en el build? [Edge Case, §FR-006]

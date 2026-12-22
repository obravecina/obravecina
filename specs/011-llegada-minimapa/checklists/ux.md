# Checklist de requisitos: experiencia, accesibilidad e idiomas (011)

**Purpose**: Probar la calidad de los requisitos de la llegada (no la implementación)
**Created**: 2026-12-21
**Feature**: [spec.md](../spec.md)

## Completitud

- [x] CHK001 ¿Están definidos los textos de los tres estados del indicador y de los tres avisos (lejos, sin ubicación, buscando)? [Completeness, Spec §FR-005, §FR-009]
- [x] CHK002 ¿Está definido qué pasa sin WebGL? [Edge Case, Spec §FR-010]
- [x] CHK003 ¿Está definido el comportamiento con el punto `inactivo`? [Edge Case]
- [x] CHK004 ¿Está definido el destino exacto de «Ver en el mapa»? [Completeness, Spec §FR-008]

## Claridad

- [x] CHK005 ¿El formato de distancia (m por debajo de 1000 m, km con un decimal) es explícito? [Clarity, Spec §FR-004]
- [x] CHK006 ¿La condición de «Listo para capturar» es la misma que la del botón, sin ambigüedad? [Clarity, Spec §FR-005]
- [x] CHK007 ¿El umbral de «Acercándote» está cuantificado? [Clarity, Clarifications, D-163]

## Accesibilidad (WCAG 2.2 AA)

- [x] CHK008 ¿El indicador transmite el estado sin depender solo del color (1.4.1)? [Spec §FR-006]
- [x] CHK009 ¿Los cambios de estado se anuncian sin repetir cada segundo (4.1.3)? [Spec §FR-006]
- [x] CHK010 ¿El minimapa tiene nombre accesible y no atrapa el foco ni el desplazamiento (2.1.2)? [Spec §FR-011, §FR-012]
- [x] CHK011 ¿Se respeta «reducir movimiento» (2.3.3)? [Spec §FR-011]
- [x] CHK012 ¿Está definido el contraste mínimo del círculo del radio sobre el fondo del mapa (1.4.11, 3:1)? [Fijado en `estilo.ts` (`COLOR_BORDE_RADIO_PUNTO = '#0b2a5b'`, `--marino`, contraste > 7,8:1) y verificado en `estilo.test.ts` y `Llegada.test.tsx`]

## Idiomas (principio IX)

- [x] CHK013 ¿Todos los textos nuevos están en `es.ts` y `en.ts`? [Spec §FR-013]
- [x] CHK014 ¿El cambio de idioma no recrea el mapa? [Edge Case]

## Privacidad

- [x] CHK015 ¿Está explícito que ningún pedido lleva la ubicación del vecino? [Spec §FR-002]

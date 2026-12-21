# Checklist de requisitos: privacidad y seguridad de la simulación (012)

**Purpose**: Probar que los requisitos protegen los principios I, III, V, VIII y X
**Created**: 2026-12-21
**Feature**: [spec.md](../spec.md)

## Privacidad (principio I)

- [x] CHK001 ¿Está prohibido explícitamente todo envío, incluidas las URL de subida firmadas? [Spec §FR-007]
- [x] CHK002 ¿Está prohibido explícitamente guardar la foto en `cola_envio`, en fotos por difuminar y en OPFS? [Spec §FR-008]
- [x] CHK003 ¿Está definido que la foto se libera al salir a mitad de camino? [Edge Case, Spec §FR-008]
- [x] CHK004 ¿Está prohibido leer la ubicación? [Spec §FR-009]
- [x] CHK005 ¿Está definido qué pasa si el difuminado falla (descartar, no «pendiente»)? [Spec §FR-006, Edge Case]

## Seguridad verificable (principio III)

- [x] CHK006 ¿La marca de demostración la decide el servidor y no el cliente? [Spec §FR-001, Clarifications]
- [x] CHK007 ¿Está definido el comportamiento ante error, 404 y sin red (falla cerrado)? [Spec §FR-002]
- [x] CHK008 ¿La ruta directa repite la verificación? [Spec §FR-003]
- [x] CHK009 ¿Está explícito que la captura real y la validación del servidor no cambian? [Spec §FR-010]

## Pruebas primero (principio VIII)

- [x] CHK010 ¿Está explícito que `sin-difuminado-falso.sh` no cambia? [Spec §FR-011]
- [x] CHK011 ¿Los criterios de éxito miden pedidos y almacenamiento de forma objetiva? [Spec §SC-001]

## Honestidad y datos (principios V y X)

- [x] CHK012 ¿La etiqueta de simulación es permanente y accesible? [Spec §FR-004]
- [x] CHK013 ¿Está prohibido opinar desde la simulación? [Spec §FR-012]
- [x] CHK014 ¿El botón queda limitado a obras con la marca inmutable de demostración? [Spec §FR-001, §FR-002]

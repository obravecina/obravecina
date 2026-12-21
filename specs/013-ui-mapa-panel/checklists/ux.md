# Checklist de requisitos: experiencia y accesibilidad (013)

**Purpose**: Probar la calidad de los requisitos de `/mapa` y del panel
**Created**: 2026-12-21
**Feature**: [spec.md](../spec.md)

## Completitud

- [x] CHK001 ¿Está definido el valor por defecto del selector en cada estado de ubicación? [Spec §FR-002]
- [x] CHK002 ¿Está definido qué pasa con la elección cuando llega la ubicación? [Spec §FR-002, Clarifications]
- [x] CHK003 ¿Están definidos los cuatro estados de la barra sin conexión? [Spec §FR-006]
- [x] CHK004 ¿Está definida la fórmula de cada mini-KPI? [Spec §FR-013, Clarifications]
- [x] CHK005 ¿Está definido el orden de gravedad del chip de categoría? [Spec §FR-017]
- [x] CHK006 ¿Está definido el estado vacío tras filtrar? [Edge Case]

## Claridad

- [x] CHK007 ¿«~60/40» y el punto de quiebre de 64rem son explícitos? [Spec §FR-007]
- [x] CHK008 ¿«Acento rojo sutil» está definido como borde y texto, no solo color? [Spec §FR-015]

## Accesibilidad (WCAG 2.2 AA)

- [x] CHK009 ¿El selector y los filtros exponen su estado (presionado/deshabilitado con motivo)? [Spec §FR-001, §FR-003, §FR-014]
- [x] CHK010 ¿La urgencia no depende solo del color (1.4.1)? [Spec §FR-015]
- [x] CHK011 ¿La etiqueta EN/ES tiene nombre accesible completo? [Spec §FR-018]
- [x] CHK012 ¿El reflujo a 320 px y el texto al 200 % están cubiertos (1.4.4, 1.4.10)? [Edge Case, SC-002]
- [x] CHK013 ¿La franja ámbar tiene contraste medible? [Spec §FR-019]
- [x] CHK014 ¿El (i) de la atribución tiene nombre accesible y el texto corto queda visible? [Spec §FR-008]

## Permisos y alcance

- [x] CHK015 ¿Está explícito que ninguna ruta cambia y que la visibilidad por rol se conserva? [Spec §FR-010 a §FR-012]
- [x] CHK016 ¿Está explícito que no hay cambios de backend ni de base? [Spec §FR-021]

# Checklist de requisitos: seguridad, datos y sin conexión (015)

**Purpose**: Probar la calidad de los requisitos de datos, permisos, mismo origen y copia sin
conexión (no la implementación)
**Created**: 2026-12-21
**Feature**: [spec.md](../spec.md)

## Mismo origen y CSP (014)

- [x] CHK001 ¿La regla de ruta aceptada está escrita como patrón exacto, sin depender de `rutaMismoOrigen`? [Clarity, Spec §FR-002]
- [x] CHK002 ¿Está dicho en qué capas se valida la ruta (dominio, base, web)? [Completeness, Clarifications, Spec §FR-002, §FR-007, §FR-014]
- [x] CHK003 ¿Está explícito que ningún pedido nuevo sale a otro origen, incluido el `HEAD` de `/operacion`? [Coverage, Spec §FR-019]
- [x] CHK004 ¿Queda claro que `connect-src 'self'` no cambia? [Consistency, Spec §FR-019, 014]

## Base de datos

- [x] CHK005 ¿La migración es aditiva y compatible con el código anterior? [Completeness, Spec §FR-001]
- [x] CHK006 ¿Está prohibido `SECURITY DEFINER` y definido el uso de `(select auth.uid())` si hiciera falta una política? [Spec §FR-003]
- [x] CHK007 ¿La regla «todo o nada» de ruta, `bbox` y bytes está definida? [Clarity, Spec §FR-002]
- [x] CHK008 ¿Están cuantificados los rangos del `bbox` (longitud, latitud, orden)? [Clarity, Spec §FR-002]

## Permisos y auditoría

- [x] CHK009 ¿Está definido quién puede vincular y quitar el mapa? [Completeness, Clarifications]
- [x] CHK010 ¿Las acciones quedan en la auditoría de la instalación y en la municipal, con nombre de acción? [Spec §FR-006]
- [x] CHK011 ¿Está definido qué datos expone `/mapa/zonas` y cuáles nunca? [Clarity, Spec §FR-004]

## Privacidad

- [x] CHK012 ¿Está explícito que la elección de zona no envía la ubicación del vecino? [Spec §FR-014, Clarifications]

## Sin conexión

- [x] CHK013 ¿La clave de la copia (municipalidad + versión) está definida? [Clarity, Spec §FR-017]
- [x] CHK014 ¿Está definido qué pasa con la copia guardada antes de la 015? [Edge Case, Spec §FR-017]
- [x] CHK015 ¿Está definido que una descarga cortada nunca reemplaza la copia anterior? [Spec §FR-018, SC-005]
- [x] CHK016 ¿Está definido cómo se elige la zona sin red? [Spec §FR-017, US3-2]

## Script y repositorio

- [x] CHK017 ¿Están listadas las 6 capas y las 2 propiedades que se validan? [Clarity, Spec §FR-012]
- [x] CHK018 ¿Está definido qué hace el script si la validación falla? [Spec §FR-012]
- [x] CHK019 ¿Hay un criterio verificable de que ningún `.pmtiles` nuevo entra a Git? [Spec §FR-013, SC-006]

## Fuera de alcance

- [x] CHK020 ¿El worker remoto y el bucket o CDN separado están marcados como Fase 2? [Scope, Alcance]

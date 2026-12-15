# Quickstart: validar el difuminado

Requisitos y preparación iguales a los de [001/quickstart.md](../001-captura-guiada/quickstart.md).
Además, los modelos de la versión vigente en `apps/web/public/modelos/` (se descargan con
`pnpm modelos:obtener`, que verifica su SHA-256).


Los escenarios usan los valores por defecto del catálogo de parámetros (especificación 009,
principio XIII). Una prueba que cambia un valor lo dice de forma explícita.

## Escenarios

| # | Qué probar | Cómo | Resultado esperado |
|---|---|---|---|
| 1 | Caras y placas cubiertas, con margen (FR-001, FR-002) | `pnpm test --grep "FR-001\|FR-002"` | Las fotos sintéticas de prueba salen con todas las zonas cubiertas y un 25% de margen. |
| 2 | Caras lejanas por mosaicos (FR-003, FR-017) | `pnpm test --grep "FR-003\|FR-017"` | Una cara de 25 px en una foto de 4000 px queda cubierta. |
| 3 | Sin metadatos y con tamaño máximo (FR-006, SC-004) | `pnpm test --grep FR-006` | El archivo no tiene EXIF, XMP ni IPTC; lado mayor de 2048 px o menos. |
| 4 | Falla cerrada (FR-007, SC-005) | `pnpm test:e2e --grep FR-007` | Con un modelo de huella alterada, no se sube nada; la foto queda pendiente y se borra a las 24 h con aviso. |
| 5 | Modelos verificados (FR-008) | `pnpm test --grep FR-008` | Un modelo con otra huella se rechaza antes de usarlo. |
| 6 | Zonas del vecino (FR-005) | `pnpm test:e2e --grep FR-005` | El vecino agrega y deshace sus zonas; no puede quitar las automáticas. |
| 7 | Revisión del servidor (FR-009, FR-010, FR-011) | `pnpm test --grep "FR-009\|FR-010\|FR-011"` | Una foto con una cara sin cubrir sale "corregida en servidor"; el original recibido se borra; ninguna captura sin revisar llega a moderación. |
| 8 | Rendimiento (FR-004, SC-003) | `pnpm test:e2e --grep SC-003` con CPU limitada; prueba manual en el teléfono de referencia | Menos de 4 s en el 90% de las fotos; la interfaz responde durante el proceso. |
| 9 | Metas de detección (FR-014, SC-001, SC-002) | `pnpm evaluacion` (requiere el bucket de evaluación, D-39) | Al menos 98% de caras de más de 20 px y 95% de placas legibles cubiertas. Si LPD-YuNet no llega al 95%, el resultado se publica tal cual y rige el escenario 10. |
| 10 | Detector de placas bajo la meta (FR-018) | `pnpm test --grep FR-018` y `pnpm test:e2e --grep FR-018` | Con el detector marcado `bajo_meta`, las placas se siguen difuminando, la captura queda marcada con la versión del detector y el aviso aparece en es y en. |
| 11 | Muestra temprana de placas (T043) | `pnpm evaluacion:muestra` (requiere la muestra en el bucket de evaluación, D-39) | Cobertura de LPD-YuNet en 20 a 30 fotos con placas peruanas, publicada tal cual en `docs/modelos/placas.md`. |

## Comprobación final

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e
```

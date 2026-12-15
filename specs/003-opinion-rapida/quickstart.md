# Quickstart: validar la opinión de 10 segundos

Requisitos y preparación iguales a los de [001/quickstart.md](../001-captura-guiada/quickstart.md).
Las semillas de demostración traen temas base y un punto con 9 opiniones en las últimas 4
semanas.


Los escenarios usan los valores por defecto del catálogo de parámetros (especificación 009,
principio XIII). Una prueba que cambia un valor lo dice de forma explícita.

## Escenarios

| # | Qué probar | Cómo | Resultado esperado |
|---|---|---|---|
| 1 | Opinar después de la foto (FR-001 a FR-004, SC-001) | `pnpm test:e2e --grep "FR-001\|FR-003\|SC-001"` | Aparece la pantalla; con solo la calificación se envía en menos de 10 s; "Ahora no" no afecta la foto. |
| 2 | Una por semana (FR-006, FR-025) | `pnpm test --grep "FR-006\|FR-025"` y la prueba e2e | El segundo intento responde 409; la app salta la opinión y muestra "¡Gracias por la foto!"; la semana siguiente se acepta con otro identificador. |
| 3 | Filtro de datos personales (FR-008, SC-004) | `pnpm test --grep FR-008` y `pnpm evaluacion:comentarios` | "987654321" y "Juan Pérez" quedan como "[dato oculto]"; al menos 99% de DNI y teléfonos y 90% de nombres. |
| 4 | Regla de 10 (FR-010, FR-022, FR-023, SC-005) | `pnpm test:db --grep "FR-010\|FR-022\|FR-023"` | Con 9 opiniones, cifras nulas; con 10, cifras y base; la obra suma sus puntos. |
| 5 | Opiniones coordinadas (FR-011, FR-020, SC-006, SC-007) | `pnpm test --grep "FR-011\|FR-020"` | 25 iguales desde 2 redes se separan; 30 teléfonos distintos en un mismo WiFi no generan aviso. |
| 6 | Huellas que vencen (FR-019, SC-008) | `pnpm test:db --grep FR-019` | Después de 48 h (reloj adelantado), no quedan huellas ni claves del día. |
| 7 | Comentarios privados (FR-009) | `pnpm test:db --grep FR-009` | `anon` no puede leer ningún comentario; un funcionario de otra municipalidad tampoco. |
| 8 | Accesibilidad de la escala (FR-014) | `pnpm test:e2e --grep FR-014` | Cada valor tiene etiqueta; se usa con teclado y lector de pantalla; axe sin errores críticos. |
| 9 | Adopción (FR-015 a FR-017) | Fuera del MVP: piloto | En el MVP no existen la tabla `adopciones` ni las rutas `/v1/adopciones*`, y ninguna pantalla pide un correo. |

## Comprobación final

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm test:db && pnpm test:e2e
```

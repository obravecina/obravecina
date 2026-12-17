# Quickstart: validar el panel municipal

Requisitos y preparación iguales a los de [001/quickstart.md](../001-captura-guiada/quickstart.md).
Hacen falta las migraciones de la 001, la 002 y la 003. Las semillas traen dos municipalidades de
demostración, una obra con cola y un grupo sospechoso.

Los escenarios usan los valores por defecto del catálogo (especificación 009 y las dos claves
nuevas de research.md D-58). El funcionario de prueba de las pruebas se crea en memoria: su
contraseña y su secreto no están en el repositorio (FR-038).

No se despliega y no se corre `scripts/desplegar-preview.sh`.

## Escenarios

| # | Qué probar | Cómo | Resultado esperado |
|---|---|---|---|
| 1 | Doble factor antes de ver datos (FR-001, FR-003, FR-022, SC-002) | `pnpm test --grep "FR-001\|FR-003\|FR-022"` | Sin el código no hay datos. El primer ingreso obliga a configurarlo y muestra los códigos de recuperación una sola vez. |
| 2 | Tope de 12 horas, inactividad e IP (FR-004, FR-033, FR-034, FR-035, SC-010) | `pnpm test --grep "FR-034\|FR-035\|SC-010"` | Ninguna sesión guardada pasa de 12 horas. A los 30 minutos sin uso hay que entrar otra vez. La IP y el navegador no están en la auditoría y desaparecen al cerrar o en la pasada del cron. FR-035 corre en la prueba de purga de T012 (`pnpm test`); no hay una prueba pgTAP con ese nombre. |
| 3 | Botón de demostración (FR-024, FR-025, FR-026, SC-008) | `pnpm test:e2e --grep "FR-024\|FR-025"` | Entra sin contraseña, ve el aviso de reinicio, no invita y no lee otra municipalidad. El cron devuelve el estado inicial. |
| 4 | Funcionario de prueba (FR-038) | `pnpm test:e2e --grep FR-038` | Entra con contraseña y código, con rol de moderación, solo a la municipalidad de demostración. El reinicio no borra la cuenta. |
| 5 | Vista de la obra (FR-005, FR-006, FR-011, SC-005) | `pnpm test:e2e --grep "FR-005\|FR-006"` | Promedio, tendencia, puntos sin fotos y cuatro contadores. Con menos de 10 opiniones no hay cifra. La vista responde en menos de 3 s en el servidor local. |
| 6 | Rechazar una foto (FR-007, FR-008, FR-010, SC-012) | `pnpm test --grep FR-008` y `pnpm test:db --grep FR-008` | Solo los cinco motivos. El objeto se borra antes de confirmar. "borrosa o mal encuadrada" queda contable. La nota no sale en la respuesta pública. La segunda persona recibe 409. SC-004 se anota con una persona, no en CI. |
| 7 | Comentarios y grupos (FR-009, FR-037, SC-011) | `pnpm test --grep FR-009` y `pnpm test:db --grep "FR-037\|SC-011"` | Lectura ve el grupo y no lo cambia. Moderación y administración deciden. El comentario aprobado no es público. |
| 8 | Respuestas y evento (FR-012, FR-013, FR-028, FR-029, FR-030, FR-036, SC-013) | `pnpm test --grep "FR-012\|FR-036"` | El borrador no es público y no escribe evento. Publicar escribe uno. Editar y retirar no escriben otro. El inglés publicado exige aprobación. |
| 9 | Auditoría (FR-014, FR-015, FR-031, FR-032, SC-003, SC-009) | `pnpm test:db --grep "FR-015\|FR-032"` | Cada acto tiene su entrada. Nadie la edita. Al vencer el plazo se va el nombre y queda la acción. |
| 10 | Aislamiento y roles (FR-016, FR-017, FR-018, FR-021, SC-001, SC-006) | `pnpm test:db --grep "FR-016\|FR-017\|FR-018"` | Otra municipalidad responde como si no existiera. Quitar el rol vale en la acción siguiente. La credencial no trae el rol. |
| 11 | Idioma y teclado (FR-019, FR-020, SC-007) | `pnpm test:e2e --grep "FR-019\|FR-020"` | El navegador en inglés muestra el panel en inglés. Se aprueba una foto con teclado. SC-007 se anota con cinco personas sobre la semilla; no es una prueba de CI. |

## Comprobación final

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm test:db && pnpm test:e2e
```

Las pruebas de permiso y de aislamiento tienen que existir, y fallar, antes de la implementación
que las pone verdes (FR-021).

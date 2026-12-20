# Contrato: comando de instalación

Crea el primer operador de una instalación (US1; FR-002; research.md D-134). **Solo lo corre
Marco** o quien tenga acceso a la infraestructura de la instalación. Ningún agente lo ejecuta
(principio XII): se suma a la lista del ADR 0006 y de `CLAUDE.md`. Las pruebas lo invocan contra
el stack local con adaptadores en memoria o locales.

## Uso

```text
pnpm obravecina:instalar --correo <correo> --nombre <nombre>
pnpm obravecina:instalar --reiniciar-factor <correo> --motivo <texto>
```

| Opción | Regla |
|---|---|
| `--correo` | correo válido de 3 a 254 caracteres; en la base se guarda en minúsculas |
| `--nombre` | 1 a 120 caracteres |
| `--reiniciar-factor` | correo de un operador existente |
| `--motivo` | 10 a 280 caracteres; obligatorio con `--reiniciar-factor` |

Entorno: el mismo que el servidor para la identidad (`AMPLIFY_BACKEND_URL` y la firma SigV4 de una
identidad del proyecto con `amplifygen3:Connect` en AWS; `BETTER_AUTH_SECRET` y `DATABASE_URL` en
local o Docker). Ningún secreto va en argumentos ni en el repositorio.

## Comportamiento

| Caso | Efecto | Salida | Código |
|---|---|---|---|
| Sin operadores activos | Crea la cuenta (`invitar`) y la fila `operadores` (`invitado`, `invitado_por = null`), y escribe `operador.instalado` en `auditoria_instalacion` | Muestra **una sola vez** el enlace de primer ingreso, de vida corta; no se escribe en registros ni en archivos | 0 |
| Ya hay un operador activo | Nada | "Los operadores nuevos se invitan desde el panel de operación" (es/en según `LANG`) | 3 |
| El correo es de una funcionaria | Nada (D-132) | Mensaje de conflicto | 4 |
| `--reiniciar-factor` con un solo operador activo, que es el del correo | `reiniciarSegundoFactor`, `factor_confirmado_en = null` y `operador.factor_reiniciado` con motivo `comando_instalacion` + `--motivo` | Indica que debe configurar el factor de nuevo al entrar | 0 |
| `--reiniciar-factor` con otro operador activo | Nada | "Pide a otro operador que lo reinicie desde el panel" | 5 |
| Error de identidad o de base | Nada a medias: si la identidad falla, no se escribe la fila; si falla la fila, se da de baja la cuenta recién creada | Mensaje sin datos sensibles | 1 |

## Primer ingreso

El enlace lleva a `/operacion/entrar`. Ahí, con el flujo de 004, la persona:

1. fija su contraseña;
2. configura TOTP;
3. guarda sus códigos de recuperación.

Después el servidor escribe `factor_confirmado_en` y `estado = 'activo'`. Antes de eso el panel
de operación responde 403 y `es_operador()` es falso (D-133).

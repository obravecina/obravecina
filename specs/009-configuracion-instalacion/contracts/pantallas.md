# Contrato: pantallas de la 009

Todas las cadenas salen de `apps/web/src/i18n/{es,en}.ts` (principio IX; FR-021). Meta WCAG 2.2
AA: foco visible, etiquetas en cada control y mensajes de error asociados al campo. Rutas de la
SPA (las de la API están en los `.openapi.yaml`).

## Panel de operación (`/operacion`)

| Ruta | Qué muestra | Acciones | FR / US |
|---|---|---|---|
| `/operacion/entrar` | Ingreso con contraseña y código. En el primer ingreso: fijar contraseña, configurar TOTP y guardar los códigos de recuperación | Entrar | FR-001, US1-2 |
| `/operacion` | Avisos de altas de operadores sin ver (banner); accesos a municipalidades, operadores, configuración y auditoría | Marcar aviso visto | FR-023 |
| `/operacion/municipalidades` | Lista: nombre, país y marca de demostración | Crear municipalidad (nombre, país, casilla "de demostración" solo en el alta, desactivada si ya hay una) | FR-003, US2 |
| `/operacion/municipalidades/:id` | Datos de alta, administradoras (nombre, correo y estado) y valores de configuración resueltos (solo lectura). **No hay pestañas de opiniones, comentarios, preguntas, casos ni fotos** | Invitar a la primera administradora; reiniciar el doble factor (solo con una administradora activa: formulario con motivo y canal, y confirmación) | US2-2, US3-2, US4 |
| `/operacion/operadores` | Operadores y su estado | Invitar; dar de baja (desactivado y explicado si es el último activo) | FR-023, FR-024 |
| `/operacion/configuracion` | Pantalla de configuración, nivel instalación | ver abajo | US5 |
| `/operacion/auditoria` | Auditoría de la instalación, con filtro por acción | — | FR-006 |

## Pantalla de configuración (compartida; research.md D-144)

En el panel municipal está en `/panel/configuracion` (nivel municipalidad),
`/panel/obras/:id/configuracion` (obra) y `/panel/obras/:id/puntos/:pid/configuracion` (punto). En
la operación está en `/operacion/configuracion`.

Por parámetro:

- su nombre y explicación (`parametros.<clave>.nombre` y `.ayuda`);
- el valor vigente con su unidad;
- una etiqueta de origen (`configuracion.origen.<nivel>`: Código, País, Instalación,
  Municipalidad, Obra, Punto);
- el rango permitido para este nivel, con el sentido de privacidad si lo tiene ("solo puede
  bajar" o "solo puede subir");
- si el valor quedó ajustado por un nivel de arriba, un aviso con el valor propio y el que rige.

Controles, si `puedeCambiar`:

- un campo numérico con `min`, `max` y `step` (`step = 1` para los enteros), o una lista para los
  textos;
- "Guardar";
- "Volver al valor heredado", si hay un valor propio;
- "Rango para los niveles de abajo", opcional y plegado.

Sin permiso, todo es de solo lectura, con el texto "Solo la administración puede cambiar estos
valores" (US5-6). Los parámetros de "solo código" se muestran con el texto "Se cambia en el
código" y sin controles.

La pantalla agrupa por prefijo (`captura`, `difuminado`, `opinion`, `panel`, `fotos`,
`propuesta`, `obra`, `caso`, `ia`, `publica`, `webhook`, `api`, `auditoria`, `demo` y `cron`) y
tiene un buscador por nombre o clave (SC-005).

Errores 422: el mensaje dice el rango permitido o el motivo (`menos_privado`: "Este valor solo
puede ir hacia más privacidad").

## Cola de moderación de fotos (004, ampliada)

Las fotos con `por_vencer` van primero, con la etiqueta "Por vencer" y la fecha `vence_en`
(US7-4).

## Time-lapse (007, ampliado)

Si `borrados_por_plazo` tiene filas de la obra, se muestra el aviso "N fotos se borraron por el
plazo de conservación" con la fecha (US7-2).

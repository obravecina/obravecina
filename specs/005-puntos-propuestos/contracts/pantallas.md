# Contrato de pantallas: puntos propuestos

Rutas de la PWA. Todos los textos salen del catálogo es/en (FR-016). `?lang=es|en` y el selector
valen en todas. Los códigos de error de [propuestas.openapi.yaml](./propuestas.openapi.yaml) se
traducen con `errores.propuestas.<codigo>`. Las pantallas no tocan el backlog diferido: no cambian
los mosaicos del mapa ni la CSP, la verificación de la silueta, la guía de brújula e inclinación,
el difuminado manual extra ni el estilo de estado activo de la encuesta.

## Vecinos

| Ruta | Qué garantiza |
|---|---|
| `/obras/:cui/proponer` | Antes de empezar consulta la disponibilidad. Sin área o con la obra cerrada: lo explica y no deja seguir. En el máximo: aviso de FR-012 con "Seguir" y "Volver". Si `mis_propuestas` ya tiene una de esta obra y semana, muestra "Ya propusiste un punto para esta obra esta semana" (ayuda local; decide el servidor). Muestra siempre "No ingreses a la obra" (FR-002). No pide dirección postal (FR-001). |
| (paso) Ubicación | Espera hasta `captura.espera_gps_s`. Muestra en el mapa el área de la obra y la posición. Con resultado `dentro`: "Por tu seguridad, propón un lugar fuera de la obra". Con `lejos`: "Este lugar está demasiado lejos de la obra". Con `impreciso`: pide esperar o moverse. En esos tres casos no hay botón para continuar (FR-003). |
| (paso) Rumbo y foto | Con brújula: toma el rumbo del teléfono al disparar. Sin brújula: "Toca en el mapa hacia dónde mira la cámara" y guarda `rumboOrigen = mapa`. La foto pasa por el mismo difuminado de la 002; si falla, queda pendiente y no se envía. |
| (paso) Motivo | Una línea, con contador hasta `propuesta.motivo_max_caracteres`. Aviso: "No escribas nombres, DNI ni teléfonos; se ocultan". |
| (paso) Enviado | Muestra el código en grupos de cuatro, con "Copiar" y "Guardar en Mis propuestas" (automático). Si quedó en la cola sin conexión: "Se enviará cuando tengas señal" y aparece en `/pendientes`, como las capturas. |
| `/propuestas` | "Mis propuestas": lista local con el último estado consultado (FR-005). Consulta el estado de todos los códigos en un solo pedido. Las no aceptadas al llegar muestran su motivo sin código (FR-021). Campo "Tengo un código" para consultar uno de otro teléfono (historia 4). |
| (detalle de una propuesta) | Estado y, si fue rechazada, el motivo en el idioma activo. Si fue aprobada o fusionada: enlace a `/p/:codigo` para tomar la siguiente foto. Archivada: "Propuesta archivada" y, si hay, el enlace. Nunca muestra foto, motivo ni ubicación (FR-010, FR-025). |
| `/p/:codigo` y `/mapa` (enlaces nuevos) | Enlace "Proponer un punto en esta obra" hacia `/obras/:cui/proponer`, hasta que la 007 lo agregue a la página de la obra (D-71). En un punto inactivo, el aviso de la 001 no cambia. |

## Panel

| Ruta | Quién | Qué garantiza |
|---|---|---|
| `/panel/obras/:id/propuestas` | Los tres ven; moderación y administración deciden | Reemplaza el aviso de la 004 por la cola real. Orden: por vencer primero, luego atrasadas, luego por antigüedad. Cada fila: foto revisada, motivo filtrado, mapa con área, puntos activos y la propuesta con su rumbo, marca "Posible duplicado" con el parecido al lado, "No cumple el área nueva", "Atrasada", "Foto vencida". Contador "N de M puntos activos". |
| (acción) Aprobar | Moderación y administración | Pide el nombre público (obligatorio, con contador). "Ajustar" deja mover el punto y girar el rumbo en el mapa; un ajuste dentro de la obra o demasiado lejos se marca en rojo y no se puede guardar. Con la obra en su máximo, el botón abre "Fusionar o desactivar otro punto" en lugar de aprobar (FR-012). |
| (acción) Fusionar | Moderación y administración | Elige un punto activo de la obra; el parecido aparece primero. Si el parecido es otra propuesta pendiente, ofrece ir a decidir esa (FR-023). |
| (acción) Rechazar | Moderación y administración | Uno de los cinco motivos y nota opcional. Con "No cumple el área nueva" sugiere el motivo según la regla (FR-024). Confirma que la foto se borra. |
| (acción) Desactivar o reactivar punto | Moderación y administración | Desde la lista de puntos de la obra y desde el diálogo de máximo. Explica que se conservan las fotos y que el QR deja de aceptar fotos nuevas (FR-022). Reactivar se deshabilita sin cupo. |
| (ajuste) Máximo de puntos | Solo administración | Campo numérico con el rango del catálogo y los activos actuales; no deja bajar del número de activos (FR-026). Moderación y lectura lo ven sin poder cambiarlo. |

El teclado llega a aprobar, fusionar, rechazar y desactivar sin ratón (WCAG 2.2 AA, como la 004
FR-020). El mapa tiene una alternativa en texto: distancia al borde, rumbo en grados y punto
parecido.

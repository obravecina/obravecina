# Contrato de pantallas: panel municipal

Rutas de la PWA. Todos los textos salen del catálogo es/en (FR-019). `?lang=es|en` y el selector
valen en todas. Los códigos de error de [panel.openapi.yaml](./panel.openapi.yaml) se traducen
con `errores.panel.<codigo>`.

| Ruta | Quién | Qué garantiza |
|---|---|---|
| `/panel/entrar` | Cualquiera | Correo, contraseña y código. No muestra datos antes del segundo factor (FR-001). El botón "Entrar como funcionario de demostración" solo abre la municipalidad marcada (FR-024). Aviso de la política de privacidad de la sesión, en los dos idiomas (FR-033). |
| `/panel` | Los tres roles | Obras de su municipalidad. Otra municipalidad no se lista (FR-016). |
| `/panel/obras/:id` | Los tres roles | Preocupaciones, tendencia, puntos sin fotos y cuatro contadores (FR-005, FR-006, FR-011). La advertencia de grupo se ve; el control de decidirlo no se muestra a lectura (FR-037). |
| `/panel/obras/:id/fotos` | Los tres ven; moderación y administración actúan | Orden de FR-007. Aprobar, difuminar o rechazar con uno de los cinco motivos y nota opcional (FR-008). Lectura no tiene esas acciones. |
| `/panel/obras/:id/comentarios` | Igual que las fotos | Aprobar o rechazar (FR-009). El comentario no se ofrece como público. |
| `/panel/obras/:id/respuestas` | Lectura ve las publicadas; moderación y administración redactan | Borrador no público. Publicar es la aprobación (FR-012). Si el inglés está activo, se muestra la propuesta y hace falta aprobarla (FR-029). |
| `/panel/obras/:id/preguntas` y `/panel/obras/:id/propuestas` | Los tres roles | Muestran el pendiente. La decisión llega con las especificaciones 006 y 005. |
| `/panel/auditoria` | Administración, y el botón de demostración | Filtro por obra, persona y acción (FR-015). No hay editar ni borrar. Moderación, lectura y el funcionario de prueba reciben el mismo rechazo que si la pantalla no existiera para ellos. |
| `/panel/funcionarios` | Administración | Invitar, dar de baja, cambiar rol, reiniciar el segundo factor (FR-002, FR-023). El botón de demostración no entra (FR-025). |

La sesión muestra el aviso "Modo demostración: los datos se reinician cada 6 horas" cuando viene
del botón (historia 2). El funcionario de prueba no muestra ese atajo: entra por la pantalla de
siempre, con código (FR-038).

El teclado llega a aprobar o rechazar sin ratón (FR-020). Una obra vacía explica cada bloque sin
dejar la pantalla en error.

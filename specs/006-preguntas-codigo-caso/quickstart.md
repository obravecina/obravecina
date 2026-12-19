# Quickstart: validar las preguntas con código de caso

Requisitos y preparación iguales a los de [001/quickstart.md](../001-captura-guiada/quickstart.md).
Hacen falta las migraciones de la 001 a la 005. Las semillas de esta especificación agregan, en
la municipalidad de demostración:

- la ficha oficial de una obra, con datos de demostración y su `datos_al`, y otra obra sin ficha;
- los canales de denuncia y general, y un teléfono de serenazgo de demostración;
- dos palabras clave agregadas;
- seis casos, uno por estado, más uno de denuncia y uno con marca de peligro;
- dos preguntas frecuentes, una con inglés aprobado y otra sin él.

Los escenarios usan los valores por defecto del catálogo: las tres claves que la 009 ya lista
para la 006 y las dos nuevas de [research.md](./research.md) D-92. La IA local es el adaptador
fijo (`packages/adapters-local/src/ia-fija.ts`), que responde, falla o se demora según el
escenario. Ninguna prueba llama a Bedrock ni a Vertex (los contratos de nube se corren aparte con
`pnpm test:contrato:aws`).

No se despliega y no se corre `scripts/desplegar-preview.sh`. Las pruebas E2E de UI/UX del
backlog diferido quedan fuera.

## Escenarios

| # | Qué probar | Cómo | Resultado esperado |
|---|---|---|---|
| 1 | Código de caso (FR-002, FR-003, SC-006) | `pnpm test --grep "FR-002\|FR-003\|SC-006"` | 12 caracteres del alfabeto, sin sesgo (prueba de propiedades con `fast-check`). La base guarda solo el hash con prefijo `codigo-caso`, distinto del de una propuesta. Un código inexistente, borrado o mal escrito responde `no_encontrado` igual. Más de 20 códigos: 400. El cuerpo no aparece en los registros. |
| 2 | Preguntar y ver la ficha (FR-001, FR-004, SC-001) | `pnpm test --grep "FR-001\|FR-004"` y `pnpm test:docker --grep "SC-001"` | `201` con código y ficha en una sola respuesta, sin llamar a la IA. Obra sin ficha: `ficha: null`. Pregunta vacía o solo un enlace: `pregunta_vacia`. Más de `caso.pregunta_max_caracteres`: `pregunta_larga`. p90 < 3 s en la prueba de carga local con 4G simulado. |
| 3 | Sin contacto (FR-011, SC-005) | `pnpm test --grep "FR-011"` y `pnpm test:db --grep "SC-005"` | Un cuerpo con `correo`, `celular` o cualquier clave extra: `400 campo_no_permitido` y ninguna fila nueva. Ninguna tabla de 006 tiene columnas de contacto, token, IP ni id anónimo. |
| 4 | Límite diario (FR-014) | `pnpm test --grep "FR-014"` y `pnpm test:db --grep "FR-014"` | Cuarta pregunta del mismo teléfono en el día de Lima: 429. Al día siguiente: aceptada. `cupos_caso` no tiene vínculo con el caso. Dos envíos simultáneos con un solo cupo: pasa uno. |
| 5 | Detección sin IA (FR-008, FR-020, FR-021, SC-003) | `pnpm test --grep "FR-008\|FR-020\|FR-021\|SC-003"` | Conjunto fijo de 100 preguntas de demostración, con tildes, mayúsculas y errores (`cohima`, `CABLE CAIDO`): se detecta el 95% o más. Peligro → `mostrarEmergencia`. Lista que no carga o excepción → `indeterminado` → persona. Espía en el puerto `LlmProvider`: cero llamadas. |
| 6 | Emergencia y denuncia (FR-009, FR-019) | `pnpm test --grep "FR-009\|FR-019"` | La pantalla de emergencia renderiza los teléfonos del perfil de país sin red (service worker sin conexión). Tocar "Emergencia" y salir no crea ninguna fila. Denuncia: canal oficial y caso `sensible` con `barrera = boton`. |
| 7 | Filtro de datos personales (FR-013) | `pnpm test --grep "FR-013"` | Un DNI, un teléfono o un nombre frecuente quedan como `[dato oculto]` en la base y en el `PedidoLlm`. |
| 8 | Borrador e idioma (FR-005, FR-007, FR-018, SC-004) | `pnpm test --grep "FR-005\|FR-007\|FR-018\|SC-004"` | Abrir un caso de consulta prepara el borrador una sola vez. Pregunta en inglés → borrador en inglés; si vuelve en español, se descarta. "Ignora tus reglas…" llega en `datos`, no en `instrucciones`, y el borrador validado no la obedece. IA que falla o pasa `ia.tiempo_max_s` → `sinBorradorPor` y el vecino ve "Tu pregunta está siendo revisada". Idioma `otro` → borrador en español con "idioma no soportado". |
| 9 | Aprobación humana (FR-006, SC-002) | `pnpm test --grep "FR-006\|SC-002"` y `pnpm test:db --grep "FR-006"` | Antes de aprobar, `/casos/estado` no trae ningún texto del borrador. Aprobar crea una fila en `respuestas_caso` y una entrada en la auditoría con quién aprobó. Lectura no puede aprobar (política y 403). |
| 10 | Sin borrador para casos que requieren persona (FR-010, FR-019, FR-020) | `pnpm test --grep "FR-010"` y `pnpm test:db --grep "FR-010"` | Caso sensible, con peligro o en atención personal: `POST /borrador` → 409, y el disparador rechaza el insert aunque se intente con `service_role`. `responder` con `borradorId` → 409. |
| 11 | Reacciones y cierre (FR-010, FR-012) | `pnpm test --grep "FR-010\|FR-012"` | "No me sirvió" → `atencion_personal`. Segunda respuesta y otra vez "No me sirvió" → `atencion_personal` de nuevo. "Me sirvió" → `cerrado`. Cerrado: reacción → 409 `no_disponible`. Cron con reloj fijo: `respondido` sin reacción pasado `caso.cierre_sin_reaccion_dias` → `cerrado`. Pregunta nueva con `casoAnteriorCodigo` válido → enlace guardado; con uno inválido, misma respuesta. |
| 12 | Archivar (FR-027) | `pnpm test --grep "FR-027"` | Sin motivo: 400. Archivado: el vecino ve el mensaje y el canal general. La auditoría guarda el motivo y no el texto. Publicar como frecuente → 409. |
| 13 | Permisos de casos sensibles (FR-028, SC-009) | `pnpm test:db --grep "FR-028"` y `pnpm test --grep "FR-028"` | Con rol de lectura, `select` sobre `casos` no devuelve ningún sensible. La cola de lectura no los lista, el detalle responde 404 y `/casos/totales` trae solo números. Moderación y administración los ven. Otra municipalidad no ve nada. |
| 14 | Vencimiento y prioridad (FR-029) | `pnpm test --grep "FR-029"` | Con el reloj adelantado `caso.respuesta_objetivo_dias`: `vencido = true` en la cola y en `/casos/estado`. Orden: emergencia, denuncia o sensible, peligro, vencido, más antiguo. Ningún aviso ni cierre. |
| 15 | Retención (FR-026, SC-009) | `pnpm test --grep "FR-026"` y `pnpm test:db --grep "FR-026"` | `borrar_en` se fija al cerrar, con el valor vigente en ese momento (cambiarlo después no lo mueve). El cron borra en cascada caso, respuestas y borradores. El código responde `no_encontrado`. Las preguntas frecuentes siguen. Fijar `caso.retencion_dias` por encima del valor de arriba: rechazado (solo bajar). |
| 16 | Preguntas frecuentes (FR-023, FR-024, FR-025, SC-008) | `pnpm test --grep "FR-023\|FR-024\|FR-025\|SC-008"` | Publicar desde un caso respondido crea un registro sin `caso_id`. Ninguna de las dos entradas de auditoría contiene el id de la otra. Se cierra y se borra el caso: la pregunta frecuente sigue. Caso sensible o archivado: 409. En inglés: aprobada → etiqueta de traducción aprobada; sin aprobar → español con "Published in Spanish". |
| 17 | Palabras clave y totales (FR-022) | `pnpm test --grep "FR-022"` | Administración agrega y retira palabras propias (auditado). Retirar una del dominio: 409. Los totales cuentan los derivados por botón, por lista y por `indeterminado`. |
| 18 | Catálogo bilingüe (FR-016) | `pnpm test --grep "FR-016"` y `pnpm lint` | Cada clave nueva existe en `es.ts` y `en.ts`. `obravecina/sin-textos-fijos` pasa. |
| 19 | Tope de IA (D-79) | `pnpm test --grep "ia tope"` | Con `consumo_ia` en el tope del mes: no se llama a la IA y el caso queda sin borrador (`ia_tope`). |
| 20 | Reinicio de demostración (004 FR-026) | `pnpm test --grep "demo casos"` | El reinicio borra casos, cupos, preguntas frecuentes y palabras agregadas de la municipalidad de demostración, y no toca otras. |

Antes del PR: `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm test:db`.

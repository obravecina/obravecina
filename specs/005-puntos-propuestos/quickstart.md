# Quickstart: validar los puntos propuestos

Requisitos y preparación iguales a los de [001/quickstart.md](../001-captura-guiada/quickstart.md).
Hacen falta las migraciones de la 001 a la 004. Las semillas de esta especificación agregan, en la
municipalidad de demostración, una obra con área (polígono), tres puntos activos, un máximo de 4
puntos y cuatro propuestas en revisión (una válida, una con rumbo desviado, una marcada como
posible duplicado y una para rechazar), además de una obra en su máximo.

Los escenarios usan los valores por defecto del catálogo (inventario de la 009 y las dos claves
nuevas de research.md D-71). Las coordenadas de prueba se generan con `geo.desplazar` desde el
borde del área, sin direcciones reales (principio X).

No se despliega y no se corre `scripts/desplegar-preview.sh`.

## Escenarios

| # | Qué probar | Cómo | Resultado esperado |
|---|---|---|---|
| 1 | Distancia y área (FR-003, SC-002) | `pnpm test --grep "FR-003\|SC-002"` | 250 m fuera: aceptada. 350 m: `demasiado_lejos`. Dentro: `dentro_de_la_obra`. Con precisión que cruza el borde: `ubicacion_imprecisa`. Huecos del polígono cuentan como fuera. Pruebas de propiedades contra haversine. |
| 2 | Duplicados (FR-004, FR-023, SC-003) | `pnpm test --grep "FR-004\|FR-023\|SC-003"` | 10 m y 20°: marcada, con el punto al lado. 10 m y 90°: sin marca. Dos propuestas pendientes: marca en las dos. Aprobar una pasa la marca de la otra al punto nuevo. Rechazarla recalcula. El conjunto de evaluación marca al menos el 95%. |
| 3 | Cupo semanal (FR-011, FR-019, FR-020, SC-004, SC-008) | `pnpm test --grep "FR-011\|FR-019\|FR-020"` y `pnpm test:db --grep "FR-019\|SC-008"` | Segunda propuesta del mismo teléfono, obra y semana: 409. Otra obra: aceptada. Rechazo automático: no gasta cupo. Subida sin confirmar: no gasta cupo. Rechazo de la municipalidad: sí lo gastó. `cupos_propuesta` no tiene hora ni referencia, y `propuestas_punto` no tiene identificador. Dos confirmaciones simultáneas: una sola pasa. |
| 4 | Sin conexión y revalidación (FR-021, SC-007) | `pnpm test --grep "FR-021\|SC-007"` y `pnpm test:e2e --grep FR-021` | Propuesta guardada sin red y enviada después: el servidor revisa otra vez. La semana es la de captura. Pasado `captura.envio_pendiente_max_horas`: `captura_vencida`, la foto se borra del teléfono y "Mis propuestas" muestra el motivo. Nada queda en la base. |
| 5 | Proponer de punta a punta (FR-001, FR-002, FR-005, FR-013, FR-016) | `pnpm test:e2e --grep "FR-001\|FR-002\|FR-005"` | Aviso "No ingreses a la obra". Sin campo de dirección. Rumbo por brújula simulada o por toque en el mapa. La foto pasa por el difuminado y la cuarentena. Código de 12 caracteres. Un DNI en el motivo queda como `[dato oculto]`. En inglés, todos los textos en inglés. |
| 6 | Decidir (FR-006 a FR-009, FR-015, FR-018) | `pnpm test --grep "FR-006\|FR-007\|FR-008\|FR-009\|FR-018"` y `pnpm test:db --grep "FR-006\|FR-015"` | Aprobar crea el punto activo con QR y nombre, y la foto entra a la cola de fotos como captura `revisada`. Ajustar dentro de la obra: 422. Fusionar con una propuesta: 409. Rechazar borra el objeto antes de confirmar. Segunda decisión: 409. Lectura: rechazo de la política. Cada decisión, en la auditoría. |
| 7 | Máximo y desactivar (FR-012, FR-022, FR-026, SC-006) | `pnpm test:db --grep "FR-012\|FR-022\|FR-026\|SC-006"` | Aprobar en el máximo: `obra_en_maximo`. Dos aprobaciones simultáneas con un solo cupo: una pasa. Desactivar conserva fotos, saca el punto del mapa y el QR responde `punto_inactivo`. Reactivar sin cupo: 409. Solo administración cambia el máximo, nunca por debajo de los activos, con valor anterior y nuevo en la auditoría. |
| 8 | Consulta por código y archivo (FR-010, FR-025, SC-005) | `pnpm test --grep "FR-010\|FR-025\|SC-005"` | Cada estado se ve en español y en inglés, con el motivo si fue rechazada y el enlace si fue aprobada. Nunca la foto, el motivo ni la ubicación. El código va en el cuerpo. A los `propuesta.codigo_consulta_dias` días: "Propuesta archivada", con ubicación y motivo anulados en la base. Un código desconocido responde como archivado. |
| 9 | Cambio de área (FR-024) | `pnpm test --grep FR-024` | Cambiar el área marca las propuestas pendientes. La cola del panel las recalcula antes de responder: "No cumple el área nueva" con la regla y el motivo sugerido. No se rechazan solas. |
| 10 | Privacidad del nombre público (FR-014, FR-018) | `pnpm test:e2e --grep "FR-014\|FR-018"` | La página del punto muestra el nombre que puso el funcionario y nunca el motivo de la vecina. La respuesta pública no trae datos del teléfono. |
| 11 | Foto vencida (D-70) | `pnpm test --grep "propuesta foto vencida"` | Con la foto pasada de `fotos.cuarentena_max_dias`: se borra, queda en la auditoría y la propuesta sigue en revisión con "Foto vencida". Aprobarla crea el punto sin captura. |
| 12 | Reinicio de demostración (004 FR-026) | `pnpm test --grep "demo propuestas"` | El reinicio borra propuestas, cupos y valores de la municipalidad de demostración y no toca otras. |

SC-001 (propuesta en menos de 2 minutos para el 80%) se mide con cinco personas sobre la semilla;
no es una prueba de CI.

## Comprobación final

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm test:db && pnpm test:e2e
```

Las pruebas de distancia, área, duplicado, cupo semanal y permisos tienen que existir, y fallar,
antes de la implementación que las pone verdes (FR-017, principio VIII).

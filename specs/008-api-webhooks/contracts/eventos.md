# Contrato de eventos (webhooks) · `schema_version` 1

Complementa `webhooks` y `components/schemas/Evento*` de [openapi.yaml](./openapi.yaml). El
esquema JSON de cada cuerpo está en [eventos.schema.json](./eventos.schema.json).

## Tipos

| Tipo | Cuándo | `punto` | `datos` |
|---|---|---|---|
| `captura.aprobada` | Una funcionaria aprueba una foto | sí | `foto` (`fecha`, `reducida`, `completa`) |
| `punto.actualizado` | Se crea, cambia, desactiva o reactiva un punto fijo | sí | `cambio`, `estado` |
| `resumen.semanal` | Primera corrida del cron desde el lunes 00:00 (zona del perfil de país; Perú, America/Lima) | `null` | `semana`, `desde`, `hasta`, `animo`, `fotos_aprobadas`, `respuestas_publicadas` |
| `respuesta.publicada` | La municipalidad publica una respuesta | si la respuesta es de un punto | `respuesta` (`texto`, `idioma`, `publicada_en`) |
| `punto.sin_fotos` | Un punto activo cumple `panel.punto_sin_fotos_dias` días sin fotos aprobadas; una vez por periodo | sí | `dias_sin_fotos`, `ultima_foto_en` |

Los eventos de una obra solo van a suscripciones de la municipalidad de esa obra. El reinicio de
la municipalidad de demostración no emite eventos.

## Ejemplo de envío

```http
POST /receptor HTTP/1.1
Host: integrador.example
Content-Type: application/json
User-Agent: ObraVecina-Webhooks/1
ObraVecina-Evento: captura.aprobada
ObraVecina-Evento-Id: 7f1c2c7e-1d7e-4c37-9a51-3f0b8f3c2a10
Idempotency-Key: captura:d0000000-0000-4000-8000-000000000031:aprobada
ObraVecina-Firma: t=1766145600,v1=<64 hex>

{"id":"7f1c2c7e-1d7e-4c37-9a51-3f0b8f3c2a10","schema_version":1,"tipo":"captura.aprobada",
 "creado_en":"2026-12-19T12:00:00Z","cui":"DEMO-0001",
 "punto":{"codigo":"K7MPQ2RX","nombre_publico":"Entrada principal del parque"},
 "datos":{"foto":{"fecha":"2026-12-19T10:00:00-05:00",
   "reducida":"https://obravecina.example/api/v1/publica/imagenes/r-….webp",
   "completa":"https://obravecina.example/api/v1/publica/imagenes/a-….webp"}},
 "enlace":"https://obravecina.example/api/v1/obras/DEMO-0001/puntos/K7MPQ2RX/time-lapse"}
```

## Verificar la firma (receptor)

1. Leer `ObraVecina-Firma`; separar `t` y cada `v1`.
2. Rechazar si `|ahora − t| > webhook.tolerancia_marca_tiempo_min` (5 min por defecto): puede ser
   una repetición vieja.
3. Calcular `hex(HMAC-SHA256(secreto, t + "." + cuerpo_en_bytes_tal_cual))`.
4. Aceptar si coincide, en tiempo constante, con **alguna** `v1` (durante una rotación hay dos).
5. Si `Idempotency-Key` ya se procesó, responder `2xx` sin volver a procesar.

### Vector de prueba

Fijado por `packages/domain/src/webhooks/firma.test.ts` (FR-020). La clave HMAC son los bytes
UTF-8 del secreto completo, `whsec_…` incluido.

| Dato | Valor |
|---|---|
| Secreto | `whsec_demo_0000000000000000000000000000` |
| `t` | `1766145600` |
| Cuerpo | `{"id":"00000000-0000-4000-8000-000000000000"}` |
| Mensaje firmado | `1766145600.{"id":"00000000-0000-4000-8000-000000000000"}` |
| `ObraVecina-Firma` | `t=1766145600,v1=d529e52a11aba893ffdd282a8dbc6aca80de842e2370f373f1e9b53d6f9c5c49` |

En una rotación con el secreto anterior `whsec_demo_1111111111111111111111111111` la firma
lleva las dos: `t=1766145600,v1=d529e52a11aba893ffdd282a8dbc6aca80de842e2370f373f1e9b53d6f9c5c49,v1=4d604251d9ad1c2f85e58db2bf3924acd1e4d2c1457cbd9d79a8b2013f2940aa`.

## Entrega y reintentos

- **Éxito**: cualquier `2xx` dentro de `webhook.timeout_envio_seg` (10 s por defecto).
- **Fallo**: otro código, un `3xx` (no se siguen redirecciones), tiempo vencido, error de red, o
  un destino que en ese momento resuelve a una IP no pública.
- **Esperas**: antes del intento `n` (n ≥ 2), como mínimo
  `min(2^(n−2) × 6 × webhook.timeout_envio_seg, webhook.reintentos_max_horas)`, ±20 %. Son
  tiempos "no antes de": según la instalación, el reintento ocurre en la siguiente oportunidad de
  envío (en AWS, otro evento de la instalación o la corrida de cron cada `cron.intervalo_horas`).
- **Fin**: pasadas `webhook.reintentos_max_horas` desde el evento, el envío queda `fallido`,
  visible en el panel de la municipalidad. Una administradora puede reintentarlo a mano.
- El orden de entrega no está garantizado; use `creado_en` y `Idempotency-Key`.

## Versionado

- `schema_version` es 1. Agregar campos opcionales u objetos nuevos dentro de `datos` no sube la
  versión: el receptor debe ignorar lo que no conoce.
- Quitar o renombrar un campo, cambiar su tipo o su significado sube la versión, y este documento
  describe cada versión vigente (FR-027).
- Un tipo de evento nuevo se agrega al `enum` y solo llega a quien lo elija al suscribirse.

## Lo que un evento nunca lleva

Comentarios de vecinos, códigos de caso, contactos, datos de funcionarios, fotos sin aprobar,
resultados con menos de `opinion.minimo_publicar` opiniones (en ese caso `animo.pocas_opiniones`
es `true` y no hay cifras), ubicaciones de vecinos ni IP (FR-014, SC-007).

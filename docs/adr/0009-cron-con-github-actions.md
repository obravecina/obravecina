# 0009. Tareas programadas con un workflow de cron en GitHub Actions

- Estado: aceptada
- Fecha: 2026-12-14
- Enmienda: constitución 3.2.0, flujo de desarrollo; actualiza el ADR 0006

## Contexto

Varias especificaciones necesitan trabajo periódico: reiniciar la municipalidad de demostración
cada 6 horas (004), detectar puntos sin fotos y enviar `punto.sin_fotos` y `resumen.semanal`
(008), cerrar casos sin reacción y borrar contactos (006), borrar fotos pendientes vencidas y
huellas de red de más de 48 horas (002 y 003), y actualizar la ficha oficial (007). Amplify no
tiene tareas programadas. La constitución decía que GitHub Actions se usa solo para el CI.

## Decisión

- **Un solo workflow de cron**, `.github/workflows/cron.yml`, que llama a `POST /api/cron` cada 6
  horas. Cada tarea decide dentro de la app si le toca correr en esa llamada.
- **Sin permisos:** `permissions: {}` (el token de GitHub no tiene ningún permiso), disparadores
  solo `on: schedule` y `workflow_dispatch`, y un `timeout-minutes` corto. Acciones fijadas por
  SHA, como en el CI.
- **Un único secreto:** `CRON_SECRET` en GitHub Secrets, enviado en un encabezado, nunca en la
  URL. El workflow no tiene credenciales de AWS ni de ninguna otra nube.
- **`/api/cron` se protege solo:** rechaza cualquier llamada sin ese secreto (comparación en tiempo
  constante), es idempotente (llamarlo dos veces en la misma ventana no repite trabajo) y tiene
  límite de uso.

## Consecuencias

- Las tareas periódicas funcionan igual en AWS, GCP y Docker: el adaptador solo expone
  `/api/cron` (principio VI).
- Si GitHub Actions se retrasa o falla una corrida, la siguiente pone al día el trabajo, porque las
  tareas son idempotentes y miran el reloj, no el número de corridas.
- Quien obtenga `CRON_SECRET` solo puede adelantar tareas que igual se harían; no puede leer ni
  escribir datos por esa vía. El secreto se rota en GitHub Secrets y en la app a la vez.

# 0003. React, Vite y Hono

- Estado: aceptada
- Fecha: 2026-12-14

## Contexto

Los vecinos usan Android de gama media con datos móviles (principio IX). La API tiene que correr
igual en AWS, en Google Cloud y en Docker (principio VI).

## Decisión

- **Frontend:** PWA con React y Vite (`apps/web`), con `vite-plugin-pwa` para que funcione sin
  conexión y se pueda instalar sin tienda de aplicaciones.
- **API:** Hono (`server`). Usa la API estándar de `fetch`, así que el mismo código corre en
  Node, en contenedores y en funciones serverless.
- **Lenguaje:** TypeScript estricto en todo el monorepo (pnpm workspaces).

## Consecuencias

- Una PWA evita pedir a los vecinos que instalen una app.
- Hono es pequeño y rápido de arrancar, lo que conviene en serverless.
- TypeScript queda fijado en 6.0 mientras typescript-eslint no soporte la 7
  (ver `docs/build-log.md`).

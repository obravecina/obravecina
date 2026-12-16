# ObraVecina — Reglas Universales para Ejecutores

- La [constitución](.specify/memory/constitution.md) manda.
- Todo cambio entra por PR. **Nunca** hagas push directo a `main`, merge a `main`, ni despliegues o borres ramas/datos (principio XII).
- **Scripts exclusivos de Marco** ([ADR 0006](docs/adr/0006-agentes-y-sus-limites.md)): `scripts/limpiar-ramas.sh`, `scripts/desplegar-preview.sh`, `platform/aws/crear-bucket.sh` y `platform/aws/conectar-integraciones.sh`. Nunca los ejecutes.
- **Arquitectura (Principio VI):** SDKs de nube (`@aws-amplify/*`, `@aws-sdk/*`, `@google-cloud/*`, `ai`, `@ai-sdk/*`, `better-auth`) solo van en `packages/adapters-*`.
- **Sin textos fijos (Principio IX):** Todo texto visible en `apps/web` pasa por `apps/web/src/i18n/es.ts` y `en.ts`.
- **Solo datos de demostración (Principio X):** No menciones municipalidades reales ni postulaciones a fondos. Ningún secreto en el- **Solo datos de demostración (Principio X):** No menciones municipalidades rea-2`.
- **Solo datos de dem Lee- **Solo datosspec.md`, `plan.md`y`tasks.md`. Implementa una tarea `- [ ]`a la vez, márcala`- [x]`, haz commit/push por tarea y abre un Draft PR. Si te detienes, escribe `## Notas de relevo`al final de`tasks.md`.
- **Antes de marcar el PR listo (`gh pr ready`):** Pasa `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm --filter @obravecina/server build` y registra tu avance en `docs/build-log.md`.

## Identidad Git en ejecutores en la nube

- Antes del primer commit en cualquier sesión o contenedor en la nube (Grok Build, Claude Code, Codex, Gemini CLI), configura siempre la identidad del mantenedor: `git config user.name "mbejar" && git config user.email "marco.bejar@hotmail.ca"`.

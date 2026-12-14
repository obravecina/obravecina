## Qué cambia

<!-- Una o dos frases. -->

## Requisitos y principios

- Requisitos FR-### cubiertos:
- Principios de la constitución que toca:

## Verificación

- [ ] Las pruebas se escribieron antes que la implementación (difuminado, permisos, límites de envío, webhooks).
- [ ] Cada FR-### tiene al menos una prueba con su ID.
- [ ] `pnpm lint`, `pnpm typecheck` y `pnpm test` pasan en local.
- [ ] Ningún secreto ni credencial en el código.
- [ ] Ningún SDK de nube fuera de `packages/adapters-*`.
- [ ] Las migraciones nuevas tienen RLS, una política por operación y rol, y son compatibles con la versión anterior.
- [ ] Solo datos de demostración.

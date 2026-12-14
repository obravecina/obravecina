# ObraVecina

Plug-in abierto de participación ciudadana para obras públicas en Perú. Los vecinos toman fotos
desde puntos fijos y dan su opinión sin crear una cuenta; la municipalidad modera y responde.

> Proyecto en etapa inicial. El repositorio usa solo datos de demostración.

## Principios

Las reglas que no se negocian están en la [constitución](.specify/memory/constitution.md):
privacidad primero, vecinos sin cuenta, seguridad verificable, IA que ayuda pero no decide,
y una arquitectura portable entre AWS Amplify, Google Cloud y Docker.

## Estructura

| Carpeta               | Contenido                                                   |
| --------------------- | ----------------------------------------------------------- |
| `apps/web`            | PWA con React y Vite                                        |
| `server`              | API con Hono                                                |
| `packages/domain`     | Reglas del negocio, sin dependencias de nube                |
| `packages/ports`      | Interfaces que implementan los adaptadores                  |
| `packages/adapters-*` | Adaptadores para AWS, Google Cloud y local (únicos con SDK) |
| `packages/edge-blur`  | Difuminado de caras y placas en el teléfono                 |
| `migrations`          | Migraciones SQL con row-level security                      |
| `platform`            | Configuración de PostgREST, Google Cloud y Docker           |
| `specs`               | Especificaciones de Spec Kit                                |
| `tests`               | Pruebas de base de datos, de punta a punta y del difuminado |
| `docs/adr`            | Decisiones de arquitectura                                  |

## Desarrollo

Requisitos: Node 24 y pnpm (con `corepack enable`).

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm --filter @obravecina/web dev
pnpm --filter @obravecina/server dev
```

## Licencia

[Apache-2.0](LICENSE).

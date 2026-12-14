# Build log

## 2026-12-14: preparación del repositorio en local

Todo se hizo en local. No se crearon ni tocaron cuentas, no se usaron credenciales de AWS, no se
usó sudo ni Homebrew, no se creó el repositorio remoto y no se hizo push.

### Herramientas

| Herramienta | Versión                  | Notas                                                |
| ----------- | ------------------------ | ---------------------------------------------------- |
| node        | v24.24.0                 | Con fnm 1.39.0, sin Homebrew (`--force-no-brew`)     |
| pnpm        | 12.29.0                  | Con `corepack enable` sobre Node 24                  |
| aws         | aws-cli/2.44.0           | Solo se leyó la versión; no se configuró             |
| gh          | 2.107.0                  | Solo lecturas (`gh api user`, versiones de acciones) |
| claude      | 2.1.347 (Claude Code)    |                                                      |
| specify     | 1.5.1.dev0               | `uv tool install specify-cli` (uv 0.10.12)           |
| git         | 2.37.1 (Apple Git-137.1) | Ver "Problemas del entorno"                          |
| TypeScript  | 6.0.3                    | Fijado con el catálogo de pnpm; ver "Decisiones"     |

Dependencias principales: React 19.3, Vite 8.4, vite-plugin-pwa 2.0, Hono 5.0, Vitest 5.1,
ESLint 10.17, typescript-eslint 8.75, Prettier 3.10.

### Hecho

1. **Node 24.** Ya estaba instalado con fnm. `node -v` → v24.24.0. pnpm activado con corepack.
2. **Spec Kit.** `specify init . --integration claude` crea los skills en `.claude/skills/` y las
   plantillas en `.specify/`. `specify check` termina con "Specify CLI is ready to use!".
3. **Constitución** v1.0.0 en `.specify/memory/constitution.md`, escrita siguiendo el skill
   `speckit-constitution`: plantilla resuelta con `resolve-template.sh`, sin hooks de extensión,
   12 principios más restricciones técnicas, flujo y gobierno. El reporte de impacto (comentario
   HTML) no se dejó en el archivo porque el skill pide quitarlo antes del commit.
4. **Esqueleto** con pnpm workspaces, TypeScript estricto (`strict`, `noUncheckedIndexedAccess`,
   `exactOptionalPropertyTypes`), ESLint (flat config), Prettier y Vitest:
   - `packages/domain`: regla de 10 opiniones mínimas y clave de una opinión por persona, punto
     y semana (principio V), con pruebas.
   - `packages/ports`: `AlmacenFotos`, `ProveedorIA`, `RepositorioOpiniones`.
   - `packages/edge-blur`: `puedeSubirse()` bloquea la subida si el difuminado falla
     (principio I), con pruebas.
   - `packages/adapters-local`: adaptadores en memoria, con pruebas. `adapters-aws` y
     `adapters-gcp` están vacíos.
   - `server`: Hono con `/salud` y cabeceras de seguridad, con pruebas.
   - `apps/web`: PWA con React y Vite (`vite build` genera el service worker).
   - ESLint bloquea los SDK de nube fuera de `packages/adapters-*` (principio VI).
   - LICENSE (texto oficial de Apache-2.0), SECURITY.md, `.github/CODEOWNERS` (`@mbejar`),
     plantilla de PR, README y READMEs de carpetas.
5. **CI**: un solo workflow, `.github/workflows/ci.yml`, con tres jobs: lint, tipos y pruebas;
   gitleaks; y revisión de dependencias (solo en PRs). Las acciones van fijadas por SHA.
6. **`.claude/settings.json`** con el contenido pedido.
7. **Plugin aws-core** instalado con alcance de proyecto.
8. **`scripts/agentes.sh`**: toma una tarea de un `tasks.md`, crea la rama `agente/<id>-<tema>`,
   corre `claude -p --max-turns 40` con herramientas limitadas y pruebas primero, verifica, sube
   solo esa rama y abre el PR (como borrador si fallan las verificaciones). Sintaxis verificada
   con `bash -n` y el parseo de tareas probado. Todavía no se corrió de punta a punta.
9. **ADRs** 0001, 0002, 0003 y 0006 en `docs/adr/`.
10. `pnpm install`, `pnpm lint`, `pnpm typecheck` y `pnpm test` pasan (4 archivos, 12 pruebas).
    Primer commit en `main` local.

### Salida de `claude plugin list`

Plugins del proyecto. Se omiten los plugins personales del usuario y los integrados de Claude
Code, que no forman parte de este repositorio.

```text
Installed plugins:

  ❯ aws-core@claude-plugins-official
    Version: 1.4.0
    Scope: project
    Status: ✔ enabled
```

### Decisiones

- **TypeScript 6.0 en lugar de 7.0.** La 7.0.2 es la última, pero typescript-eslint 8.75 exige
  `typescript >=4.8.4 <6.1.0`. Se fijó `~6.0.3` en el `catalog` de `pnpm-workspace.yaml`.
  Hay que subir cuando typescript-eslint soporte la 7.
- **gitleaks con el binario y no con `gitleaks/gitleaks-action`.** La acción tiene una licencia
  propietaria y pide una clave (`GITLEAKS_LICENSE`) si el repositorio pertenece a una
  organización. El binario es MIT y se verifica con su checksum SHA-256.
- **Revisión de dependencias** rechaza vulnerabilidades moderadas o peores y licencias
  GPL-3.0 y AGPL-3.0.
- `allowBuilds: esbuild: true` en `pnpm-workspace.yaml`: Vite necesita el binario de esbuild.

### Problemas del entorno

- `/usr/local/bin/git` es git 2.8.1 (de 2016) y aparece en el PATH antes que `/usr/bin/git`
  (2.37.1). La versión vieja no soporta `git init -b` y hace fallar `claude plugin install` sin
  mostrar un error claro. En esta sesión se usó `/usr/bin/git` con un PATH temporal; tu shell
  sigue usando la 2.8.1.
- `pnpm` también existe en el Node 22 de nvm. En una terminal nueva gana el de Node 24 porque
  fnm se carga después de nvm en `~/.bash_profile`.
- `--max-turns` no aparece en `claude --help` (es una opción oculta del modo `-p`), aunque el
  CLI la acepta.

### Pendiente

- **Corregir el git de `/usr/local/bin`** (es una decisión tuya): quitar o renombrar ese enlace,
  o poner `/usr/bin` antes en el PATH. Hasta entonces, `scripts/agentes.sh` y `claude plugin`
  pueden fallar con el git viejo.
- Crear el repositorio remoto en la organización de GitHub `obravecina` y hacer push. CODEOWNERS
  ya apunta a `@mbejar`. Para que CODEOWNERS funcione en una organización, `@mbejar` necesita
  permiso de escritura en el repositorio.
- Activar el reporte privado de vulnerabilidades en GitHub, al que remite SECURITY.md.
- Correr gitleaks en local antes del primer push. Aquí no se pudo: la sesión no tenía permiso
  para descargar y ejecutar el binario.
- Agregar `db lint` al CI cuando exista la primera migración (principio XI).
- Primera spec con `/speckit-specify`, luego `/speckit-plan` y `/speckit-tasks`.
- Iconos de la PWA (el manifiesto tiene `icons: []`).
- Implementar los adaptadores de AWS y Google Cloud y el stack de Docker
  (PostgreSQL, PostgREST y MinIO).
- Probar `scripts/agentes.sh` con una tarea real después del push (necesita `origin`).
- Paquetes de Homebrew que quedaron de la instalación de fnm (`libgit2`, `libssh2`, `llhttp`,
  `ninja`): siguen esperando tu decisión. No forman parte de este repositorio.

## 2026-12-14: cambio de alcance, app bilingüe

### Hecho

- **Constitución 2.0.0.** El principio IX ahora dice: "Español claro por defecto e inglés
  completo. Ningún texto fijo en el código: todo pasa por el catálogo de mensajes es/en. Meta
  WCAG 2.2 AA, y funciona en un Android de gama media con datos móviles." Es un cambio MAJOR
  porque la propia sección de gobierno dice que redefinir un principio es MAJOR. También se
  agregó la línea de idiomas en "Restricciones técnicas".
- **i18n en `apps/web`:** i18next 27 y react-i18next 18. Catálogos `es.ts` y `en.ts` con tipos,
  detección propia (`detectarIdioma`), selector ES/EN visible, `<html lang>` y título
  sincronizados, y la elección guardada en `localStorage`.
- **Sin textos fijos:** regla local de ESLint `obravecina/sin-textos-fijos`
  (`tools/eslint/sin-textos-fijos.js`), con pruebas de que detecta los textos fijos.
- **Pruebas nuevas:** catálogos con las mismas claves, detección de idioma, la App en DOM
  (happy-dom y Testing Library: cambio a inglés, `lang`, `aria-pressed`, elección guardada) y la
  regla de lint. En total: 8 archivos, 28 pruebas, todas pasan. `pnpm lint`, `pnpm typecheck`
  y `vite build` también pasan.
- **README en inglés** con el subtítulo "ObraVecina — neighbors keep public works on track, one
  photo at a time".
- **ADR 0007** (`docs/adr/0007-idiomas.md`).

### Decisiones

- `eslint-plugin-i18next` 6.1.5 se probó y se descartó: con ESLint 10 no reporta nada. Se
  reemplazó por la regla local.
- Los demás documentos (constitución, ADRs, SECURITY.md, plantilla de PR, build log) siguen en
  español. Solo el README pasó a inglés.

### Pendiente

- El manifiesto de la PWA y el `<title>` inicial de `index.html` están solo en español.
- Los mensajes de la API para personas deberán pasar por catálogo cuando existan.
- Commit en `main` local, sin push.

## 2026-12-14: identidad de git y organización

- `user.name` y `user.email` configurados solo en este repositorio (`git config --local`):
  "Marco Bejar" y la dirección noreply de GitHub de `@mbejar`.
- La organización de GitHub es `obravecina`. El CI no necesita cambios: gitleaks corre como
  binario, así que no pide la licencia `GITLEAKS_LICENSE` que la acción oficial exige a las
  organizaciones.

## 2026-12-14: repositorio público

- **El repositorio es público desde hoy:** <https://github.com/obravecina/obravecina>, en la
  organización `obravecina`. La rama por defecto es `main`.
- Revisión antes del primer push:
  - La búsqueda de términos prohibidos con `git grep` (nombres de terceros que no deben
    aparecer, rutas locales y correos personales) no encontró nada, ni en el árbol actual ni en
    ningún commit del historial.
  - `git log --format='%an <%ae>'`: los 3 commits son de `Marco Bejar` con la dirección
    noreply de GitHub, igual que el committer.
  - Una búsqueda manual de patrones de secretos (claves de AWS, GitHub, Slack y Google,
    llaves privadas, contraseñas) y de archivos sensibles (`.env`, `.pem`, credenciales) en
    todo el historial no encontró nada.
- Primer CI en `main`: pasó. Gitleaks revisó todo el historial sin hallazgos. La revisión de
  dependencias solo corre en PRs.
- **Ruleset "Proteger main"** (activo, sobre la rama por defecto):
  - exige pull request, con 0 aprobaciones (hay un solo desarrollador);
  - exige que pasen los checks `Lint, tipos y pruebas`, `Gitleaks` y
    `Revisión de dependencias`;
  - bloquea el force push y el borrado de la rama;
  - no tiene excepciones: el admin también entra por PR, y como admin puede editar el ruleset.
- `@mbejar` es admin de la organización y del repositorio.

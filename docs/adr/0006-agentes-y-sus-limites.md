# 0006. Agentes de código y sus límites

- Estado: aceptada
- Fecha: 2026-12-14

## Contexto

Usamos agentes de código para implementar tareas de Spec Kit. La constitución (principio XII)
exige que trabajen con el stack local, entreguen solo por pull request y nunca desplieguen,
promuevan, reviertan ni borren ramas o datos.

## Decisión

- **Claude Code en local.** Los agentes corren en la máquina del mantenedor con
  `scripts/agentes.sh`: una tarea, una rama `agente/<id>-<tema>`, `claude -p` con
  `--max-turns 40`, pruebas primero y un PR al final.
- **Permisos.** `.claude/settings.json` niega los comandos de despliegue, promoción, rollback y
  borrado de ramas de Amplify, `aws iam`, `git push origin main`, `rm -rf`, `sudo` y `brew`.
  El script, además, no deja que el agente haga push, cambie de rama ni use `gh` o `aws`.
- **GitHub Actions para el CI**: lint, tipos, pruebas, gitleaks y revisión de dependencias. La
  única excepción es el workflow de cron del ADR 0009, sin permisos ni credenciales de AWS. No
  hay workflows de agentes, de despliegue ni de etiquetado.
- **Más adelante, opcional:** agentes en Actions. Exigirán un ADR nuevo, permisos mínimos y las
  mismas prohibiciones.
- Solo el mantenedor une a `main` y promueve a producción.
- **Scripts que solo corre Marco.** Crean recursos con costo, cambian permisos, despliegan o
  borran. Ningún agente los ejecuta, ni siquiera con un `aws` de prueba;
  `.claude/settings.json` los niega por nombre, junto con los comandos de AWS que envuelven
  (`aws s3api create-*`, `put-*` y `delete-*`, y `aws amplifygen3 integration connect`,
  `disconnect`, `edit` y `delete`).

  | Script                                   | Qué hace                                                             |
  | ---------------------------------------- | -------------------------------------------------------------------- |
  | `scripts/limpiar-ramas.sh`               | borra las ramas locales ya unidas a `main`                           |
  | `scripts/desplegar-preview.sh`           | compila en local y despliega a `preview` con `--prebuilt` (ADR 0004) |
  | `platform/aws/crear-bucket.sh`           | crea o corrige el bucket de fotos de un entorno (D-08)               |
  | `platform/aws/conectar-integraciones.sh` | conecta las integraciones s3 y bedrock de un entorno (ADR 0010)      |
  | `pnpm obravecina:instalar`               | crea el primer operador o reinicia su doble factor (009 D-134)       |

  Los agentes sí pueden editarlos y probarlos sin ejecutarlos (`tests/despliegue/`). La guía es
  `docs/despliegue-aws.md`.

  `pnpm obravecina:instalar` (`tools/instalacion/instalar.ts`) es distinto: los agentes pueden
  editarlo y probarlo, y correrlo contra el stack local o Docker, pero nunca contra un backend
  desplegado (un preview o producción). Por eso `.claude/settings.json` no lo niega por nombre: la
  regla es de uso, no de acceso. Muestra el enlace de primer ingreso una sola vez, así que quien
  lo corre en un entorno real es quien lo entrega.

## Consecuencias

- Un agente puede equivocarse, pero no puede desplegar ni perder datos; lo peor que deja es un
  PR que se cierra.
- Las corridas dependen de que el mantenedor las lance; no hay automatización desatendida.

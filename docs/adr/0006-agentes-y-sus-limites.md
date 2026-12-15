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

## Consecuencias

- Un agente puede equivocarse, pero no puede desplegar ni perder datos; lo peor que deja es un
  PR que se cierra.
- Las corridas dependen de que el mantenedor las lance; no hay automatización desatendida.

#!/usr/bin/env bash
# Toma una tarea de un tasks.md de Spec Kit, crea su rama, la implementa con Claude Code
# (pruebas primero) y abre un pull request.
#
# Uso:
#   scripts/agentes.sh specs/001-algo/tasks.md          # primera tarea sin marcar
#   scripts/agentes.sh specs/001-algo/tasks.md T014     # una tarea concreta
#
# Límites (constitución, XII): este script nunca despliega, promueve, revierte ni borra
# ramas o datos. Solo sube la rama de la tarea y abre un PR; la unión a main es manual.
set -euo pipefail

MAX_TURNS=40
RAMA_BASE="main"

die() { echo "agentes: $*" >&2; exit 1; }

[[ $# -ge 1 && $# -le 2 ]] || die "uso: $0 <tasks.md> [ID_TAREA]"
TASKS_FILE="$1"
TAREA_ID="${2:-}"
[[ -f "$TASKS_FILE" ]] || die "no existe $TASKS_FILE"

for cmd in git gh claude pnpm; do
  command -v "$cmd" >/dev/null || die "falta '$cmd' en el PATH"
done

cd "$(git rev-parse --show-toplevel)"
[[ -z "$(git status --porcelain)" ]] || die "hay cambios sin guardar; deja el árbol limpio"

# --- 1. Elegir la tarea -----------------------------------------------------
# Formato de Spec Kit: "- [ ] T001 [P] [US1] Descripción ..."
if [[ -n "$TAREA_ID" ]]; then
  LINEA="$(grep -E "^- \[ \] ${TAREA_ID}( |$)" "$TASKS_FILE" | head -n1 || true)"
else
  LINEA="$(grep -E '^- \[ \] T[0-9]+' "$TASKS_FILE" | head -n1 || true)"
fi
[[ -n "$LINEA" ]] || die "no hay tarea pendiente${TAREA_ID:+ con ID $TAREA_ID} en $TASKS_FILE"

TAREA_ID="$(sed -E 's/^- \[ \] (T[0-9]+).*/\1/' <<<"$LINEA")"
DESCRIPCION="$(sed -E 's/^- \[ \] T[0-9]+ //' <<<"$LINEA")"
SLUG="$(sed -E 's/\[[^]]*\]//g' <<<"$DESCRIPCION" | iconv -f UTF-8 -t ASCII//TRANSLIT 2>/dev/null \
  | tr '[:upper:]' '[:lower:]' | tr -cs 'a-z0-9' '-' | cut -c1-40 | sed -E 's/^-+//; s/-+$//')"
RAMA="agente/$(tr '[:upper:]' '[:lower:]' <<<"$TAREA_ID")-${SLUG:-tarea}"

[[ "$RAMA" != "$RAMA_BASE" ]] || die "la rama de la tarea no puede ser $RAMA_BASE"
git show-ref --verify --quiet "refs/heads/$RAMA" && die "la rama $RAMA ya existe; revísala a mano"

echo "Tarea: $TAREA_ID — $DESCRIPCION"
echo "Rama:  $RAMA"

# --- 2. Crear la rama ------------------------------------------------------
git switch "$RAMA_BASE"
git switch -c "$RAMA"

# --- 3. Implementar con Claude Code ----------------------------------------
PROMPT="Implementa la tarea ${TAREA_ID} de ${TASKS_FILE}: ${DESCRIPCION}

Reglas:
1. Lee .specify/memory/constitution.md y la spec y el plan junto a ${TASKS_FILE}. Cúmplelos.
2. Escribe primero las pruebas que fallan (cita el ID FR-### en el nombre de cada prueba),
   haz commit, y solo después implementa hasta que pasen.
3. Al terminar, pnpm lint, pnpm typecheck y pnpm test deben pasar.
4. Marca la tarea como hecha en ${TASKS_FILE} cambiando '- [ ] ${TAREA_ID}' por '- [x] ${TAREA_ID}'.
5. Haz commits pequeños en esta rama (${RAMA}). No cambies de rama.
6. Nunca despliegues, promuevas, reviertas ni borres ramas o datos. No hagas push.
   No uses credenciales de nube. Solo datos de demostración."

claude -p "$PROMPT" \
  --max-turns "$MAX_TURNS" \
  --allowedTools "Read" "Edit" "Write" "Glob" "Grep" \
    "Bash(pnpm *)" "Bash(git status*)" "Bash(git diff*)" "Bash(git log*)" \
    "Bash(git add *)" "Bash(git commit *)" \
  --disallowedTools "Bash(git push*)" "Bash(git switch*)" "Bash(git checkout*)" \
    "Bash(git branch*)" "Bash(git reset*)" "Bash(git rebase*)" "Bash(gh *)" \
    "Bash(aws *)" "Bash(rm *)" "Bash(sudo *)" "Bash(brew *)"

# --- 4. Verificar ------------------------------------------------------------
[[ "$(git branch --show-current)" == "$RAMA" ]] || die "el agente salió de la rama $RAMA"
[[ -z "$(git status --porcelain)" ]] || die "el agente dejó cambios sin commit; revísalos a mano"
[[ -n "$(git log --oneline "$RAMA_BASE..$RAMA")" ]] || die "el agente no hizo ningún commit"

CHECKS_OK=true
pnpm lint && pnpm typecheck && pnpm test || CHECKS_OK=false

# --- 5. Abrir el pull request ------------------------------------------------
git push -u origin "$RAMA"

TITULO="${TAREA_ID}: ${DESCRIPCION}"
CUERPO="Tarea ${TAREA_ID} de \`${TASKS_FILE}\`, implementada por un agente de Claude Code.

- Verificación local (lint, tipos, pruebas): $([[ $CHECKS_OK == true ]] && echo 'pasa' || echo '**falla**')
- Revisión humana obligatoria antes de unir (constitución, XII)."

if [[ $CHECKS_OK == true ]]; then
  gh pr create --base "$RAMA_BASE" --head "$RAMA" --title "$TITULO" --body "$CUERPO"
else
  gh pr create --draft --base "$RAMA_BASE" --head "$RAMA" --title "$TITULO" --body "$CUERPO"
fi

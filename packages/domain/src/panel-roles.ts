/**
 * Roles del panel municipal (004 FR-018; research.md D-50). Se leen de `roles_funcionario` en
 * cada acción. No hay rol `aprobador`: publicar la respuesta es la aprobación.
 */

export const ROLES_PANEL = ['lectura', 'moderacion', 'administracion'] as const;
export type RolPanel = (typeof ROLES_PANEL)[number];

export function esRolPanel(valor: string): valor is RolPanel {
  return (ROLES_PANEL as readonly string[]).includes(valor);
}

/** Los tres roles ven el panel, incluidas las advertencias de grupos. */
export function puedeVerAdvertenciaGrupo(rol: RolPanel): boolean {
  return esRolPanel(rol);
}

/** Moderación y administración moderan fotos y comentarios. Lectura no. */
export function puedeModerar(rol: RolPanel): boolean {
  return rol === 'moderacion' || rol === 'administracion';
}

/** Moderación y administración guardan, publican, editan y retiran respuestas. */
export function puedePublicar(rol: RolPanel): boolean {
  return rol === 'moderacion' || rol === 'administracion';
}

/** Solo moderación y administración deciden un grupo (FR-037). */
export function puedeDecidirGrupo(rol: RolPanel): boolean {
  return rol === 'moderacion' || rol === 'administracion';
}

/** La auditoría la consulta administración. Moderación y lectura no. */
export function puedeConsultarAuditoria(rol: RolPanel): boolean {
  return rol === 'administracion';
}

/** Invitar, dar de baja, asignar roles y configurar: solo administración. */
export function puedeAdministrar(rol: RolPanel): boolean {
  return rol === 'administracion';
}

/** Aprobar, ajustar, fusionar, rechazar y desactivar puntos: moderación y administración (005 FR-006). */
export function puedeDecidirPropuesta(rol: RolPanel): boolean {
  return rol === 'moderacion' || rol === 'administracion';
}

/** El máximo de puntos activos de una obra lo cambia solo administración (005 FR-026). */
export function puedeCambiarMaximoPuntos(rol: RolPanel): boolean {
  return rol === 'administracion';
}

/** Ver los casos de emergencia, denuncia o marcados como sensibles (006 FR-028). */
export function puedeVerCasoSensible(rol: RolPanel): boolean {
  return rol === 'moderacion' || rol === 'administracion';
}

/** Aprobar la respuesta de un caso: igual que la RLS de `respuestas_caso` (006 FR-027). */
export function puedeAprobarRespuesta(rol: RolPanel): boolean {
  return rol === 'moderacion' || rol === 'administracion';
}

/** Archivar un caso con motivo (006 FR-010). */
export function puedeArchivarCaso(rol: RolPanel): boolean {
  return rol === 'moderacion' || rol === 'administracion';
}

/** Canales oficiales y palabras clave de la municipalidad: solo administración (006 FR-022). */
export function puedeGestionarCanales(rol: RolPanel): boolean {
  return rol === 'administracion';
}

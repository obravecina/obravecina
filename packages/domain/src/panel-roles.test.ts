import { describe, expect, it } from 'vitest';
import {
  ROLES_PANEL,
  esRolPanel,
  puedeAdministrar,
  puedeConsultarAuditoria,
  puedeDecidirGrupo,
  puedeModerar,
  puedePublicar,
  puedeVerAdvertenciaGrupo,
} from './panel-roles.js';

/**
 * T004: matriz de roles del panel (FR-018; research.md D-50). Tres roles, sin `aprobador`.
 * Lectura ve y no actúa. Administración puede moderar y publicar.
 */
describe('FR-018: tres roles del panel, sin aprobador', () => {
  it('FR-018: hay exactamente tres roles y no existe aprobador', () => {
    expect([...ROLES_PANEL]).toEqual(['lectura', 'moderacion', 'administracion']);
    expect([...ROLES_PANEL]).not.toContain('aprobador');
    expect(esRolPanel('aprobador')).toBe(false);
    expect(esRolPanel('lectura')).toBe(true);
    expect(esRolPanel('moderacion')).toBe(true);
    expect(esRolPanel('administracion')).toBe(true);
  });

  it('FR-018: lectura no modera ni publica', () => {
    expect(puedeVerAdvertenciaGrupo('lectura')).toBe(true);
    expect(puedeModerar('lectura')).toBe(false);
    expect(puedePublicar('lectura')).toBe(false);
    expect(puedeDecidirGrupo('lectura')).toBe(false);
    expect(puedeConsultarAuditoria('lectura')).toBe(false);
    expect(puedeAdministrar('lectura')).toBe(false);
  });

  it('FR-018: moderación modera y publica, y no invita ni consulta la auditoría', () => {
    expect(puedeModerar('moderacion')).toBe(true);
    expect(puedePublicar('moderacion')).toBe(true);
    expect(puedeDecidirGrupo('moderacion')).toBe(true);
    expect(puedeConsultarAuditoria('moderacion')).toBe(false);
    expect(puedeAdministrar('moderacion')).toBe(false);
  });

  it('FR-018: administración sí puede moderar y publicar', () => {
    expect(puedeModerar('administracion')).toBe(true);
    expect(puedePublicar('administracion')).toBe(true);
    expect(puedeDecidirGrupo('administracion')).toBe(true);
    expect(puedeConsultarAuditoria('administracion')).toBe(true);
    expect(puedeAdministrar('administracion')).toBe(true);
  });
});

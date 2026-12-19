import { describe, expect, it } from 'vitest';
import { puedeCambiarMaximoPuntos, puedeDecidirPropuesta, ROLES_PANEL } from './panel-roles.js';

describe('permisos de propuestas', () => {
  it('FR-006: deciden moderación y administración, no lectura', () => {
    expect(ROLES_PANEL.filter(puedeDecidirPropuesta)).toEqual(['moderacion', 'administracion']);
  });
  it('FR-026: el máximo de puntos lo cambia solo administración', () => {
    expect(ROLES_PANEL.filter(puedeCambiarMaximoPuntos)).toEqual(['administracion']);
  });
});

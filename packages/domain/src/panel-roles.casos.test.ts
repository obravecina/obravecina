import { describe, expect, it } from 'vitest';
import {
  puedeAprobarRespuesta,
  puedeArchivarCaso,
  puedeGestionarCanales,
  puedeVerCasoSensible,
  ROLES_PANEL,
} from './panel-roles.js';

// Permisos del panel de casos (006 FR-028, FR-027).
describe('permisos de casos', () => {
  it('FR-028: ven casos sensibles moderación y administración, no lectura', () => {
    expect(ROLES_PANEL.filter(puedeVerCasoSensible)).toEqual(['moderacion', 'administracion']);
  });
  it('FR-028: aprueban respuestas moderación y administración, igual que la RLS', () => {
    expect(ROLES_PANEL.filter(puedeAprobarRespuesta)).toEqual(['moderacion', 'administracion']);
  });
  it('FR-028: archivan casos moderación y administración', () => {
    expect(ROLES_PANEL.filter(puedeArchivarCaso)).toEqual(['moderacion', 'administracion']);
  });
  it('FR-028: los canales los gestiona solo administración', () => {
    expect(ROLES_PANEL.filter(puedeGestionarCanales)).toEqual(['administracion']);
  });
});

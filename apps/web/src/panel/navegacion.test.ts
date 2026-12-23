/** FR-010, FR-011, FR-012 (013): navegación por rol del panel (permisos primero, principio VIII). */
import { describe, expect, it } from 'vitest';
import type { SesionWeb } from './tipos.js';
import { gruposPanel, seccionDeRuta, subpaginaDeRuta } from './navegacion.js';

function sesion(parcial: Partial<SesionWeb> & Pick<SesionWeb, 'rol'>): SesionWeb {
  return {
    venceEn: new Date(Date.now() + 3_600_000).toISOString(),
    ...parcial,
  };
}

describe('navegación del panel por rol (FR-010, FR-011, FR-012)', () => {
  it('FR-010, FR-011: administradora ve 4 secciones y todas las subpáginas de Configuración', () => {
    const grupos = gruposPanel(sesion({ rol: 'administracion' }));
    expect(grupos.map((g) => g.id)).toEqual(['obras', 'csv', 'funcionarios', 'configuracion']);
    const config = grupos.find((g) => g.id === 'configuracion');
    expect(config?.subpaginas?.map((s) => s.id)).toEqual([
      'general',
      'canales',
      'claves',
      'envios',
      'auditoria',
    ]);
  });

  it.each(['lectura', 'moderacion'] as const)(
    'FR-010, FR-011: %s solo ve Obras y Configuración > General',
    (rol) => {
      const grupos = gruposPanel(sesion({ rol }));
      expect(grupos.map((g) => g.id)).toEqual(['obras', 'configuracion']);
      const config = grupos.find((g) => g.id === 'configuracion');
      expect(config?.subpaginas?.map((s) => s.id)).toEqual(['general']);
    },
  );

  it('FR-010, FR-011: sesión demo de admin oculta Funcionarios y conserva Auditoría e Integración', () => {
    const grupos = gruposPanel(sesion({ rol: 'administracion', demostracion: true }));
    expect(grupos.map((g) => g.id)).toEqual(['obras', 'csv', 'configuracion']);
    const config = grupos.find((g) => g.id === 'configuracion');
    expect(config?.subpaginas?.map((s) => s.id)).toEqual([
      'general',
      'canales',
      'claves',
      'envios',
      'auditoria',
    ]);
  });

  it('FR-010, FR-011: funcionarioPrueba oculta CSV, Claves y Envíos de integración', () => {
    const grupos = gruposPanel(sesion({ rol: 'administracion', funcionarioPrueba: true }));
    expect(grupos.map((g) => g.id)).toEqual(['obras', 'funcionarios', 'configuracion']);
    const config = grupos.find((g) => g.id === 'configuracion');
    expect(config?.subpaginas?.map((s) => s.id)).toEqual(['general', 'canales', 'auditoria']);
  });

  it('FR-011, FR-012: mantiene las rutas existentes y marca Configuración en todas sus subrutas', () => {
    const grupos = gruposPanel(sesion({ rol: 'administracion' }));
    const config = grupos.find((g) => g.id === 'configuracion');
    const subrutas = [
      '/panel/configuracion',
      '/panel/configuracion/preguntas',
      '/panel/integracion/claves',
      '/panel/integracion/envios',
      '/panel/auditoria',
    ];
    for (const r of subrutas) {
      expect(seccionDeRuta(r, grupos), r).toBe('configuracion');
      expect(subpaginaDeRuta(r, config?.subpaginas ?? []), r).toBe(r);
    }
    expect(seccionDeRuta('/panel/integracion/csv', grupos)).toBe('csv');
    expect(seccionDeRuta('/panel/funcionarios', grupos)).toBe('funcionarios');
    expect(seccionDeRuta('/panel/obras/o1/preguntas', grupos)).toBe('obras');
  });
});

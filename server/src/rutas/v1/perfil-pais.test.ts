import { describe, expect, it } from 'vitest';
import {
  CUI_PATRON_PE,
  ZONA_HORARIA_PAIS,
  lunesSemanaLima,
  perfilDe,
  zonaHorariaDe,
} from '@obravecina/domain';
import { crearRutasCanales } from './canales.js';
import type { DependenciasV1 } from './dependencias.js';

/**
 * T084 (FR-015, FR-017; US6-1): lo que antes estaba fijo en el código (zona horaria, números de
 * emergencia, ley de datos y patrón del CUI) sale del perfil del país. Para `pe`: 105, 116 y 106,
 * `Ley 29733`, `America/Lima` y el CUI de 7 dígitos.
 */

const MUNICIPALIDAD = '00000000-0000-4000-8000-000000000001';

describe('perfil de Perú (FR-017)', () => {
  it('trae la ley, las emergencias, el CUI y la zona horaria de la especificación', () => {
    const pe = perfilDe('pe');
    expect(pe.leyDatos).toBe('Ley 29733');
    expect(pe.emergencias.map((e) => e.numero)).toEqual(['105', '116', '106']);
    expect(pe.identificadorObra).toEqual({ nombre: 'CUI', patron: '^[0-9]{7}$' });
    expect(pe.zonaHoraria).toBe('America/Lima');
    expect(pe.idioma).toBe('es');
  });
});

describe('los canales públicos leen los números del perfil (US6-1)', () => {
  const dependencias = {
    casos: { canalesActivos: async () => [] },
  } as unknown as DependenciasV1;

  it('GET /{id}/canales trae 105, 116 y 106 con su nombre en las dos lenguas', async () => {
    const app = crearRutasCanales(dependencias);
    const r = await app.request(`/${MUNICIPALIDAD}/canales`);
    expect(r.status).toBe(200);
    const canales = (await r.json()) as {
      tipo: string;
      telefono: string;
      nombreEs: string;
      nombreEn: string;
    }[];
    const emergencia = canales.filter((c) => c.tipo === 'emergencia');
    expect(emergencia.map((c) => c.telefono)).toEqual(
      perfilDe('pe').emergencias.map((e) => e.numero),
    );
    expect(emergencia.map((c) => c.telefono)).toEqual(['105', '116', '106']);
    expect(emergencia.map((c) => c.nombreEs)).toEqual([
      'Policía Nacional',
      'Bomberos',
      'SAMU (emergencias médicas)',
    ]);
    expect(emergencia.map((c) => c.nombreEn)).toEqual([
      'National Police',
      'Fire department',
      'SAMU (medical emergencies)',
    ]);
  });
});

describe('la zona horaria sale del perfil (008 D-129)', () => {
  it('ZONA_HORARIA_PAIS y la semana usan la zona del perfil', () => {
    expect(ZONA_HORARIA_PAIS).toBe(perfilDe('pe').zonaHoraria);
    expect(zonaHorariaDe()).toBe(perfilDe('pe').zonaHoraria);
    // Lunes 14 de diciembre de 2026, 23:30 en Lima (UTC-5) = martes 15, 04:30 UTC.
    expect(lunesSemanaLima(new Date('2026-12-15T04:30:00Z'))).toBe('2026-12-14');
    // Con la zona de otro país, el mismo instante puede caer en otra semana.
    expect(lunesSemanaLima(new Date('2026-12-14T03:30:00Z'), 'Pacific/Auckland')).toBe(
      '2026-12-14',
    );
    expect(lunesSemanaLima(new Date('2026-12-14T03:30:00Z'))).toBe('2026-12-07');
  });
});

describe('el patrón del CUI sale del perfil (008 D-122)', () => {
  it('CUI_PATRON_PE es el del perfil de Perú y valida 7 dígitos', () => {
    expect(CUI_PATRON_PE).toBe(perfilDe('pe').identificadorObra.patron);
    expect(new RegExp(CUI_PATRON_PE).test('1234567')).toBe(true);
    expect(new RegExp(CUI_PATRON_PE).test('123456')).toBe(false);
  });
});

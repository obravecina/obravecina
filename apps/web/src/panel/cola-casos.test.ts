/** FR-013, FR-014, FR-015, FR-017, SC-004 (013): KPIs, filtros, orden urgente y chip único. */
import { describe, expect, it } from 'vitest';
import type { CasoColaWeb, TotalesCasosWeb } from './tipos.js';
import { categoria, esUrgente, filtrar, kpis, ordenarUrgentes } from './cola-casos.js';

function caso(parcial: Partial<CasoColaWeb> & Pick<CasoColaWeb, 'id'>): CasoColaWeb {
  return {
    via: 'consulta',
    marca: null,
    barrera: null,
    estado: 'abierto',
    idioma: 'es',
    idiomaNoSoportado: false,
    requierePersona: false,
    vencido: false,
    prioridad: 1,
    pregunta: `Pregunta ${parcial.id}`,
    creadoEn: '2026-12-21T10:00:00.000Z',
    ...parcial,
  };
}

describe('cola de casos del panel (FR-013, FR-014, FR-015, FR-017, SC-004)', () => {
  it('FR-013: calcula los tres mini-KPI desde /casos/totales', () => {
    const totales: TotalesCasosWeb = {
      porEstado: { abierto: 3, en_revision: 2, atencion_personal: 1, respondido: 5 },
      porVia: { consulta: 11 },
      derivadosPorBarrera: { boton: 4, lista: 2, indeterminado: 1 },
      vencidos: 2,
    };
    expect(kpis(totales)).toEqual({
      porAtender: 6,
      derivados: 7,
      vencidos: 2,
    });
  });

  it('FR-014: filtra Todos, Atención personal y Por atender', () => {
    const cola = [
      caso({ id: '1', estado: 'abierto', requierePersona: false }),
      caso({ id: '2', estado: 'en_revision', requierePersona: true }),
      caso({ id: '3', estado: 'atencion_personal', requierePersona: true }),
      caso({ id: '4', estado: 'respondido', requierePersona: false }),
      caso({ id: '5', estado: 'archivado', requierePersona: true }),
    ];
    expect(filtrar(cola, 'todos').map((c) => c.id)).toEqual(['1', '2', '3', '4', '5']);
    expect(filtrar(cola, 'atencion_personal').map((c) => c.id)).toEqual(['2', '3', '5']);
    expect(filtrar(cola, 'por_atender').map((c) => c.id)).toEqual(['1', '2', '3']);
  });

  it('FR-015, SC-004: emergencias y peligros van primero preservando el orden relativo', () => {
    const cola = [
      caso({ id: 'c1', via: 'consulta' }),
      caso({ id: 'p1', via: 'consulta', marca: 'peligro' }),
      caso({ id: 'c2', via: 'denuncia' }),
      caso({ id: 'e1', via: 'emergencia' }),
    ];
    const ordenados = ordenarUrgentes(cola);
    expect(ordenados.map((c) => c.id)).toEqual(['p1', 'e1', 'c1', 'c2']);
    expect(esUrgente(cola[1]!)).toBe(true);
    expect(esUrgente(cola[3]!)).toBe(true);
    expect(esUrgente(cola[0]!)).toBe(false);
    expect(esUrgente(cola[2]!)).toBe(false);
  });

  it('FR-017, SC-004: consolida a un solo chip por gravedad (emergencia > peligro > denuncia > sensible)', () => {
    expect(categoria(caso({ id: '1', via: 'consulta', marca: null }))).toEqual({
      principal: undefined,
      otras: [],
    });
    expect(categoria(caso({ id: '2', via: 'denuncia', marca: 'sensible' }))).toEqual({
      principal: 'denuncia',
      otras: ['sensible'],
    });
    expect(categoria(caso({ id: '3', via: 'emergencia', marca: 'peligro' }))).toEqual({
      principal: 'emergencia',
      otras: ['peligro'],
    });
    expect(categoria(caso({ id: '4', via: 'denuncia', marca: 'peligro' }))).toEqual({
      principal: 'peligro',
      otras: ['denuncia'],
    });
    expect(categoria(caso({ id: '5', via: 'consulta', marca: 'sensible' }))).toEqual({
      principal: 'sensible',
      otras: [],
    });
  });
});

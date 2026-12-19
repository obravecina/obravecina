import { describe, expect, it } from 'vitest';
import {
  esSensible,
  ESTADOS_CASO,
  estadoPublico,
  fechaBorrado,
  prioridad,
  transicionCaso,
  vencido,
  type EstadoCaso,
} from './casos.js';

// Estados, vencimiento y prioridad de los casos (006 FR-010, FR-012, FR-029; D-82, D-83, D-84).

const DIA = 24 * 60 * 60 * 1000;

describe('transicionCaso (mismas reglas que la base)', () => {
  const permitidas: [EstadoCaso, EstadoCaso][] = [
    ['abierto', 'en_revision'],
    ['abierto', 'respondido'],
    ['en_revision', 'respondido'],
    ['atencion_personal', 'respondido'],
    ['respondido', 'atencion_personal'],
    ['respondido', 'cerrado'],
    ['abierto', 'archivado'],
    ['en_revision', 'archivado'],
    ['atencion_personal', 'archivado'],
  ];

  it('FR-010: acepta exactamente las transiciones del modelo de datos', () => {
    for (const desde of ESTADOS_CASO) {
      for (const hacia of ESTADOS_CASO) {
        const r = transicionCaso(
          { estado: desde, requierePersona: false },
          hacia,
          hacia === 'archivado' ? { motivoArchivo: 'spam' } : {},
        );
        const esperada = permitidas.some(([d, h]) => d === desde && h === hacia);
        expect(r.ok, `${desde} → ${hacia}`).toBe(esperada);
      }
    }
  });

  it('FR-010: cerrado y archivado son finales', () => {
    for (const final of ['cerrado', 'archivado'] as const) {
      for (const hacia of ESTADOS_CASO) {
        expect(transicionCaso({ estado: final, requierePersona: false }, hacia).ok).toBe(false);
      }
    }
  });

  it('FR-012: "No me sirvió" (respondido → atencion_personal) fija requierePersona', () => {
    const r = transicionCaso({ estado: 'respondido', requierePersona: false }, 'atencion_personal');
    expect(r).toEqual({ ok: true, requierePersona: true });
  });

  it('FR-019: requierePersona nunca vuelve a false', () => {
    const r = transicionCaso({ estado: 'atencion_personal', requierePersona: true }, 'respondido');
    expect(r).toEqual({ ok: true, requierePersona: true });
  });

  it('FR-010: archivar exige motivo', () => {
    expect(transicionCaso({ estado: 'abierto', requierePersona: false }, 'archivado').ok).toBe(
      false,
    );
    expect(
      transicionCaso({ estado: 'abierto', requierePersona: false }, 'archivado', {
        motivoArchivo: 'abusiva',
      }).ok,
    ).toBe(true);
  });
});

describe('estadoPublico', () => {
  it('FR-010: abierto y en revisión se muestran como "revisada"', () => {
    expect(estadoPublico({ estado: 'abierto', vencido: false }).vista).toBe('revisada');
    expect(estadoPublico({ estado: 'en_revision', vencido: false }).vista).toBe('revisada');
  });

  it('FR-029: un caso vencido muestra además "sigue en revisión"', () => {
    expect(estadoPublico({ estado: 'abierto', vencido: true }).sigueEnRevision).toBe(true);
    expect(estadoPublico({ estado: 'abierto', vencido: false }).sigueEnRevision).toBe(false);
  });

  it('FR-010: atención personal, respondido y cerrado', () => {
    expect(estadoPublico({ estado: 'atencion_personal', vencido: false }).vista).toBe(
      'atencion_personal',
    );
    expect(estadoPublico({ estado: 'respondido', vencido: false }).vista).toBe('respondido');
    expect(estadoPublico({ estado: 'cerrado', vencido: false }).vista).toBe('cerrado');
  });

  it('FR-010: archivado ofrece el canal general', () => {
    const v = estadoPublico({ estado: 'archivado', vencido: false });
    expect(v.vista).toBe('archivado');
    expect(v.canal).toBe('general');
    expect(estadoPublico({ estado: 'abierto', vencido: false }).canal).toBeUndefined();
  });
});

describe('vencido', () => {
  const ahora = new Date('2026-12-18T12:00:00Z');
  const hace = (dias: number) => new Date(ahora.getTime() - dias * DIA);

  it('FR-029: vence pasado caso.respuesta_objetivo_dias, en días corridos', () => {
    expect(vencido({ estado: 'abierto', ultimaActualizacionEn: hace(3.01) }, ahora, 3)).toBe(true);
    expect(vencido({ estado: 'abierto', ultimaActualizacionEn: hace(3) }, ahora, 3)).toBe(false);
    expect(vencido({ estado: 'abierto', ultimaActualizacionEn: hace(1) }, ahora, 3)).toBe(false);
  });

  it('FR-029: solo vencen abierto, en revisión y atención personal', () => {
    for (const estado of ESTADOS_CASO) {
      const espera = ['abierto', 'en_revision', 'atencion_personal'].includes(estado);
      expect(vencido({ estado, ultimaActualizacionEn: hace(30) }, ahora, 3), estado).toBe(espera);
    }
  });
});

describe('prioridad y esSensible', () => {
  it('FR-029: emergencia 1, denuncia o sensible 2, peligro 3, vencido 4, resto 5', () => {
    expect(prioridad({ via: 'emergencia', marca: null, vencido: false })).toBe(1);
    expect(prioridad({ via: 'denuncia', marca: null, vencido: false })).toBe(2);
    expect(prioridad({ via: 'consulta', marca: 'sensible', vencido: false })).toBe(2);
    expect(prioridad({ via: 'consulta', marca: 'peligro', vencido: false })).toBe(3);
    expect(prioridad({ via: 'consulta', marca: null, vencido: true })).toBe(4);
    expect(prioridad({ via: 'consulta', marca: null, vencido: false })).toBe(5);
  });

  it('FR-029: la prioridad más alta gana aunque esté vencido', () => {
    expect(prioridad({ via: 'emergencia', marca: 'peligro', vencido: true })).toBe(1);
    expect(prioridad({ via: 'consulta', marca: 'peligro', vencido: true })).toBe(3);
  });

  it('FR-028: es sensible la emergencia, la denuncia y todo lo marcado', () => {
    expect(esSensible({ via: 'emergencia', marca: null })).toBe(true);
    expect(esSensible({ via: 'denuncia', marca: null })).toBe(true);
    expect(esSensible({ via: 'consulta', marca: 'sensible' })).toBe(true);
    expect(esSensible({ via: 'consulta', marca: 'peligro' })).toBe(true);
    expect(esSensible({ via: 'consulta', marca: null })).toBe(false);
  });
});

describe('fechaBorrado', () => {
  it('FR-026: es cerrado_en más los días de retención', () => {
    const cerrado = new Date('2026-12-18T10:00:00Z');
    expect(fechaBorrado(cerrado, 90).toISOString()).toBe('2027-03-18T10:00:00.000Z');
    expect(fechaBorrado(cerrado, 30).toISOString()).toBe('2027-01-17T10:00:00.000Z');
  });
});

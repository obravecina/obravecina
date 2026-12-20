import { describe, expect, it } from 'vitest';
import {
  aplicarAjuste,
  compararCola,
  estadoPublico,
  generarCodigoPunto,
  hayCupoDePuntos,
  validarMaximoPuntos,
  motivoSugeridoPorArea,
  nombrePublicoValido,
  plazoFoto,
  propuestaAtrasada,
} from './propuestas.js';
import type { AreaGeoJson } from './geo.js';
import { numeroVigente } from './configuracion/catalogo.js';

/** Reglas puras de la decisión de la municipalidad (005 US3). */

// Un cuadrado de unos 220 m de lado alrededor de (-12.05, -77.05).
const AREA: AreaGeoJson = {
  type: 'Polygon',
  coordinates: [
    [
      [-77.051, -12.051],
      [-77.049, -12.051],
      [-77.049, -12.049],
      [-77.051, -12.049],
      [-77.051, -12.051],
    ],
  ],
};
const ACTUAL = { lat: -12.0525, lng: -77.05, rumbo: 0 };
const DIA_MS = 86_400_000;

describe('aplicarAjuste', () => {
  it('FR-007: un ajuste dentro de la obra no se acepta', () => {
    expect(aplicarAjuste(ACTUAL, { lat: -12.05, lng: -77.05 }, AREA, 300)).toEqual({
      ok: false,
      codigo: 'dentro_de_la_obra',
    });
  });

  it('FR-007: un ajuste demasiado lejos no se acepta', () => {
    expect(aplicarAjuste(ACTUAL, { lat: -12.08, lng: -77.05 }, AREA, 300)).toEqual({
      ok: false,
      codigo: 'demasiado_lejos',
    });
  });

  it('FR-007: un ajuste válido cambia solo lo pedido', () => {
    expect(aplicarAjuste(ACTUAL, { rumbo: 180 }, AREA, 300)).toEqual({
      ok: true,
      ...ACTUAL,
      rumbo: 180,
    });
    expect(aplicarAjuste(ACTUAL, { lat: -12.0528 }, AREA, 300)).toMatchObject({
      ok: true,
      lat: -12.0528,
      lng: -77.05,
    });
  });
});

describe('nombrePublicoValido', () => {
  const sin = (t: string) => t;
  const nombreMax = numeroVigente('punto.nombre_max_caracteres');
  it('FR-018: exige entre 1 y el máximo de caracteres y recorta espacios', () => {
    expect(nombrePublicoValido('  Esquina  ', sin)).toBe('Esquina');
    expect(nombrePublicoValido('   ', sin)).toBeNull();
    expect(nombrePublicoValido('x'.repeat(nombreMax), sin)).not.toBeNull();
    expect(nombrePublicoValido('x'.repeat(nombreMax + 1), sin)).toBeNull();
  });
  it('FR-018: usa el filtro de datos personales y lo rechaza si no deja nada', () => {
    expect(nombrePublicoValido('Llamar al 999', () => 'Llamar al [oculto]')).toBe(
      'Llamar al [oculto]',
    );
    expect(nombrePublicoValido('999', () => null)).toBeNull();
  });
});

describe('cola y plazos', () => {
  const ahora = new Date('2026-12-18T12:00:00Z');
  it('D-70: la foto avisa a fotos.aviso_por_vencer_dias del borrado', () => {
    const captura = new Date(ahora.getTime() - 12 * DIA_MS);
    expect(plazoFoto(captura, 14, 3, ahora).porVencer).toBe(true);
    expect(plazoFoto(new Date(ahora.getTime() - 5 * DIA_MS), 14, 3, ahora).porVencer).toBe(false);
    expect(plazoFoto(captura, 14, 3, ahora).borrarEn.getTime()).toBe(
      captura.getTime() + 14 * DIA_MS,
    );
  });
  it('FR-007: atrasada a propuesta.atrasada_dias o más', () => {
    expect(propuestaAtrasada(new Date(ahora.getTime() - 7 * DIA_MS), 7, ahora)).toBe(true);
    expect(propuestaAtrasada(new Date(ahora.getTime() - 6 * DIA_MS), 7, ahora)).toBe(false);
  });
  it('FR-007: por vencer, luego atrasadas, luego antigüedad', () => {
    const e = (id: string, porVencer: boolean, atrasada: boolean, dias: number) => ({
      id,
      porVencer,
      atrasada,
      creadaEn: new Date(ahora.getTime() - dias * DIA_MS),
    });
    const orden = [
      e('a', false, false, 1),
      e('b', false, true, 9),
      e('c', true, false, 3),
      e('d', false, false, 5),
    ]
      .sort(compararCola)
      .map((x) => x.id);
    expect(orden).toEqual(['c', 'b', 'd', 'a']);
  });
});

describe('otras reglas', () => {
  it('FR-024: el área nueva sugiere un motivo pero no decide', () => {
    expect(motivoSugeridoPorArea('dentro')).toBe('lugar_no_seguro');
    expect(motivoSugeridoPorArea('lejos')).toBe('no_muestra_la_obra');
    expect(motivoSugeridoPorArea(null)).toBeUndefined();
  });
  it('FR-025: una archivada, sin confirmar o vencida se ve como archivada', () => {
    expect(estadoPublico('aprobada', true)).toBe('archivada');
    expect(estadoPublico('reservada', false)).toBe('archivada');
    expect(estadoPublico('vencida', false)).toBe('archivada');
    expect(estadoPublico('en_revision', false)).toBe('en_revision');
  });
  it('D-64: el código de un punto nuevo tiene 8 caracteres del alfabeto de D-25', () => {
    for (let i = 0; i < 50; i++) expect(generarCodigoPunto()).toMatch(/^[2-9A-HJKMNP-TV-Z]{8}$/);
  });
});

describe('máximo de puntos', () => {
  it('FR-012: un punto más cabe solo si los activos no alcanzan el máximo', () => {
    expect(hayCupoDePuntos(11, 12)).toBe(true);
    expect(hayCupoDePuntos(12, 12)).toBe(false);
  });
  it('FR-026 SC-006: no baja de los activos ni sale del rango del catálogo', () => {
    expect(validarMaximoPuntos(8, 5)).toBe('ok');
    expect(validarMaximoPuntos(5, 5)).toBe('ok');
    expect(validarMaximoPuntos(4, 5)).toBe('maximo_bajo_activos');
    expect(validarMaximoPuntos(2, 0)).toBe('fuera_de_rango');
    expect(validarMaximoPuntos(31, 0)).toBe('fuera_de_rango');
    expect(validarMaximoPuntos(4.5, 0)).toBe('fuera_de_rango');
    expect(validarMaximoPuntos('8', 0)).toBe('fuera_de_rango');
  });
});

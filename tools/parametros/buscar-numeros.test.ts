/** FR-018, SC-001 (009): cada número de comportamiento del inventario cita su clave. */
import { describe, expect, it } from 'vitest';
import { catalogo } from '../../packages/domain/src/configuracion/catalogo.js';
import { buscar, buscarEnRepositorio, PERMITIDAS } from './buscar-numeros.js';

describe('buscar-numeros (FR-018, SC-001)', () => {
  it('FR-018: las especificaciones 001 a 008 no dejan ningún número del inventario sin su clave', () => {
    expect(buscarEnRepositorio()).toEqual([]);
  });

  it('FR-018: un valor por defecto con su unidad y sin clave es un hallazgo', () => {
    const r = buscar('999-prueba', 'La sesión dura 12 horas sin actividad.\n');
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ texto: '12 horas', numeroLinea: 1 });
    expect(r[0]?.claves).toContain('panel.sesion_max_horas');
  });

  it('FR-018: la clave en el mismo párrafo lo resuelve', () => {
    const texto = 'La sesión dura 12 horas (`panel.sesion_max_horas`) como máximo.\n';
    expect(buscar('999-prueba', texto)).toEqual([]);
  });

  it('FR-018: la clave de otro parámetro con otro valor no lo resuelve', () => {
    const texto = 'La sesión dura 12 horas; ver `panel.sesion_inactividad_min`.\n';
    expect(buscar('999-prueba', texto)).toHaveLength(1);
  });

  it('FR-018: la clave de un párrafo anterior no cubre el siguiente', () => {
    const texto = 'Ver `panel.sesion_max_horas`.\n\nLa sesión dura 12 horas.\n';
    expect(buscar('999-prueba', texto)).toHaveLength(1);
  });

  it('FR-018: no confunde rangos, otros números ni bloques de código', () => {
    const texto = [
      'Entre 1–12 horas.',
      'Son 112 horas y 2,12 horas.',
      '```',
      '12 horas',
      '```',
    ].join('\n');
    expect(buscar('999-prueba', texto)).toEqual([]);
  });

  it('FR-018: una ocurrencia permitida con su motivo no cuenta', () => {
    const permitidas = [
      { spec: '999-prueba', texto: '12 horas', linea: 'otra cosa', motivo: 'ejemplo' },
    ];
    const texto = 'Esto es otra cosa de 12 horas.\nEsto sí dura 12 horas.\n';
    const r = buscar('999-prueba', texto, catalogo, permitidas);
    expect(r.map((h) => h.numeroLinea)).toEqual([2]);
  });

  it('FR-018: cada ocurrencia permitida tiene su motivo', () => {
    for (const p of PERMITIDAS) expect(p.motivo.length).toBeGreaterThan(10);
  });
});

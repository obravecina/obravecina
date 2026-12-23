import { expect, it } from 'vitest';
import { antiguedad, vencimiento } from './triage.js';
const ahora = Date.parse('2026-12-23T10:00:00Z');
const fecha = (horas: number) => new Date(ahora + horas * 3600000).toISOString();
it('FR-013 SC-006 muestra horas y después días completos', () => {
  expect(antiguedad(fecha(-23.9), ahora)).toEqual({ unidad: 'horas', count: 23 });
  expect(antiguedad(fecha(-24), ahora)).toEqual({ unidad: 'dias', count: 1 });
  expect(antiguedad(fecha(1), ahora)).toEqual({ unidad: 'horas', count: 0 });
});
it.each([
  [25, false, { tipo: 'faltan', dias: 2 }],
  [24, false, { tipo: 'faltan', dias: 1 }],
  [1, false, { tipo: 'hoy' }],
  [0, false, { tipo: 'hoy' }],
  [-25, false, { tipo: 'hoy' }],
  [25, true, { tipo: 'vencida', dias: 0 }],
  [-1, true, { tipo: 'vencida', dias: 0 }],
  [-49, true, { tipo: 'vencida', dias: 2 }],
  [null, false, null],
] as const)('FR-014 FR-015 SC-003 plazo a %s horas con vencido=%s', (h, vencido, esperado) => {
  expect(vencimiento({ venceEn: h === null ? null : fecha(h), vencido }, ahora)).toEqual(esperado);
});

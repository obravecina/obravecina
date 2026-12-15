import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { numeroVigente } from '../../packages/domain/src/configuracion/catalogo.js';

/**
 * Revisión del PR #12 (principio XIII; ADR 0009): el horario de `.github/workflows/cron.yml`
 * sigue a `cron.intervalo_horas`. Si una llamada cae fuera de la ventana que espera `/api/cron`,
 * o dos caen en la misma, las tareas se atrasan o se rechazan por el límite de uso.
 */

function horarios(): string[] {
  const ruta = new URL('../../.github/workflows/cron.yml', import.meta.url);
  const texto = readFileSync(ruta, 'utf8');
  return [...texto.matchAll(/^\s*-\s*cron:\s*['"]([^'"]+)['"]\s*$/gm)].map((m) => m[1] ?? '');
}

/** Horas del día en que corre una expresión cron (campo de horas: `*`, `*\/n`, `a,b` o `a-b/n`). */
function horasDelDia(campo: string): number[] {
  const horas = new Set<number>();
  for (const parte of campo.split(',')) {
    const [rango = '', paso = '1'] = parte.split('/');
    const [desde, hasta] =
      rango === '*'
        ? [0, 23]
        : rango.includes('-')
          ? rango.split('-').map(Number)
          : [Number(rango), Number(rango)];
    const fin =
      parte.includes('/') && !rango.includes('-') && rango !== '*' ? 23 : (hasta ?? desde);
    for (let h = desde ?? 0; h <= (fin ?? 0); h += Number(paso)) horas.add(h);
  }
  return [...horas].sort((a, b) => a - b);
}

describe('horario del workflow de cron (cron.intervalo_horas)', () => {
  const intervalo = numeroVigente('cron.intervalo_horas');
  const lista = horarios();

  it('tiene un solo horario', () => {
    expect(lista).toHaveLength(1);
  });

  it('corre todos los días, una vez en cada ventana del intervalo', () => {
    const [minuto = '', hora = '', dia, mes, semana] = (lista[0] ?? '').trim().split(/\s+/);
    expect(minuto).toMatch(/^\d+$/);
    expect([dia, mes, semana]).toEqual(['*', '*', '*']);

    const horas = horasDelDia(hora);
    expect(24 % intervalo).toBe(0);
    expect(horas).toHaveLength(24 / intervalo);
    // Una llamada por ventana: cada hora cae en una ventana distinta y las ventanas son parejas.
    const ventanas = horas.map((h) => Math.floor(h / intervalo));
    expect(new Set(ventanas).size).toBe(horas.length);
    for (let i = 1; i < horas.length; i++) {
      expect((horas[i] ?? 0) - (horas[i - 1] ?? 0)).toBe(intervalo);
    }
  });
});

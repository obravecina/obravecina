import { describe, expect, it } from 'vitest';
import { numeroVigente, validarValor } from './configuracion/catalogo.js';
import { aBase64Url, identificadorRotativo } from './identificador-rotativo.js';
import { puedePublicarResultado } from './opiniones.js';
import { lunesSemanaLima } from './semana-lima.js';

// Reglas de privacidad de la constitución que la base de la 003 debe dejar fijadas:
// hash semanal del dispositivo (principio I y V, FR-006, FR-007) y mínimo para publicar
// (principio V, FR-010). El identificador semanal se calcula con la semana de Lima.

const claveSemana = (relleno: number) => new Uint8Array(32).fill(relleno);
const token = aBase64Url(new Uint8Array(32).fill(3));

describe('hash semanal del dispositivo (principio V, FR-006, FR-007)', () => {
  it('FR-006: el periodo del hash es el lunes de la semana de Lima de la captura', async () => {
    const captura = new Date('2026-12-14T04:59:59.000Z');
    const periodo = lunesSemanaLima(captura);
    expect(periodo).toBe('2026-12-07');
    const id = await identificadorRotativo(claveSemana(1), token, 'opinion_semana', periodo);
    expect(id).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(id).toBe(await identificadorRotativo(claveSemana(1), token, 'opinion_semana', periodo));
  });

  it('FR-007: el hash semanal nunca contiene el token del teléfono', async () => {
    const periodo = lunesSemanaLima(new Date('2026-12-16T12:00:00.000Z'));
    const id = await identificadorRotativo(claveSemana(2), token, 'opinion_semana', periodo);
    expect(id).not.toContain(token);
    for (let i = 0; i + 8 <= token.length; i += 4) {
      expect(id).not.toContain(token.slice(i, i + 8));
    }
  });

  it('FR-006: semanas de Lima distintas, con claves distintas, dan hashes sin relación', async () => {
    const semanaA = lunesSemanaLima(new Date('2026-12-16T12:00:00.000Z'));
    const semanaB = lunesSemanaLima(new Date('2026-12-23T12:00:00.000Z'));
    expect(semanaA).not.toBe(semanaB);
    const idA = await identificadorRotativo(claveSemana(4), token, 'opinion_semana', semanaA);
    const idB = await identificadorRotativo(claveSemana(5), token, 'opinion_semana', semanaB);
    expect(idA).not.toBe(idB);
  });
});

describe('mínimo de 10 opiniones para publicar (principio V, FR-010)', () => {
  it('FR-010: el catálogo no deja bajar opinion.minimo_publicar de 10', () => {
    const minimo = numeroVigente('opinion.minimo_publicar');
    expect(minimo).toBe(10);
    expect(validarValor('opinion.minimo_publicar', 9, 'municipalidad', minimo).ok).toBe(false);
    expect(validarValor('opinion.minimo_publicar', 10, 'municipalidad', minimo).ok).toBe(true);
  });

  it('FR-010: con menos del mínimo vigente no se publica el resultado', () => {
    const minimo = numeroVigente('opinion.minimo_publicar');
    expect(puedePublicarResultado(minimo - 1)).toBe(false);
    expect(puedePublicarResultado(minimo)).toBe(true);
  });
});

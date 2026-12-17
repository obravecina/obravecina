import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { aBase64Url } from './identificador-rotativo.js';
import { idAnonimoOpinion, puedePublicarResultado, semanaDeCaptura } from './opiniones.js';
import { lunesSemanaLima } from './semana-lima.js';

/**
 * T014: una opinión por teléfono, punto y semana (FR-006, FR-025; research.md D-41).
 * El identificador usa la clave `opinion_semana`, la semana de Lima de la captura y nunca
 * contiene el token. Semanas distintas dan identificadores sin relación.
 */

const clave = (relleno: number) => new Uint8Array(32).fill(relleno);
const token = aBase64Url(new Uint8Array(32).fill(7));
const otroToken = aBase64Url(new Uint8Array(32).fill(9));
const punto = '00000000-0000-4000-8000-000000000101';
const otroPunto = '00000000-0000-4000-8000-000000000103';

describe('semanaDeCaptura (FR-006, D-41)', () => {
  it('FR-006: la semana es el lunes de Lima del momento de la captura', () => {
    const captura = new Date('2026-12-14T04:59:59.000Z');
    expect(semanaDeCaptura(captura)).toBe('2026-12-07');
    expect(semanaDeCaptura(new Date('2026-12-14T05:00:00.000Z'))).toBe('2026-12-14');
    expect(semanaDeCaptura(captura)).toBe(lunesSemanaLima(captura));
  });
});

describe('idAnonimoOpinion (FR-006, FR-025)', () => {
  it('FR-006: el mismo teléfono, punto y semana dan el mismo identificador', async () => {
    const semana = semanaDeCaptura(new Date('2026-12-16T15:00:00.000Z'));
    const a = await idAnonimoOpinion(clave(1), token, punto, semana);
    const b = await idAnonimoOpinion(clave(1), token, punto, semana);
    expect(a).toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('FR-006: el identificador usa la clave opinion_semana y cambia si cambia la clave', async () => {
    const semana = '2026-12-14';
    const conUna = await idAnonimoOpinion(clave(1), token, punto, semana);
    const conOtra = await idAnonimoOpinion(clave(2), token, punto, semana);
    expect(conUna).not.toBe(conOtra);
  });

  it('FR-007 FR-006: el identificador nunca contiene el token del teléfono', async () => {
    const id = await idAnonimoOpinion(clave(3), token, punto, '2026-12-14');
    expect(id).not.toContain(token);
    for (let i = 0; i + 8 <= token.length; i += 4) {
      expect(id).not.toContain(token.slice(i, i + 8));
    }
  });

  it('FR-025: la semana es la de la captura, no la del envío', async () => {
    const capturaDomingo = new Date('2026-12-21T04:30:00.000Z');
    const envioLunes = new Date('2026-12-21T06:00:00.000Z');
    expect(semanaDeCaptura(capturaDomingo)).toBe('2026-12-14');
    expect(semanaDeCaptura(envioLunes)).toBe('2026-12-21');
    const idCaptura = await idAnonimoOpinion(
      clave(4),
      token,
      punto,
      semanaDeCaptura(capturaDomingo),
    );
    const idEnvio = await idAnonimoOpinion(clave(4), token, punto, semanaDeCaptura(envioLunes));
    expect(idCaptura).not.toBe(idEnvio);
  });

  it('FR-006: punto, teléfono o semana distintos cambian el identificador', async () => {
    const base = await idAnonimoOpinion(clave(5), token, punto, '2026-12-14');
    expect(await idAnonimoOpinion(clave(5), token, otroPunto, '2026-12-14')).not.toBe(base);
    expect(await idAnonimoOpinion(clave(5), otroToken, punto, '2026-12-14')).not.toBe(base);
    expect(await idAnonimoOpinion(clave(6), token, punto, '2026-12-21')).not.toBe(base);
  });

  it('FR-006: semanas distintas, con claves distintas, dan identificadores sin relación', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 200 }), async (relleno) => {
        const semanaA = '2026-12-14';
        const semanaB = '2026-12-21';
        const idA = await idAnonimoOpinion(clave((relleno % 250) + 1), token, punto, semanaA);
        const idB = await idAnonimoOpinion(
          clave(((relleno + 17) % 250) + 1),
          token,
          punto,
          semanaB,
        );
        expect(idA).not.toBe(idB);
        expect(idA).not.toContain(idB.slice(0, 8));
      }),
    );
  });
});

describe('puedePublicarResultado (principio V)', () => {
  it('sigue publicando solo con 10 o más opiniones', () => {
    expect(puedePublicarResultado(9)).toBe(false);
    expect(puedePublicarResultado(10)).toBe(true);
  });
});

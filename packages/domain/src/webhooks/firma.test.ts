import { describe, expect, it } from 'vitest';
import { aBytes } from '../cripto-web.js';
import { firmar, verificarFirma } from './firma.js';

// Vector fijo (D-116). El valor esperado se calculó fuera del código, con
// `openssl dgst -sha256 -hmac <secreto>` sobre "<t>.<cuerpo>", y se publica en eventos.md.
const SECRETO = 'whsec_demo_0000000000000000000000000000';
const ANTERIOR = 'whsec_demo_1111111111111111111111111111';
const T = 1766145600;
const CUERPO = '{"id":"00000000-0000-4000-8000-000000000000"}';
const V1 = 'd529e52a11aba893ffdd282a8dbc6aca80de842e2370f373f1e9b53d6f9c5c49';
const V1_ANTERIOR = '4d604251d9ad1c2f85e58db2bf3924acd1e4d2c1457cbd9d79a8b2013f2940aa';

describe('firmar (D-116, FR-010, FR-020, SC-003)', () => {
  it('da t=<t>,v1=<hex> con el vector fijo', async () => {
    expect(await firmar([SECRETO], T, CUERPO)).toBe(`t=${T},v1=${V1}`);
  });

  it('con dos secretos da dos v1, en orden nuevo, anterior (FR-015)', async () => {
    expect(await firmar([SECRETO, ANTERIOR], T, CUERPO)).toBe(`t=${T},v1=${V1},v1=${V1_ANTERIOR}`);
  });

  it('firma los bytes del cuerpo tal cual (también con caracteres no ASCII)', async () => {
    const a = await firmar([SECRETO], T, '{"n":"ñ"}');
    const b = await firmar([SECRETO], T, aBytes('{"n":"ñ"}'));
    expect(a).toBe(b);
    expect(a).not.toBe(await firmar([SECRETO], T, '{"n":"n"}'));
  });

  it('sin secretos falla', async () => {
    await expect(firmar([], T, CUERPO)).rejects.toThrow();
  });
});

describe('verificarFirma', () => {
  const tolerancia = 5;
  const verificar = (encabezado: string, secretos: string[], ahora = T, cuerpo = CUERPO) =>
    verificarFirma({ encabezado, secretos, cuerpo, ahoraSeg: ahora, toleranciaMin: tolerancia });

  it('acepta con el secreto vigente', async () => {
    expect(await verificar(`t=${T},v1=${V1}`, [SECRETO])).toEqual({ ok: true });
  });

  it('durante una rotación acepta con cualquiera de las dos firmas', async () => {
    const doble = await firmar([SECRETO, ANTERIOR], T, CUERPO);
    expect(await verificar(doble, [ANTERIOR])).toEqual({ ok: true });
    expect(await verificar(doble, [SECRETO])).toEqual({ ok: true });
    expect(await verificar(doble, ['whsec_otro'])).toEqual({ ok: false, motivo: 'no_coincide' });
  });

  it('rechaza un byte cambiado del cuerpo', async () => {
    const e = `t=${T},v1=${V1}`;
    expect(await verificar(e, [SECRETO], T, CUERPO.replace('0000', '0001'))).toEqual({
      ok: false,
      motivo: 'no_coincide',
    });
  });

  it('rechaza una marca fuera de la tolerancia, en ambos sentidos', async () => {
    const e = `t=${T},v1=${V1}`;
    expect(await verificar(e, [SECRETO], T + 5 * 60)).toEqual({ ok: true });
    expect(await verificar(e, [SECRETO], T + 5 * 60 + 1)).toEqual({
      ok: false,
      motivo: 'fuera_de_tolerancia',
    });
    expect(await verificar(e, [SECRETO], T - 5 * 60 - 1)).toEqual({
      ok: false,
      motivo: 'fuera_de_tolerancia',
    });
  });

  it('una marca alterada no coincide aunque esté dentro de la tolerancia', async () => {
    expect(await verificar(`t=${T + 1},v1=${V1}`, [SECRETO], T + 1)).toEqual({
      ok: false,
      motivo: 'no_coincide',
    });
  });

  it.each([
    '',
    'v1=abc',
    `t=${T}`,
    `t=abc,v1=${V1}`,
    `t=${T},v2=${V1}`,
    `t=${T},v1=`,
    `t=${T},t=${T},v1=${V1}`,
  ])('rechaza el encabezado mal formado %j', async (e) => {
    expect(await verificar(e, [SECRETO])).toEqual({ ok: false, motivo: 'formato' });
  });

  it('una v1 de largo distinto no coincide y no lanza (tiempo constante)', async () => {
    expect(await verificar(`t=${T},v1=abcd`, [SECRETO])).toEqual({
      ok: false,
      motivo: 'no_coincide',
    });
  });
});

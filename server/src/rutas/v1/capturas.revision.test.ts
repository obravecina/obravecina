import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { SubidaFirmada, TipoFoto } from '@obravecina/ports';
import { montar, pedidoCaptura, TOKEN } from './prueba-apoyo.js';

/**
 * T031: segunda revisión en el servidor (002 FR-010, FR-011 y FR-016). Una cara sin cubrir
 * sale corregida y marcada; el objeto recibido se borra; el EXIF no se guarda.
 */

const FIXTURES = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/edge-blur/src/__fixtures__',
);

interface Reservada {
  capturaId: string;
  expiraEn: string;
  subida: { url: string; campos: Record<string, string> };
}

function textoDe(archivo: Uint8Array): string {
  let texto = '';
  for (const byte of archivo) texto += String.fromCharCode(byte);
  return texto;
}

async function reservarYSubir(
  m: ReturnType<typeof montar>,
  archivo: Uint8Array,
  tipoMime: TipoFoto,
): Promise<Reservada> {
  const res = await m.post(
    '/api/v1/capturas',
    pedidoCaptura({
      tipoMime,
      bytes: archivo.byteLength,
      zonasAuto: 0,
      zonasVecino: 0,
      versionDetectoresTel: 'caras-2023mar+placas-2023mar',
    }),
  );
  expect(res.status).toBe(201);
  const r = (await res.json()) as Reservada;
  const subida: SubidaFirmada = { ...r.subida, expiraEn: new Date(r.expiraEn) };
  expect(await m.almacen.subir(subida, archivo, tipoMime)).toBe(true);
  return r;
}

describe('POST /api/v1/capturas/{id}/confirmar: revisión del servidor', () => {
  it('FR-010: una foto con una cara sin cubrir sale corregida y marcada, y el objeto recibido se borra', async () => {
    const m = montar();
    const archivo = new Uint8Array(readFileSync(join(FIXTURES, 'cara-sintetica.jpg')));
    const r = await reservarYSubir(m, archivo, 'image/jpeg');
    const recibido = (await m.capturas.obtener(r.capturaId))?.objeto;
    expect(recibido).toMatch(/^cuarentena\//);

    const res = await m.post(`/api/v1/capturas/${r.capturaId}/confirmar`, {
      tokenDispositivo: TOKEN,
    });
    expect(res.status).toBe(202);

    const fila = await m.capturas.obtener(r.capturaId);
    expect(fila?.estado).toBe('revisada');
    expect(fila?.corregidaEnServidor).toBe(true);
    expect(fila?.zonasServidor ?? 0).toBeGreaterThan(0);
    expect(fila?.revisadaEn).toBeInstanceOf(Date);
    expect(fila?.objeto.startsWith('revisadas/')).toBe(true);
    expect(await m.almacen.existe(recibido ?? '')).toBe(false);
    expect(await m.almacen.existe(fila?.objeto ?? '')).toBe(true);
  }, 60_000);

  it('FR-011: una foto con EXIF se guarda sin él', async () => {
    const m = montar();
    const archivo = new Uint8Array(readFileSync(join(FIXTURES, 'entrada-con-exif.jpg')));
    expect(textoDe(archivo)).toContain('Exif');
    expect(textoDe(archivo)).toContain('CamaraDemo');

    const r = await reservarYSubir(m, archivo, 'image/jpeg');
    const recibido = (await m.capturas.obtener(r.capturaId))?.objeto ?? '';
    expect(
      (
        await m.post(`/api/v1/capturas/${r.capturaId}/confirmar`, {
          tokenDispositivo: TOKEN,
        })
      ).status,
    ).toBe(202);

    const fila = await m.capturas.obtener(r.capturaId);
    const guardado = await m.almacen.leer(fila?.objeto ?? '');
    expect(guardado).toBeDefined();
    const texto = textoDe(guardado ?? new Uint8Array());
    expect(texto).not.toContain('Exif');
    expect(texto).not.toContain('CamaraDemo');
    expect(texto).not.toContain('http://ns.adobe.com/xap/');
    expect(await m.almacen.existe(recibido)).toBe(false);
  }, 60_000);

  it('FR-016: se registran las versiones de detectores y los conteos', async () => {
    const m = montar();
    const archivo = new Uint8Array(readFileSync(join(FIXTURES, 'cara-sintetica.jpg')));
    const r = await reservarYSubir(m, archivo, 'image/jpeg');
    expect(
      (
        await m.post(`/api/v1/capturas/${r.capturaId}/confirmar`, {
          tokenDispositivo: TOKEN,
        })
      ).status,
    ).toBe(202);

    const fila = await m.capturas.obtener(r.capturaId);
    expect(fila).toMatchObject({
      zonasAuto: 0,
      zonasVecino: 0,
      versionDetectoresTel: 'caras-2023mar+placas-2023mar',
      versionDetectoresSrv: 'caras-2023mar+placas-2023mar',
    });
    expect(fila?.zonasServidor ?? 0).toBeGreaterThan(0);
  }, 60_000);
});

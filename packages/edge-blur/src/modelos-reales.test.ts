import { parametro } from '@obravecina/domain';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { detectorNodePrueba } from './detector-node-prueba.js';
import { procesarFoto, type ParametrosDifuminado } from './index.js';
import { LienzoSharpPrueba, rgbaDesdeArchivo } from './lienzo-prueba.js';
import type { ImagenRGBA } from './puertos.js';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '__fixtures__');

function numeroDefecto(clave: string): number {
  const p = parametro(clave);
  if (p.tipo === 'texto') throw new Error(`El parámetro ${clave} no es numérico`);
  return p.defecto;
}

function parametrosPorDefecto(): ParametrosDifuminado {
  return {
    margenPct: numeroDefecto('difuminado.margen_pct'),
    ladoMaxPx: numeroDefecto('difuminado.lado_max_px'),
    pesoObjetivoKb: numeroDefecto('difuminado.peso_objetivo_kb'),
    umbralCaras: numeroDefecto('difuminado.umbral_caras'),
    umbralPlacas: numeroDefecto('difuminado.umbral_placas'),
  };
}

async function rgbaReducida(
  original: ImagenRGBA,
  ancho: number,
  alto: number,
): Promise<Uint8Array> {
  const { data } = await sharp(Buffer.from(original.datos), {
    raw: { width: original.ancho, height: original.alto, channels: 4 },
  })
    .resize(ancho, alto, { fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return data;
}

function diferenciaMedia(
  a: Uint8Array,
  b: Uint8Array,
  ancho: number,
  x: number,
  y: number,
  w: number,
  h: number,
): number {
  let suma = 0;
  let n = 0;
  const x1 = Math.min(ancho, x + w);
  const alto = Math.floor(a.length / 4 / ancho);
  const y1 = Math.min(alto, y + h);
  for (let py = Math.max(0, y); py < y1; py++) {
    for (let px = Math.max(0, x); px < x1; px++) {
      const i = (py * ancho + px) * 4;
      suma += Math.abs((a[i] ?? 0) - (b[i] ?? 0));
      suma += Math.abs((a[i + 1] ?? 0) - (b[i + 1] ?? 0));
      suma += Math.abs((a[i + 2] ?? 0) - (b[i + 2] ?? 0));
      n += 3;
    }
  }
  return n === 0 ? 0 : suma / n;
}

async function zonasCubiertas(
  ruta: string,
  regiones: readonly { x: number; y: number; ancho: number; alto: number }[],
): Promise<{ zonasAuto: number; diferencias: number[] }> {
  const original = await rgbaDesdeArchivo(ruta);
  const resultado = await procesarFoto(original, {
    detector: await detectorNodePrueba(),
    lienzo: new LienzoSharpPrueba(),
    parametros: parametrosPorDefecto(),
  });
  expect(resultado.estado).toBe('ok');
  if (resultado.estado !== 'ok') return { zonasAuto: 0, diferencias: [] };
  const salida = await sharp(Buffer.from(resultado.archivo))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const referencia = await rgbaReducida(original, salida.info.width, salida.info.height);
  const escalaX = salida.info.width / original.ancho;
  const escalaY = salida.info.height / original.alto;
  const diferencias = regiones.map((region) =>
    diferenciaMedia(
      referencia,
      salida.data,
      salida.info.width,
      Math.floor(region.x * escalaX),
      Math.floor(region.y * escalaY),
      Math.max(2, Math.ceil(region.ancho * escalaX)),
      Math.max(2, Math.ceil(region.alto * escalaY)),
    ),
  );
  return { zonasAuto: resultado.zonasAuto, diferencias };
}

describe('modelos reales (FR-001, FR-003)', () => {
  it('FR-001: la escena sintética sale con las caras y la placa cubiertas', async () => {
    const { zonasAuto, diferencias } = await zonasCubiertas(
      join(FIXTURES, 'escena-caras-y-placa.png'),
      [
        { x: 160, y: 140, ancho: 145, alto: 180 },
        { x: 860, y: 220, ancho: 58, alto: 72 },
        { x: 480, y: 700, ancho: 280, alto: 90 },
      ],
    );
    expect(zonasAuto).toBeGreaterThanOrEqual(3);
    for (const diferencia of diferencias) expect(diferencia).toBeGreaterThan(8);
  }, 60_000);

  it('FR-003: una cara de 25 px en una foto de 4000 px queda cubierta', async () => {
    const { zonasAuto, diferencias } = await zonasCubiertas(
      join(FIXTURES, 'cara-25px-en-4000.png'),
      [
        { x: 2100, y: 900, ancho: 22, alto: 25 },
        { x: 900, y: 1500, ancho: 160, alto: 52 },
      ],
    );
    expect(zonasAuto).toBeGreaterThanOrEqual(2);
    for (const diferencia of diferencias) expect(diferencia).toBeGreaterThan(6);
  }, 120_000);
});

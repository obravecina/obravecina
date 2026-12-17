import { parametro } from '@obravecina/domain';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { detectorNodePrueba } from './detector-node-prueba.js';
import { procesarFoto, type ParametrosDifuminado } from './index.js';
import { LienzoSharpPrueba, rgbaDesdeArchivo } from './lienzo-prueba.js';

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

function textoDe(archivo: Uint8Array): string {
  let texto = '';
  for (const byte of archivo) texto += String.fromCharCode(byte);
  return texto;
}

describe('FR-006: el archivo de salida no conserva metadatos', () => {
  it('FR-006: no hay EXIF, XMP ni IPTC aunque la entrada los tenga, y el lado mayor no pasa el máximo', async () => {
    const entrada = join(FIXTURES, 'entrada-con-exif.jpg');
    const metaEntrada = await sharp(entrada).metadata();
    expect(metaEntrada.exif).toBeDefined();
    expect(textoDe(new Uint8Array(readFileSync(entrada)))).toContain('CamaraDemo');

    const parametros = parametrosPorDefecto();
    const resultado = await procesarFoto(await rgbaDesdeArchivo(entrada), {
      detector: await detectorNodePrueba(),
      lienzo: new LienzoSharpPrueba(),
      parametros,
    });
    expect(resultado.estado).toBe('ok');
    if (resultado.estado !== 'ok') return;

    const texto = textoDe(resultado.archivo);
    expect(texto).not.toContain('Exif');
    expect(texto).not.toContain('http://ns.adobe.com/xap/');
    expect(texto).not.toContain('Photoshop 3.0');
    expect(texto).not.toContain('XML:com.adobe.xmp');
    expect(texto).not.toContain('CamaraDemo');
    expect(texto).not.toContain('ObraVecina-demo');

    const meta = await sharp(Buffer.from(resultado.archivo)).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(meta.iptc).toBeUndefined();
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBeLessThanOrEqual(parametros.ladoMaxPx);
    expect(Math.max(metaEntrada.width ?? 0, metaEntrada.height ?? 0)).toBeGreaterThan(
      parametros.ladoMaxPx,
    );
  }, 60_000);
});

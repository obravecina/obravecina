import { parametro } from '@obravecina/domain';
import { describe, expect, it } from 'vitest';
import { procesarFoto, type ParametrosDifuminado } from './index.js';
import { LienzoSharpPrueba } from './lienzo-prueba.js';
import type { Caja, Detector, ImagenRGBA, TipoZona } from './puertos.js';

/**
 * T038: SC-007. El 95% de las imágenes sintéticas grandes sale con 700 KB o menos.
 * Las imágenes se generan aquí: no hay fotos de personas reales (D-39, principio X).
 */

const TOPE_SC007_BYTES = 700 * 1024;
const CANTIDAD = 20;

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

/** Generador congruencial reproducible: cada semilla da la misma imagen. */
function siguiente(estado: number): number {
  return (Math.imul(estado, 1664525) + 1013904223) >>> 0;
}

/**
 * Foto sintética grande: cielo, suelo, un bloque de "obra" y un grano leve.
 * No es ruido incompresible: representa una foto de cámara, no un PNG de prueba.
 */
function imagenGrandeSintetica(semilla: number, ancho: number, alto: number): ImagenRGBA {
  const datos = new Uint8ClampedArray(ancho * alto * 4);
  let estado = semilla >>> 0;
  const horizonte = Math.round(alto * (0.42 + ((semilla % 9) - 4) * 0.01));
  for (let y = 0; y < alto; y++) {
    const cielo = y < horizonte;
    for (let x = 0; x < ancho; x++) {
      estado = siguiente(estado);
      const grano = (estado & 15) - 7;
      const i = (y * ancho + x) * 4;
      if (cielo) {
        datos[i] = Math.max(0, Math.min(255, 120 + Math.round((y / horizonte) * 40) + grano));
        datos[i + 1] = Math.max(0, Math.min(255, 160 + Math.round((y / horizonte) * 30) + grano));
        datos[i + 2] = Math.max(0, Math.min(255, 200 + grano));
      } else {
        datos[i] = Math.max(0, Math.min(255, 90 + grano + ((x >> 5) & 7)));
        datos[i + 1] = Math.max(0, Math.min(255, 85 + grano));
        datos[i + 2] = Math.max(0, Math.min(255, 70 + grano));
      }
      datos[i + 3] = 255;
    }
  }
  const bx = Math.round(ancho * 0.35);
  const by = Math.round(alto * 0.38);
  const bw = Math.round(ancho * 0.28);
  const bh = Math.round(alto * 0.4);
  for (let y = by; y < by + bh && y < alto; y++) {
    for (let x = bx; x < bx + bw && x < ancho; x++) {
      const i = (y * ancho + x) * 4;
      datos[i] = 180;
      datos[i + 1] = 90;
      datos[i + 2] = 40;
    }
  }
  return { ancho, alto, datos };
}

class DetectorFalsoTamano implements Detector {
  readonly version = 'falso-tamano-1';

  async detectar(imagen: ImagenRGBA, tipo: TipoZona): Promise<readonly Caja[]> {
    const lado = tipo === 'cara' ? 48 : 36;
    return [
      {
        x: Math.round(imagen.ancho * (tipo === 'cara' ? 0.2 : 0.6)),
        y: Math.round(imagen.alto * (tipo === 'cara' ? 0.25 : 0.7)),
        ancho: lado,
        alto: lado,
        confianza: 0.99,
        tipo,
      },
    ];
  }
}

describe('SC-007: el 95% de las fotos enviadas pesa 700 KB o menos', () => {
  it('SC-007: el 95% de las imágenes sintéticas grandes sale con 700 KB o menos', async () => {
    const parametros = parametrosPorDefecto();
    const ladoMayor = parametros.ladoMaxPx + 800;
    const pesos: number[] = [];

    for (let i = 0; i < CANTIDAD; i++) {
      const foto = imagenGrandeSintetica(1000 + i * 17, ladoMayor, Math.round(ladoMayor * 0.75));
      expect(Math.max(foto.ancho, foto.alto)).toBeGreaterThan(parametros.ladoMaxPx);
      const resultado = await procesarFoto(foto, {
        detector: new DetectorFalsoTamano(),
        lienzo: new LienzoSharpPrueba(),
        parametros,
      });
      expect(resultado.estado).toBe('ok');
      if (resultado.estado !== 'ok') return;
      pesos.push(resultado.archivo.byteLength);
    }

    const dentro = pesos.filter((bytes) => bytes <= TOPE_SC007_BYTES).length;
    expect(
      dentro / pesos.length,
      `pesos (bytes): ${pesos.join(', ')}`,
    ).toBeGreaterThanOrEqual(0.95);
  }, 180_000);
});

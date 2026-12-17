import { parametro } from '@obravecina/domain';
import { describe, expect, it } from 'vitest';
import { procesarFoto, type ParametrosDifuminado } from './index.js';
import type { Caja, Detector, ImagenRGBA, Lienzo, Rect, TipoZona } from './puertos.js';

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

function imagenConPlaca(): ImagenRGBA {
  const ancho = 80;
  const alto = 60;
  const datos = new Uint8ClampedArray(ancho * alto * 4);
  for (let i = 0; i < datos.length; i += 4) {
    datos[i] = 20;
    datos[i + 1] = 20;
    datos[i + 2] = 20;
    datos[i + 3] = 255;
  }
  for (let y = 20; y < 36; y++) {
    for (let x = 24; x < 56; x++) {
      const i = (y * ancho + x) * 4;
      datos[i] = 30;
      datos[i + 1] = 70;
      datos[i + 2] = 180;
    }
  }
  return { ancho, alto, datos };
}

class DetectorPlacas implements Detector {
  readonly version = 'caras-2023mar+placas-2023mar';
  async detectar(_imagen: ImagenRGBA, tipo: TipoZona): Promise<readonly Caja[]> {
    if (tipo !== 'placa') return [];
    return [{ x: 24, y: 20, ancho: 32, alto: 16, confianza: 0.95, tipo: 'placa' }];
  }
}

class LienzoMinimo implements Lienzo {
  zonas = 0;
  pixelar(imagen: ImagenRGBA, zona: Rect): void {
    this.zonas++;
    const x0 = Math.max(0, Math.floor(zona.x));
    const y0 = Math.max(0, Math.floor(zona.y));
    const x1 = Math.min(imagen.ancho, Math.ceil(zona.x + zona.ancho));
    const y1 = Math.min(imagen.alto, Math.ceil(zona.y + zona.alto));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * imagen.ancho + x) * 4;
        imagen.datos[i] = 0;
        imagen.datos[i + 1] = 0;
        imagen.datos[i + 2] = 0;
      }
    }
  }
  desenfocar(): void {}
  reducir(imagen: ImagenRGBA): ImagenRGBA {
    return imagen;
  }
  async codificar(imagen: ImagenRGBA): Promise<Uint8Array> {
    return new Uint8Array(imagen.datos);
  }
}

describe('FR-018: detector de placas bajo la meta', () => {
  it('FR-018: con el detector bajo la meta sigue difuminando placas y marca placasBajoMeta', async () => {
    const lienzo = new LienzoMinimo();
    const foto = imagenConPlaca();
    const original = new Uint8ClampedArray(foto.datos);
    const resultado = await procesarFoto(foto, {
      detector: new DetectorPlacas(),
      lienzo,
      parametros: parametrosPorDefecto(),
      placasBajoMeta: true,
    });
    expect(resultado.estado).toBe('ok');
    if (resultado.estado !== 'ok') return;
    expect(resultado.placasBajoMeta).toBe(true);
    expect(resultado.versionDetectores).toBe('caras-2023mar+placas-2023mar');
    expect(resultado.zonasAuto).toBeGreaterThan(0);
    expect(lienzo.zonas).toBeGreaterThan(0);
    let cambiados = 0;
    for (let i = 0; i < original.length; i++) if (original[i] !== resultado.archivo[i]) cambiados++;
    expect(cambiados).toBeGreaterThan(0);
  });

  it('FR-018: con un detector que cumple la meta, placasBajoMeta es falso', async () => {
    const resultado = await procesarFoto(imagenConPlaca(), {
      detector: new DetectorPlacas(),
      lienzo: new LienzoMinimo(),
      parametros: parametrosPorDefecto(),
      placasBajoMeta: false,
    });
    expect(resultado.estado).toBe('ok');
    if (resultado.estado !== 'ok') return;
    expect(resultado.placasBajoMeta).toBe(false);
    expect(resultado.zonasAuto).toBeGreaterThan(0);
  });
});

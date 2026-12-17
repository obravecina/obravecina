import { numeroVigente } from '@obravecina/domain';
import { describe, expect, it } from 'vitest';
import { procesarFoto, type ParametrosDifuminado } from './index.js';
import type { Caja, Detector, ImagenRGBA, Lienzo, Rect, TipoZona } from './puertos.js';

/**
 * T027: las zonas del vecino reciben el mismo tratamiento y margen; deshacer quita solo
 * las del vecino (FR-005).
 */

function parametrosPorDefecto(): ParametrosDifuminado {
  return {
    margenPct: numeroVigente('difuminado.margen_pct'),
    ladoMaxPx: numeroVigente('difuminado.lado_max_px'),
    pesoObjetivoKb: numeroVigente('difuminado.peso_objetivo_kb'),
    umbralCaras: numeroVigente('difuminado.umbral_caras'),
    umbralPlacas: numeroVigente('difuminado.umbral_placas'),
  };
}

function imagenLlena(ancho: number, alto: number, r: number, g: number, b: number): ImagenRGBA {
  const datos = new Uint8ClampedArray(ancho * alto * 4);
  for (let i = 0; i < datos.length; i += 4) {
    datos[i] = r;
    datos[i + 1] = g;
    datos[i + 2] = b;
    datos[i + 3] = 255;
  }
  return { ancho, alto, datos };
}

function pintar(
  imagen: ImagenRGBA,
  x: number,
  y: number,
  lado: number,
  color: readonly [number, number, number],
): void {
  for (let py = y; py < y + lado; py++) {
    for (let px = x; px < x + lado; px++) {
      const i = (py * imagen.ancho + px) * 4;
      // Damas: un parche liso no cambia de color al pixelar, y el centro seguiría igual.
      const claro = (px + py) % 2 === 0;
      imagen.datos[i] = claro ? color[0] : Math.max(0, color[0] - 80);
      imagen.datos[i + 1] = claro ? color[1] : Math.max(0, color[1] - 80);
      imagen.datos[i + 2] = claro ? color[2] : Math.max(0, color[2] - 80);
    }
  }
}

class DetectorMarcador implements Detector {
  readonly version = 'falso-vecino-1';
  constructor(private readonly color: readonly [number, number, number]) {}

  async detectar(imagen: ImagenRGBA, tipo: TipoZona): Promise<readonly Caja[]> {
    let minX = imagen.ancho;
    let minY = imagen.alto;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < imagen.alto; y++) {
      for (let x = 0; x < imagen.ancho; x++) {
        const i = (y * imagen.ancho + x) * 4;
        const r = imagen.datos[i] ?? 0;
        const g = imagen.datos[i + 1] ?? 0;
        const b = imagen.datos[i + 2] ?? 0;
        const cerca =
          Math.abs(r - this.color[0]) <= 80 &&
          Math.abs(g - this.color[1]) <= 80 &&
          Math.abs(b - this.color[2]) <= 80 &&
          r + g + b > 40;
        if (cerca) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return [];
    return [
      {
        x: minX,
        y: minY,
        ancho: maxX - minX + 1,
        alto: maxY - minY + 1,
        confianza: 0.99,
        tipo,
      },
    ];
  }
}

class LienzoMemoria implements Lienzo {
  pixelar(imagen: ImagenRGBA, zona: Rect, bloque: number): void {
    const x0 = Math.max(0, Math.floor(zona.x));
    const y0 = Math.max(0, Math.floor(zona.y));
    const x1 = Math.min(imagen.ancho, Math.ceil(zona.x + zona.ancho));
    const y1 = Math.min(imagen.alto, Math.ceil(zona.y + zona.alto));
    const paso = Math.max(1, Math.round(bloque));
    for (let y = y0; y < y1; y += paso) {
      for (let x = x0; x < x1; x += paso) {
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        const yb = Math.min(y1, y + paso);
        const xb = Math.min(x1, x + paso);
        for (let py = y; py < yb; py++) {
          for (let px = x; px < xb; px++) {
            const i = (py * imagen.ancho + px) * 4;
            r += imagen.datos[i] ?? 0;
            g += imagen.datos[i + 1] ?? 0;
            b += imagen.datos[i + 2] ?? 0;
            n++;
          }
        }
        if (n === 0) continue;
        r = Math.round(r / n);
        g = Math.round(g / n);
        b = Math.round(b / n);
        for (let py = y; py < yb; py++) {
          for (let px = x; px < xb; px++) {
            const i = (py * imagen.ancho + px) * 4;
            imagen.datos[i] = r;
            imagen.datos[i + 1] = g;
            imagen.datos[i + 2] = b;
          }
        }
      }
    }
  }

  desenfocar(imagen: ImagenRGBA, zona: Rect, radio: number): void {
    const r = Math.max(1, Math.round(radio));
    const x0 = Math.max(0, Math.floor(zona.x));
    const y0 = Math.max(0, Math.floor(zona.y));
    const x1 = Math.min(imagen.ancho, Math.ceil(zona.x + zona.ancho));
    const y1 = Math.min(imagen.alto, Math.ceil(zona.y + zona.alto));
    const copia = new Uint8ClampedArray(imagen.datos);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let n = 0;
        for (let dy = -r; dy <= r; dy++) {
          const py = y + dy;
          if (py < 0 || py >= imagen.alto) continue;
          for (let dx = -r; dx <= r; dx++) {
            const px = x + dx;
            if (px < 0 || px >= imagen.ancho) continue;
            const i = (py * imagen.ancho + px) * 4;
            sr += copia[i] ?? 0;
            sg += copia[i + 1] ?? 0;
            sb += copia[i + 2] ?? 0;
            n++;
          }
        }
        const i = (y * imagen.ancho + x) * 4;
        imagen.datos[i] = Math.round(sr / n);
        imagen.datos[i + 1] = Math.round(sg / n);
        imagen.datos[i + 2] = Math.round(sb / n);
      }
    }
  }

  reducir(imagen: ImagenRGBA, ladoMayor: number): ImagenRGBA {
    const lado = Math.max(imagen.ancho, imagen.alto);
    if (lado <= ladoMayor) return imagen;
    return imagen;
  }

  async codificar(imagen: ImagenRGBA): Promise<Uint8Array> {
    const encabezado = new Uint8Array(12);
    encabezado.set([0x4f, 0x56, 0x57, 0x50]);
    const vista = new DataView(encabezado.buffer);
    vista.setUint32(4, imagen.ancho);
    vista.setUint32(8, imagen.alto);
    const salida = new Uint8Array(12 + imagen.datos.byteLength);
    salida.set(encabezado, 0);
    salida.set(imagen.datos, 12);
    return salida;
  }
}

function pixeles(archivo: Uint8Array): Uint8Array {
  return archivo.subarray(12);
}

function distinto(
  pixelesArchivo: Uint8Array,
  original: Uint8ClampedArray,
  ancho: number,
  x: number,
  y: number,
): boolean {
  const i = (y * ancho + x) * 4;
  return (
    pixelesArchivo[i] !== original[i] ||
    pixelesArchivo[i + 1] !== original[i + 1] ||
    pixelesArchivo[i + 2] !== original[i + 2]
  );
}

const CARA: readonly [number, number, number] = [220, 40, 40];
const CASA: readonly [number, number, number] = [30, 90, 200];

describe('FR-005: zonas que agrega el vecino', () => {
  it('FR-005: las zonas del vecino reciben el mismo tratamiento y margen', async () => {
    const parametros = parametrosPorDefecto();
    const foto = imagenLlena(200, 160, 16, 16, 16);
    pintar(foto, 20, 20, 24, CARA);
    const zonaVecino: Rect = { x: 120, y: 80, ancho: 20, alto: 20 };
    pintar(foto, zonaVecino.x, zonaVecino.y, zonaVecino.ancho, CASA);
    const original = new Uint8ClampedArray(foto.datos);

    const sinVecino = await procesarFoto(
      { ancho: foto.ancho, alto: foto.alto, datos: new Uint8ClampedArray(original) },
      {
        detector: new DetectorMarcador(CARA),
        lienzo: new LienzoMemoria(),
        parametros,
      },
    );
    const conVecino = await procesarFoto(
      { ancho: foto.ancho, alto: foto.alto, datos: new Uint8ClampedArray(original) },
      {
        detector: new DetectorMarcador(CARA),
        lienzo: new LienzoMemoria(),
        parametros,
        zonasVecino: [zonaVecino],
      },
    );

    expect(sinVecino.estado).toBe('ok');
    expect(conVecino.estado).toBe('ok');
    if (sinVecino.estado !== 'ok' || conVecino.estado !== 'ok') return;

    expect(conVecino.zonasAuto).toBe(sinVecino.zonasAuto);
    expect(conVecino.zonasVecino).toBe(1);
    expect(sinVecino.zonasVecino).toBe(0);

    const pxSin = pixeles(sinVecino.archivo);
    const pxCon = pixeles(conVecino.archivo);
    const cx = zonaVecino.x + 10;
    const cy = zonaVecino.y + 10;
    expect(distinto(pxSin, original, foto.ancho, cx, cy)).toBe(false);
    expect(distinto(pxCon, original, foto.ancho, cx, cy)).toBe(true);

    const margen = Math.floor(zonaVecino.ancho * (parametros.margenPct / 100));
    expect(margen).toBeGreaterThan(0);
    const fueraDelNucleo = zonaVecino.x - Math.max(1, Math.floor(margen / 2));
    expect(fueraDelNucleo).toBeGreaterThanOrEqual(0);
    expect(distinto(pxCon, original, foto.ancho, fueraDelNucleo, cy)).toBe(true);
    expect(distinto(pxSin, original, foto.ancho, fueraDelNucleo, cy)).toBe(false);

    // La zona automática sigue cubierta en los dos resultados.
    expect(distinto(pxCon, original, foto.ancho, 30, 30)).toBe(true);
    expect(distinto(pxSin, original, foto.ancho, 30, 30)).toBe(true);
  });

  it('FR-005: deshacer quita solo las zonas del vecino', async () => {
    const parametros = parametrosPorDefecto();
    const foto = imagenLlena(200, 160, 16, 16, 16);
    pintar(foto, 20, 20, 24, CARA);
    const zonaA: Rect = { x: 110, y: 40, ancho: 18, alto: 18 };
    const zonaB: Rect = { x: 150, y: 100, ancho: 18, alto: 18 };
    pintar(foto, zonaA.x, zonaA.y, zonaA.ancho, CASA);
    pintar(foto, zonaB.x, zonaB.y, zonaB.ancho, [40, 180, 70]);
    const original = new Uint8ClampedArray(foto.datos);

    const deps = {
      detector: new DetectorMarcador(CARA),
      lienzo: new LienzoMemoria(),
      parametros,
    };
    const conDos = await procesarFoto(
      { ancho: foto.ancho, alto: foto.alto, datos: new Uint8ClampedArray(original) },
      { ...deps, zonasVecino: [zonaA, zonaB] },
    );
    // Deshacer: se vuelve a procesar el original solo con las zonas del vecino que quedan.
    const trasDeshacer = await procesarFoto(
      { ancho: foto.ancho, alto: foto.alto, datos: new Uint8ClampedArray(original) },
      { ...deps, zonasVecino: [zonaA] },
    );
    const sinVecino = await procesarFoto(
      { ancho: foto.ancho, alto: foto.alto, datos: new Uint8ClampedArray(original) },
      deps,
    );

    expect(conDos.estado).toBe('ok');
    expect(trasDeshacer.estado).toBe('ok');
    expect(sinVecino.estado).toBe('ok');
    if (conDos.estado !== 'ok' || trasDeshacer.estado !== 'ok' || sinVecino.estado !== 'ok') return;

    expect(conDos.zonasVecino).toBe(2);
    expect(trasDeshacer.zonasVecino).toBe(1);
    expect(trasDeshacer.zonasAuto).toBe(sinVecino.zonasAuto);

    const pxDos = pixeles(conDos.archivo);
    const pxUno = pixeles(trasDeshacer.archivo);
    expect(distinto(pxDos, original, foto.ancho, zonaB.x + 8, zonaB.y + 8)).toBe(true);
    expect(distinto(pxUno, original, foto.ancho, zonaB.x + 8, zonaB.y + 8)).toBe(false);
    expect(distinto(pxUno, original, foto.ancho, zonaA.x + 8, zonaA.y + 8)).toBe(true);
    // Las automáticas no se pueden quitar: siguen cubiertas aunque se deshagan las del vecino.
    expect(distinto(pxUno, original, foto.ancho, 30, 30)).toBe(true);
    expect(distinto(pixeles(sinVecino.archivo), original, foto.ancho, 30, 30)).toBe(true);
  });
});

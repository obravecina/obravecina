import { parametro } from '@obravecina/domain';
import { describe, expect, it } from 'vitest';
import { detectarZonas, procesarFoto, type ParametrosDifuminado } from './index.js';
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

function pintarMarcador(
  imagen: ImagenRGBA,
  x: number,
  y: number,
  lado: number,
  color: readonly [number, number, number],
): void {
  for (let py = y; py < y + lado; py++) {
    for (let px = x; px < x + lado; px++) {
      const i = (py * imagen.ancho + px) * 4;
      imagen.datos[i] = color[0];
      imagen.datos[i + 1] = color[1];
      imagen.datos[i + 2] = color[2];
      imagen.datos[i + 3] = 255;
    }
  }
}

function cajaDelMarcador(
  imagen: ImagenRGBA,
  color: readonly [number, number, number],
  tipo: TipoZona,
  altoMinimo: number,
): Caja | undefined {
  let minX = imagen.ancho;
  let minY = imagen.alto;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < imagen.alto; y++) {
    for (let x = 0; x < imagen.ancho; x++) {
      const i = (y * imagen.ancho + x) * 4;
      if (
        imagen.datos[i] === color[0] &&
        imagen.datos[i + 1] === color[1] &&
        imagen.datos[i + 2] === color[2]
      ) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return undefined;
  const alto = maxY - minY + 1;
  if (alto < altoMinimo) return undefined;
  return {
    x: minX,
    y: minY,
    ancho: maxX - minX + 1,
    alto,
    confianza: 0.99,
    tipo,
  };
}

class DetectorFalso implements Detector {
  readonly version = 'falso-contrato-1';
  falla = false;
  readonly vistos: { ancho: number; alto: number }[] = [];

  constructor(
    private readonly color: readonly [number, number, number],
    private readonly altoMinimo = 1,
  ) {}

  async detectar(imagen: ImagenRGBA, tipo: TipoZona): Promise<readonly Caja[]> {
    this.vistos.push({ ancho: imagen.ancho, alto: imagen.alto });
    if (this.falla) throw new Error('detector caído');
    const caja = cajaDelMarcador(imagen, this.color, tipo, this.altoMinimo);
    return caja ? [caja] : [];
  }
}

/** Lienzo de referencia en memoria: pixelado, desenfoque, reducción y un contenedor sin metadatos. */
class LienzoReferencia implements Lienzo {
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
    const escala = ladoMayor / lado;
    const ancho = Math.max(1, Math.round(imagen.ancho * escala));
    const alto = Math.max(1, Math.round(imagen.alto * escala));
    const datos = new Uint8ClampedArray(ancho * alto * 4);
    for (let y = 0; y < alto; y++) {
      const sy = Math.min(imagen.alto - 1, Math.floor(y / escala));
      for (let x = 0; x < ancho; x++) {
        const sx = Math.min(imagen.ancho - 1, Math.floor(x / escala));
        const si = (sy * imagen.ancho + sx) * 4;
        const di = (y * ancho + x) * 4;
        datos[di] = imagen.datos[si] ?? 0;
        datos[di + 1] = imagen.datos[si + 1] ?? 0;
        datos[di + 2] = imagen.datos[si + 2] ?? 0;
        datos[di + 3] = imagen.datos[si + 3] ?? 0;
      }
    }
    return { ancho, alto, datos };
  }

  async codificar(
    imagen: ImagenRGBA,
    formato: 'webp' | 'jpeg',
    calidad: number,
  ): Promise<Uint8Array> {
    if (formato !== 'webp' && formato !== 'jpeg') throw new Error('formato');
    if (calidad <= 0) throw new Error('calidad');
    const encabezado = new Uint8Array(12);
    encabezado.set([0x4f, 0x56, 0x57, 0x50]); // OVWP: contenedor de prueba sin EXIF/XMP/IPTC
    const vista = new DataView(encabezado.buffer);
    vista.setUint32(4, imagen.ancho);
    vista.setUint32(8, imagen.alto);
    const salida = new Uint8Array(12 + imagen.datos.byteLength);
    salida.set(encabezado, 0);
    salida.set(imagen.datos, 12);
    return salida;
  }
}

function dimensionesArchivo(archivo: Uint8Array): { ancho: number; alto: number } {
  const vista = new DataView(archivo.buffer, archivo.byteOffset, archivo.byteLength);
  return { ancho: vista.getUint32(4), alto: vista.getUint32(8) };
}

function pixelesArchivo(archivo: Uint8Array): Uint8Array {
  return archivo.subarray(12);
}

const COLOR_CARA: readonly [number, number, number] = [220, 40, 40];

describe('contrato edge-blur (FR-002, FR-006, FR-007, FR-017)', () => {
  it('FR-007: si detector.detectar lanza, procesarFoto devuelve error y ningún archivo', async () => {
    const detector = new DetectorFalso(COLOR_CARA);
    detector.falla = true;
    const resultado = await procesarFoto(imagenLlena(64, 48, 10, 10, 10), {
      detector,
      lienzo: new LienzoReferencia(),
      parametros: parametrosPorDefecto(),
    });
    expect(resultado.estado).toBe('error');
    if (resultado.estado === 'error') {
      expect(resultado.motivo).toBe('fallo_deteccion');
    }
    expect('archivo' in resultado).toBe(false);
  });

  it('FR-006: el archivo ok no contiene EXIF, XMP ni IPTC', async () => {
    const foto = imagenLlena(80, 60, 30, 40, 50);
    pintarMarcador(foto, 10, 10, 20, COLOR_CARA);
    const resultado = await procesarFoto(foto, {
      detector: new DetectorFalso(COLOR_CARA),
      lienzo: new LienzoReferencia(),
      parametros: parametrosPorDefecto(),
    });
    expect(resultado.estado).toBe('ok');
    if (resultado.estado !== 'ok') return;
    let texto = '';
    for (const byte of resultado.archivo) texto += String.fromCharCode(byte);
    expect(texto).not.toContain('Exif');
    expect(texto).not.toContain('http://ns.adobe.com/xap/');
    expect(texto).not.toContain('Photoshop 3.0');
    expect(texto).not.toContain('XML:com.adobe.xmp');
  });

  it('FR-006: el lado mayor del archivo es parametros.ladoMaxPx o menos', async () => {
    const parametros = parametrosPorDefecto();
    const foto = imagenLlena(parametros.ladoMaxPx + 400, 600, 20, 20, 20);
    const resultado = await procesarFoto(foto, {
      detector: new DetectorFalso(COLOR_CARA),
      lienzo: new LienzoReferencia(),
      parametros,
    });
    expect(resultado.estado).toBe('ok');
    if (resultado.estado !== 'ok') return;
    const { ancho, alto } = dimensionesArchivo(resultado.archivo);
    expect(Math.max(ancho, alto)).toBeLessThanOrEqual(parametros.ladoMaxPx);
  });

  it('FR-002: cada zona difuminada cubre la caja agrandada margenPct por lado, recortada', async () => {
    const parametros = parametrosPorDefecto();
    const foto = imagenLlena(200, 160, 18, 18, 18);
    const x = 40;
    const y = 30;
    const lado = 32;
    pintarMarcador(foto, x, y, lado, COLOR_CARA);
    const original = new Uint8ClampedArray(foto.datos);
    const resultado = await procesarFoto(foto, {
      detector: new DetectorFalso(COLOR_CARA),
      lienzo: new LienzoReferencia(),
      parametros,
    });
    expect(resultado.estado).toBe('ok');
    if (resultado.estado !== 'ok') return;
    const margenX = lado * (parametros.margenPct / 100);
    const margenY = lado * (parametros.margenPct / 100);
    const x0 = Math.max(0, Math.floor(x - margenX));
    const y0 = Math.max(0, Math.floor(y - margenY));
    const x1 = Math.min(200, Math.ceil(x + lado + margenX));
    const y1 = Math.min(160, Math.ceil(y + lado + margenY));
    const pixeles = pixelesArchivo(resultado.archivo);
    const ancho = dimensionesArchivo(resultado.archivo).ancho;
    let cambiados = 0;
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const i = (py * ancho + px) * 4;
        if (
          pixeles[i] !== original[i] ||
          pixeles[i + 1] !== original[i + 1] ||
          pixeles[i + 2] !== original[i + 2]
        ) {
          cambiados++;
        }
      }
    }
    expect(cambiados).toBeGreaterThan((x1 - x0) * (y1 - y0) * 0.5);
    expect(resultado.zonasAuto).toBeGreaterThan(0);
    expect(resultado.versionDetectores).toBe('falso-contrato-1');
  });

  it('FR-017: una cara de 25 px se cubre aunque mida menos de 13 px tras reducir', async () => {
    const parametros = parametrosPorDefecto();
    const ancho = 4000;
    const alto = 200;
    const foto = imagenLlena(ancho, alto, 12, 12, 12);
    const cara = 25;
    const x = 1800;
    const y = 80;
    pintarMarcador(foto, x, y, cara, COLOR_CARA);
    const detector = new DetectorFalso(COLOR_CARA, 20);
    const resultado = await procesarFoto(foto, {
      detector,
      lienzo: new LienzoReferencia(),
      parametros,
    });
    expect(detector.vistos.some((v) => v.ancho === ancho && v.alto === alto)).toBe(true);
    expect(resultado.estado).toBe('ok');
    if (resultado.estado !== 'ok') return;
    const reducido = dimensionesArchivo(resultado.archivo);
    expect(Math.max(reducido.ancho, reducido.alto)).toBeLessThanOrEqual(parametros.ladoMaxPx);
    const escala = reducido.ancho / ancho;
    expect(cara * escala).toBeLessThan(13);
    const pixeles = pixelesArchivo(resultado.archivo);
    const rx = Math.round(x * escala);
    const ry = Math.round(y * escala);
    const i = (ry * reducido.ancho + rx) * 4;
    const distinto =
      pixeles[i] !== COLOR_CARA[0] ||
      pixeles[i + 1] !== COLOR_CARA[1] ||
      pixeles[i + 2] !== COLOR_CARA[2];
    expect(distinto).toBe(true);
    expect(resultado.zonasAuto).toBeGreaterThan(0);
  });

  it('FR-002: el mismo detector y la misma imagen dan las mismas cajas', async () => {
    const foto = imagenLlena(120, 90, 8, 8, 8);
    pintarMarcador(foto, 20, 15, 24, COLOR_CARA);
    const detectorA = new DetectorFalso(COLOR_CARA);
    const detectorB = new DetectorFalso(COLOR_CARA);
    const cajasA = await detectarZonas(foto, detectorA);
    const cajasB = await detectarZonas(foto, detectorB);
    expect(cajasA).toEqual(cajasB);
    expect(cajasA.length).toBeGreaterThan(0);
  });
});

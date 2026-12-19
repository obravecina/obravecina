import sharp from 'sharp';
import type { ReductorImagenes } from '@obravecina/ports';

/**
 * Reducción de las fotos aprobadas para la página pública (007; D-96, FR-018). `sharp` solo vive
 * en el servidor (principio VI). La salida es WebP sin ningún metadato (sin EXIF ni ubicación,
 * principio I): sharp no copia los metadatos de la entrada salvo que se le pida `withMetadata`.
 */
export class ReductorImagenesSharp implements ReductorImagenes {
  async reducir(bytes: Uint8Array, anchoPx: number, calidad: number): Promise<Uint8Array> {
    const salida = await sharp(Buffer.from(bytes))
      // Aplica la orientación del EXIF a los píxeles y después ya no se conserva el EXIF.
      .rotate()
      .resize({ width: anchoPx, withoutEnlargement: true })
      .webp({ quality: calidad })
      .toBuffer();
    return new Uint8Array(salida);
  }
}

/**
 * Reductor falso para las pruebas: no decodifica nada. Devuelve bytes que dicen el ancho y la
 * calidad pedidos, y puede fallar a pedido para probar «la aprobación igual queda hecha».
 */
export class ReductorImagenesFalso implements ReductorImagenes {
  readonly llamadas: { anchoPx: number; calidad: number; bytes: number }[] = [];
  /** Si es verdadero, `reducir` lanza. */
  falla = false;

  async reducir(bytes: Uint8Array, anchoPx: number, calidad: number): Promise<Uint8Array> {
    this.llamadas.push({ anchoPx, calidad, bytes: bytes.length });
    if (this.falla) throw new Error('El reductor falso falló');
    return new TextEncoder().encode(`webp:${anchoPx}:${calidad}`);
  }
}

/**
 * Puertos de ObraVecina (principio VI). El núcleo solo conoce estas interfaces;
 * cada nube las implementa en su paquete packages/adapters-*.
 */

export interface FotoParaGuardar {
  /** Bytes de la imagen ya difuminada y sin metadatos EXIF. */
  readonly contenido: Uint8Array;
  readonly tipoMime: 'image/jpeg' | 'image/webp';
  readonly puntoId: string;
}

export interface AlmacenFotos {
  guardarPendiente(foto: FotoParaGuardar): Promise<{ id: string }>;
  obtener(id: string): Promise<Uint8Array | undefined>;
}

/** Principio IV: la IA resume y propone; nunca publica. Los comentarios son datos. */
export interface ProveedorIA {
  resumirComentarios(comentarios: readonly string[]): Promise<{ borrador: string }>;
}

export interface Opinion {
  readonly puntoId: string;
  readonly claveSemanal: string;
  readonly valor: 1 | 2 | 3 | 4 | 5;
  readonly comentario?: string;
}

export interface RepositorioOpiniones {
  /** Devuelve false si ya existe una opinión con la misma clave semanal. */
  registrar(opinion: Opinion): Promise<boolean>;
  contarPorPunto(puntoId: string): Promise<number>;
}

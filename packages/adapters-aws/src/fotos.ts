import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  esObjetoFotoValido,
  type AlmacenFotos,
  type PedidoSubida,
  type SubidaFirmada,
  type TipoFoto,
} from '@obravecina/ports';

/**
 * `AlmacenFotos` sobre el bucket privado de la integración `s3` (001/research.md D-08; T028). El
 * teléfono sube directo al bucket con un POST firmado, que limita el tamaño y el tipo (un PUT
 * firmado no puede limitar el tamaño). El servidor lee con su rol; el bucket nunca es público.
 */

export interface OpcionesFotosS3 {
  /** `BUCKET_NAME` de la integración. */
  readonly bucket: string;
  /** `BUCKET_REGION` de la integración. */
  readonly region: string;
  /** Para las pruebas: un cliente con credenciales o transporte propios. */
  readonly cliente?: S3Client;
}

/** Lee las opciones del entorno. Si falta una variable, el error la nombra sin mostrar valores. */
export function opcionesFotosDesdeEntorno(
  entorno: Readonly<Record<string, string | undefined>> = process.env,
): OpcionesFotosS3 {
  const bucket = entorno['BUCKET_NAME'];
  const region = entorno['BUCKET_REGION'];
  if (!bucket) throw new Error('Falta la variable BUCKET_NAME');
  if (!region) throw new Error('Falta la variable BUCKET_REGION');
  return { bucket, region };
}

function esNoEncontrado(e: unknown): boolean {
  const error = e as { name?: string; $metadata?: { httpStatusCode?: number } };
  return (
    error?.name === 'NotFound' ||
    error?.name === 'NoSuchKey' ||
    error?.$metadata?.httpStatusCode === 404
  );
}

export class AlmacenFotosS3 implements AlmacenFotos {
  readonly #bucket: string;
  readonly #s3: S3Client;

  constructor(opciones: OpcionesFotosS3) {
    this.#bucket = opciones.bucket;
    this.#s3 =
      opciones.cliente ??
      new S3Client({ region: opciones.region, credentials: fromNodeProviderChain() });
  }

  async prepararSubida(pedido: PedidoSubida): Promise<SubidaFirmada> {
    if (!esObjetoFotoValido(pedido.objeto)) throw new Error('Clave de foto no válida (D-08)');
    if (!Number.isInteger(pedido.maxBytes) || pedido.maxBytes < 1) {
      throw new Error('maxBytes debe ser un entero positivo');
    }
    if (!Number.isInteger(pedido.vigenciaS) || pedido.vigenciaS < 1) {
      throw new Error('vigenciaS debe ser un entero positivo');
    }
    const expiraEn = new Date(Date.now() + pedido.vigenciaS * 1000);
    const { url, fields } = await createPresignedPost(this.#s3, {
      Bucket: this.#bucket,
      Key: pedido.objeto,
      Conditions: [
        ['content-length-range', 1, pedido.maxBytes],
        ['eq', '$Content-Type', pedido.tipo],
      ],
      Fields: { 'Content-Type': pedido.tipo },
      Expires: pedido.vigenciaS,
    });
    return { url, campos: fields, expiraEn };
  }

  async existe(objeto: string): Promise<boolean> {
    if (!esObjetoFotoValido(objeto)) return false;
    try {
      await this.#s3.send(new HeadObjectCommand({ Bucket: this.#bucket, Key: objeto }));
      return true;
    } catch (e) {
      if (esNoEncontrado(e)) return false;
      throw e;
    }
  }

  async leer(objeto: string): Promise<Uint8Array | undefined> {
    if (!esObjetoFotoValido(objeto)) return undefined;
    try {
      const r = await this.#s3.send(new GetObjectCommand({ Bucket: this.#bucket, Key: objeto }));
      return r.Body ? await r.Body.transformToByteArray() : undefined;
    } catch (e) {
      if (esNoEncontrado(e)) return undefined;
      throw e;
    }
  }

  async guardar(objeto: string, contenido: Uint8Array, tipo: TipoFoto): Promise<void> {
    if (!esObjetoFotoValido(objeto)) throw new Error('Clave de foto no válida (D-08)');
    if (contenido.byteLength === 0) throw new Error('archivo vacío');
    await this.#s3.send(
      new PutObjectCommand({
        Bucket: this.#bucket,
        Key: objeto,
        Body: contenido,
        ContentType: tipo,
      }),
    );
  }

  async borrar(objeto: string): Promise<void> {
    if (!esObjetoFotoValido(objeto)) throw new Error('Clave de foto no válida (D-08)');
    await this.#s3.send(new DeleteObjectCommand({ Bucket: this.#bucket, Key: objeto }));
  }

  async urlLectura(objeto: string, vigenciaS: number): Promise<string> {
    if (!esObjetoFotoValido(objeto)) throw new Error('Clave de foto no válida (D-08)');
    if (!Number.isInteger(vigenciaS) || vigenciaS < 1) {
      throw new Error('vigenciaS debe ser un entero positivo');
    }
    return getSignedUrl(this.#s3, new GetObjectCommand({ Bucket: this.#bucket, Key: objeto }), {
      expiresIn: vigenciaS,
    });
  }
}

/** Lo que hace el teléfono con la subida firmada: un POST multipart con el archivo al final. */
export async function subirConPostFirmado(
  subida: SubidaFirmada,
  contenido: Uint8Array,
  tipo: string,
  transporte: typeof fetch = fetch,
): Promise<boolean> {
  const formulario = new FormData();
  for (const [campo, valor] of Object.entries(subida.campos)) {
    formulario.append(campo, campo === 'Content-Type' ? tipo : valor);
  }
  formulario.append('file', new Blob([new Uint8Array(contenido)], { type: tipo }));
  const respuesta = await transporte(subida.url, { method: 'POST', body: formulario });
  await respuesta.arrayBuffer();
  return respuesta.ok;
}

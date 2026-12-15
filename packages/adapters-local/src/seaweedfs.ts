import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { AlmacenFotosS3 } from '@obravecina/adapters-aws';
import type { AlmacenFotos } from '@obravecina/ports';

/**
 * `AlmacenFotos` sobre SeaweedFS en Docker (001/research.md D-05; T029). SeaweedFS habla la API
 * de S3 y aplica la política del POST firmado (tamaño, tipo, vencimiento y firma), así que se usa
 * el mismo adaptador que en AWS, con otro endpoint. Reemplaza a MinIO.
 */

/** Región fija: SeaweedFS no tiene regiones, y la firma solo necesita que coincida. */
export const REGION_SEAWEEDFS = 'us-east-1';

export interface OpcionesSeaweedFs {
  /** URL de la API de S3, por ejemplo `http://127.0.0.1:8333`. */
  readonly endpoint: string;
  readonly bucket: string;
  readonly claveAcceso: string;
  readonly claveSecreta: string;
}

/** Lee las opciones del entorno. Si falta una variable, el error la nombra sin mostrar valores. */
export function opcionesSeaweedFsDesdeEntorno(
  entorno: Readonly<Record<string, string | undefined>> = process.env,
): OpcionesSeaweedFs {
  const leer = (nombre: string): string => {
    const valor = entorno[nombre];
    if (!valor) throw new Error(`Falta la variable ${nombre}`);
    return valor;
  };
  return {
    endpoint: leer('OBRAVECINA_S3_ENDPOINT'),
    bucket: leer('OBRAVECINA_S3_BUCKET'),
    claveAcceso: leer('OBRAVECINA_S3_ACCESS_KEY'),
    claveSecreta: leer('OBRAVECINA_S3_SECRET_KEY'),
  };
}

function clienteS3(opciones: OpcionesSeaweedFs): S3Client {
  return new S3Client({
    region: REGION_SEAWEEDFS,
    endpoint: opciones.endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: opciones.claveAcceso,
      secretAccessKey: opciones.claveSecreta,
    },
  });
}

export function crearAlmacenFotosSeaweedFs(opciones: OpcionesSeaweedFs): AlmacenFotos {
  return new AlmacenFotosS3({
    bucket: opciones.bucket,
    region: REGION_SEAWEEDFS,
    cliente: clienteS3(opciones),
  });
}

/**
 * Crea el bucket si no existe. Solo para el stack de Docker: en AWS el bucket lo crea Marco con
 * `platform/aws/crear-bucket.sh`.
 */
export async function asegurarBucketSeaweedFs(opciones: OpcionesSeaweedFs): Promise<void> {
  try {
    await clienteS3(opciones).send(new CreateBucketCommand({ Bucket: opciones.bucket }));
  } catch (e) {
    const nombre = (e as { name?: string }).name ?? '';
    if (nombre !== 'BucketAlreadyOwnedByYou' && nombre !== 'BucketAlreadyExists') throw e;
  }
}

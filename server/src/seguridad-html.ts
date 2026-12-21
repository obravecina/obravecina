import { validarOrigen } from '@obravecina/domain';

type Entorno = Readonly<Record<string, string | undefined>>;

/**
 * Orígenes del bucket de fotos para la CSP del HTML (014 D-194): las siluetas son URL firmadas y
 * la subida es un POST firmado al bucket. En Amplify, el estilo de host virtual que usa el SDK
 * (`https://{bucket}.s3.{región}.amazonaws.com`); en Docker, el origen de `OBRAVECINA_S3_ENDPOINT`.
 * Un valor inválido no tumba el servidor: se omite y se avisa sin repetir el valor.
 */
export function origenesFotosDelEntorno(entorno: Entorno): {
  readonly origenes: readonly string[];
  readonly avisos: readonly string[];
} {
  const origenes: string[] = [];
  const avisos: string[] = [];
  const agregar = (variable: string, origen: () => string) => {
    try {
      origenes.push(validarOrigen(origen()));
    } catch {
      avisos.push(
        `${variable} no da un origen válido para la CSP: se omite de img-src y connect-src.`,
      );
    }
  };

  const bucket = entorno['BUCKET_NAME'];
  const region = entorno['BUCKET_REGION'];
  if (bucket && region) {
    agregar('BUCKET_NAME/BUCKET_REGION', () => `https://${bucket}.s3.${region}.amazonaws.com`);
  }
  const endpoint = entorno['OBRAVECINA_S3_ENDPOINT'];
  if (endpoint) agregar('OBRAVECINA_S3_ENDPOINT', () => new URL(endpoint).origin);

  return { origenes, avisos };
}

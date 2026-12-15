import { S3Client } from '@aws-sdk/client-s3';
import { describe, expect, it, vi } from 'vitest';
import { AlmacenFotosS3, opcionesFotosDesdeEntorno, subirConPostFirmado } from './fotos.js';

/**
 * Pruebas sin red. El POST firmado se calcula en la máquina, así que basta un cliente con
 * credenciales inventadas; nada llega a AWS.
 */
const clienteDePrueba = () =>
  new S3Client({
    region: 'us-east-2',
    credentials: { accessKeyId: 'AKIAPRUEBAPRUEBA0000', secretAccessKey: 'clave-de-prueba' },
  });

const bucket = 'obravecina-fotos-prueba';
const pedido = {
  objeto: 'cuarentena/prueba.webp',
  tipo: 'image/webp' as const,
  maxBytes: 1024,
  vigenciaS: 300,
};

describe('AlmacenFotosS3.prepararSubida', () => {
  it('firma un POST que limita tamaño, tipo y plazo, solo para esa clave', async () => {
    const almacen = new AlmacenFotosS3({ bucket, region: 'us-east-2', cliente: clienteDePrueba() });
    const antes = Date.now();
    const subida = await almacen.prepararSubida(pedido);

    expect(subida.url).toContain(bucket);
    expect(subida.campos['key']).toBe(pedido.objeto);
    expect(subida.campos['Content-Type']).toBe(pedido.tipo);

    const politica = JSON.parse(
      Buffer.from(subida.campos['Policy'] ?? '', 'base64').toString('utf8'),
    ) as { expiration: string; conditions: unknown[] };
    expect(politica.conditions).toContainEqual(['content-length-range', 1, pedido.maxBytes]);
    expect(politica.conditions).toContainEqual(['eq', '$Content-Type', pedido.tipo]);
    expect(politica.conditions).toContainEqual({ key: pedido.objeto });
    expect(politica.conditions).toContainEqual({ bucket });

    const vence = new Date(politica.expiration).getTime();
    expect(vence).toBeGreaterThanOrEqual(antes + pedido.vigenciaS * 1000 - 1000);
    expect(vence).toBeLessThanOrEqual(Date.now() + pedido.vigenciaS * 1000 + 1000);
    expect(Math.abs(subida.expiraEn.getTime() - vence)).toBeLessThan(2000);
  });

  it('rechaza claves fuera de D-08 y límites que no son enteros positivos', async () => {
    const almacen = new AlmacenFotosS3({ bucket, region: 'us-east-2', cliente: clienteDePrueba() });
    for (const objeto of ['otro/x.webp', 'cuarentena/../aprobadas/x', 'x.webp']) {
      await expect(almacen.prepararSubida({ ...pedido, objeto })).rejects.toThrow('D-08');
    }
    await expect(almacen.prepararSubida({ ...pedido, maxBytes: 0 })).rejects.toThrow();
    await expect(almacen.prepararSubida({ ...pedido, vigenciaS: 1.5 })).rejects.toThrow();
  });
});

describe('AlmacenFotosS3.existe y leer', () => {
  it('una clave fuera de D-08 no llega a S3', async () => {
    const send = vi.fn();
    const almacen = new AlmacenFotosS3({
      bucket,
      region: 'us-east-2',
      cliente: { send } as unknown as S3Client,
    });
    expect(await almacen.existe('../secreto')).toBe(false);
    expect(await almacen.leer('otro/x')).toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });

  it('un 404 de S3 da false y undefined; otra falla se propaga', async () => {
    const noEncontrado = Object.assign(new Error('no'), {
      name: 'NotFound',
      $metadata: { httpStatusCode: 404 },
    });
    const send = vi.fn().mockRejectedValue(noEncontrado);
    const almacen = new AlmacenFotosS3({
      bucket,
      region: 'us-east-2',
      cliente: { send } as unknown as S3Client,
    });
    expect(await almacen.existe(pedido.objeto)).toBe(false);
    expect(await almacen.leer(pedido.objeto)).toBeUndefined();

    send.mockRejectedValue(Object.assign(new Error('AccessDenied'), { name: 'AccessDenied' }));
    await expect(almacen.existe(pedido.objeto)).rejects.toThrow('AccessDenied');
  });
});

describe('subirConPostFirmado', () => {
  it('manda los campos firmados y el archivo al final, con su tipo', async () => {
    let formulario: FormData | undefined;
    const transporte = vi.fn(async (_url: unknown, init?: RequestInit) => {
      formulario = init?.body as FormData;
      return new Response(null, { status: 204 });
    });
    const subida = {
      url: 'https://ejemplo.invalid/',
      campos: { key: pedido.objeto, 'Content-Type': 'image/webp', Policy: 'p' },
      expiraEn: new Date(),
    };
    const ok = await subirConPostFirmado(
      subida,
      new Uint8Array([1, 2, 3]),
      'image/webp',
      transporte as unknown as typeof fetch,
    );

    expect(ok).toBe(true);
    const claves = [...(formulario?.keys() ?? [])];
    expect(claves.at(-1)).toBe('file');
    expect(formulario?.get('key')).toBe(pedido.objeto);
    expect((formulario?.get('file') as Blob).size).toBe(3);
  });
});

describe('opcionesFotosDesdeEntorno', () => {
  it('sin las variables de la integración, el error las nombra', () => {
    expect(() => opcionesFotosDesdeEntorno({})).toThrow('BUCKET_NAME');
    expect(() => opcionesFotosDesdeEntorno({ BUCKET_NAME: 'b' })).toThrow('BUCKET_REGION');
  });
});

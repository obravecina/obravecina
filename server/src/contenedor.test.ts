import { describe, expect, it } from 'vitest';
import {
  crearContenedor,
  elegirAdaptadores,
  ErrorConfiguracion,
  validarEntorno,
} from './contenedor.js';

// Contenedor de adaptadores por puerto (001/research.md D-05; T070). Los valores son de prueba.

const VARIABLES_AWS = {
  AMPLIFY_BACKEND_URL: 'http://localhost:3001',
  AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'clave-publica-de-prueba',
  BUCKET_NAME: 'bucket-de-prueba',
  BUCKET_REGION: 'us-east-2',
  BEDROCK_REGION: 'us-east-2',
  BEDROCK_MODEL_ID: 'us.amazon.nova-2-lite-v1:0',
};

describe('elegirAdaptadores (D-05)', () => {
  it('sin variables usa local en todos los puertos', () => {
    expect(elegirAdaptadores({})).toEqual({
      nube: 'local',
      datos: 'postgrest',
      archivos: 'seaweedfs',
      ia: 'fija',
      identidad: 'better-auth',
      correo: 'consola',
    });
  });

  it('OBRAVECINA_NUBE=aws con OBRAVECINA_IA=vertex deja datos, fotos e identidad en AWS y la IA en Vertex', () => {
    expect(elegirAdaptadores({ OBRAVECINA_NUBE: 'aws', OBRAVECINA_IA: 'vertex' })).toEqual({
      nube: 'aws',
      datos: 'amplify',
      archivos: 's3',
      ia: 'vertex',
      identidad: 'amplify',
      correo: 'nulo',
    });
  });

  it('cada puerto puede elegir su adaptador', () => {
    const eleccion = elegirAdaptadores({
      OBRAVECINA_NUBE: 'gcp',
      OBRAVECINA_ARCHIVOS: 'seaweedfs',
      OBRAVECINA_CORREO: 'consola',
    });
    expect(eleccion).toMatchObject({
      nube: 'gcp',
      datos: 'postgrest',
      archivos: 'seaweedfs',
      ia: 'vertex',
      correo: 'consola',
    });
  });

  it('un valor desconocido no arranca, y el error nombra la variable', () => {
    expect(() => elegirAdaptadores({ OBRAVECINA_NUBE: 'azure' })).toThrow(ErrorConfiguracion);
    expect(() => elegirAdaptadores({ OBRAVECINA_NUBE: 'azure' })).toThrow(/OBRAVECINA_NUBE/);
    expect(() => elegirAdaptadores({ OBRAVECINA_ARCHIVOS: 'minio' })).toThrow(
      /OBRAVECINA_ARCHIVOS/,
    );
    expect(() => elegirAdaptadores({ OBRAVECINA_IA: 'otra' })).toThrow(/OBRAVECINA_IA/);
  });

  it('la identidad y los datos deben compartir auth.uid(): better-auth con amplify no arranca', () => {
    expect(() =>
      elegirAdaptadores({ OBRAVECINA_IDENTIDAD: 'better-auth', OBRAVECINA_DATOS: 'amplify' }),
    ).toThrow(ErrorConfiguracion);
    expect(() =>
      elegirAdaptadores({ OBRAVECINA_NUBE: 'aws', OBRAVECINA_IDENTIDAD: 'better-auth' }),
    ).toThrow(/OBRAVECINA_IDENTIDAD/);
    expect(() =>
      elegirAdaptadores({ OBRAVECINA_IDENTIDAD: 'amplify', OBRAVECINA_DATOS: 'postgrest' }),
    ).toThrow(ErrorConfiguracion);
  });
});

describe('validarEntorno (D-05)', () => {
  it('con aws y todas sus variables, arranca', () => {
    expect(validarEntorno({ OBRAVECINA_NUBE: 'aws', ...VARIABLES_AWS }).datos).toBe('amplify');
  });

  it('si falta una variable que el adaptador exige, el error la nombra sin mostrar ningún valor', () => {
    const sinBucket: Record<string, string> = { ...VARIABLES_AWS };
    delete sinBucket['BUCKET_NAME'];
    let error: unknown;
    try {
      validarEntorno({ OBRAVECINA_NUBE: 'aws', ...sinBucket });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ErrorConfiguracion);
    const mensaje = (error as Error).message;
    expect(mensaje).toContain('BUCKET_NAME');
    for (const valor of Object.values(sinBucket)) expect(mensaje).not.toContain(valor);
  });

  it('nombra todas las variables que faltan a la vez', () => {
    expect(() => validarEntorno({ OBRAVECINA_NUBE: 'aws' })).toThrow(
      /AMPLIFY_BACKEND_URL.*BUCKET_NAME.*BUCKET_REGION.*BEDROCK_REGION.*BEDROCK_MODEL_ID/s,
    );
  });

  it('una variable vacía cuenta como faltante', () => {
    expect(() =>
      validarEntorno({ OBRAVECINA_NUBE: 'aws', ...VARIABLES_AWS, BUCKET_REGION: '' }),
    ).toThrow(/BUCKET_REGION/);
  });

  it('OBRAVECINA_IA=vertex sin GOOGLE_VERTEX_PROJECT no arranca, y el error no muestra valores', () => {
    const entorno = {
      OBRAVECINA_NUBE: 'aws',
      ...VARIABLES_AWS,
      OBRAVECINA_IA: 'vertex',
      GOOGLE_VERTEX_LOCATION: 'us-central1',
    };
    let error: unknown;
    try {
      validarEntorno(entorno);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ErrorConfiguracion);
    const mensaje = (error as Error).message;
    expect(mensaje).toContain('GOOGLE_VERTEX_PROJECT');
    for (const valor of Object.values(entorno)) {
      if (valor) expect(mensaje).not.toContain(valor);
    }
  });
});

describe('crearContenedor (D-05)', () => {
  it('crea los adaptadores de AWS sin conectarse a nada', () => {
    const contenedor = crearContenedor({ OBRAVECINA_NUBE: 'aws', ...VARIABLES_AWS });
    expect(contenedor.eleccion.archivos).toBe('s3');
    expect(contenedor.almacenFotos()).toBeDefined();
    expect(contenedor.llm()).toBeDefined();
    expect(contenedor.repositorioPuntos()).toBeDefined();
    expect(contenedor.registroCron()).toBeDefined();
    expect(contenedor.notificador()).toBeDefined();
  });

  it('006 T036: crea los repositorios de casos y preguntas frecuentes, en AWS y en local', () => {
    const aws = crearContenedor({ OBRAVECINA_NUBE: 'aws', ...VARIABLES_AWS });
    expect(aws.repositorioCasos?.()).toBeDefined();
    expect(aws.repositorioCasosPanel?.()).toBeDefined();
    expect(aws.repositorioPreguntasFrecuentes?.()).toBeDefined();
    const local = crearContenedor({
      OBRAVECINA_NUBE: 'local',
      OBRAVECINA_POSTGREST_URL: 'http://localhost:3009',
      PGRST_JWT_SECRET: 'secreto-de-prueba-solo-local-0123456789',
      OBRAVECINA_S3_ENDPOINT: 'http://localhost:8333',
      OBRAVECINA_S3_BUCKET: 'fotos-de-prueba',
      OBRAVECINA_S3_ACCESS_KEY: 'clave-de-prueba',
      OBRAVECINA_S3_SECRET_KEY: 'secreto-de-prueba',
    });
    expect(local.repositorioCasos?.()).toBeDefined();
    expect(local.repositorioCasosPanel?.()).toBeDefined();
    expect(local.repositorioPreguntasFrecuentes?.()).toBeDefined();
  });

  it('007 T020: crea la instantánea pública, las versiones livianas y el reductor, en AWS y en local', () => {
    const aws = crearContenedor({ OBRAVECINA_NUBE: 'aws', ...VARIABLES_AWS });
    expect(aws.repositorioPaginaPublica?.()).toBeDefined();
    expect(aws.repositorioReducidas?.()).toBeDefined();
    expect(aws.reductorImagenes?.()).toBeDefined();
    const local = crearContenedor({
      OBRAVECINA_NUBE: 'local',
      OBRAVECINA_POSTGREST_URL: 'http://localhost:3009',
      PGRST_JWT_SECRET: 'secreto-de-prueba-solo-local-0123456789',
      OBRAVECINA_S3_ENDPOINT: 'http://localhost:8333',
      OBRAVECINA_S3_BUCKET: 'fotos-de-prueba',
      OBRAVECINA_S3_ACCESS_KEY: 'clave-de-prueba',
      OBRAVECINA_S3_SECRET_KEY: 'secreto-de-prueba',
    });
    expect(local.repositorioPaginaPublica?.()).toBeDefined();
    expect(local.repositorioReducidas?.()).toBeDefined();
    expect(local.reductorImagenes?.()).toBeDefined();
    expect(local.repositorioPaginaPublica?.()).toBe(local.repositorioPaginaPublica?.());
  });

  it('con OBRAVECINA_IA=vertex y sus variables, crea el proveedor de Vertex', () => {
    const contenedor = crearContenedor({
      OBRAVECINA_NUBE: 'aws',
      ...VARIABLES_AWS,
      OBRAVECINA_IA: 'vertex',
      GOOGLE_VERTEX_PROJECT: 'proyecto-de-prueba',
      GOOGLE_VERTEX_LOCATION: 'us-central1',
    });
    expect(contenedor.eleccion.ia).toBe('vertex');
    expect(contenedor.llm()).toBeDefined();
  });

  it('la IA fija se crea sin variables de nube', () => {
    const contenedor = crearContenedor({
      OBRAVECINA_NUBE: 'local',
      OBRAVECINA_POSTGREST_URL: 'http://localhost:3009',
      PGRST_JWT_SECRET: 'secreto-de-prueba',
      OBRAVECINA_S3_ENDPOINT: 'http://localhost:8333',
      OBRAVECINA_S3_BUCKET: 'fotos-de-prueba',
      OBRAVECINA_S3_ACCESS_KEY: 'clave-de-prueba',
      OBRAVECINA_S3_SECRET_KEY: 'secreto-de-prueba',
    });
    expect(contenedor.eleccion.ia).toBe('fija');
    expect(contenedor.llm()).toBeDefined();
    expect(contenedor.repositorioPuntos()).toBeDefined();
    expect(contenedor.proveedorClaves()).toBeDefined();
  });

  it('OBRAVECINA_DATOS=postgrest sin PGRST_JWT_SECRET no arranca, y el error no muestra valores', () => {
    const entorno = {
      OBRAVECINA_NUBE: 'local',
      OBRAVECINA_POSTGREST_URL: 'http://postgrest-secreto.example',
      OBRAVECINA_S3_ENDPOINT: 'http://localhost:8333',
      OBRAVECINA_S3_BUCKET: 'fotos-de-prueba',
      OBRAVECINA_S3_ACCESS_KEY: 'clave-de-prueba',
      OBRAVECINA_S3_SECRET_KEY: 'secreto-de-prueba',
    };
    let error: unknown;
    try {
      validarEntorno(entorno);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ErrorConfiguracion);
    const mensaje = (error as Error).message;
    expect(mensaje).toContain('PGRST_JWT_SECRET');
    for (const valor of Object.values(entorno)) expect(mensaje).not.toContain(valor);
  });

  it('un adaptador que todavía no existe falla al pedirlo, con un mensaje claro', () => {
    const contenedor = crearContenedor({
      OBRAVECINA_NUBE: 'aws',
      ...VARIABLES_AWS,
      OBRAVECINA_IA: 'xai',
      XAI_API_KEY: 'clave-de-prueba',
    });
    expect(() => contenedor.llm()).toThrow(/xai/);
  });
});

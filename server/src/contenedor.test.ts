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

  it('un adaptador que todavía no existe falla al pedirlo, con un mensaje claro', () => {
    const contenedor = crearContenedor({
      OBRAVECINA_NUBE: 'aws',
      ...VARIABLES_AWS,
      OBRAVECINA_IA: 'vertex',
      GOOGLE_VERTEX_PROJECT: 'proyecto-de-prueba',
      GOOGLE_VERTEX_LOCATION: 'us-east5',
    });
    expect(() => contenedor.llm()).toThrow(/vertex/);
  });
});

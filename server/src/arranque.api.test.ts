import { describe, expect, it } from 'vitest';
import {
  ColaDeEnviosMemoria,
  crearMemoriaWebhooks,
  ProveedorClavesEnMemoria,
  RelojFijo,
  RepositorioCapturasEnMemoria,
  RepositorioDetectoresEnMemoria,
  RepositorioGruposEnMemoria,
  RepositorioHuellasEnMemoria,
  RepositorioOpinionesEnMemoria,
  RepositorioPuntosEnMemoria,
  RepositorioResultadosEnMemoria,
  RepositorioTemasEnMemoria,
  AlmacenFotosEnMemoria,
  RegistroCronEnMemoria,
  crearOrigenPedidoLocal,
} from '@obravecina/adapters-local';
import { opcionesDeArranque } from './arranque.js';
import { crearContenedor, type Contenedor } from './contenedor.js';

/**
 * 008 T064: el arranque monta la API y los webhooks solo con lo que el contenedor ofrece. Sin
 * `OBRAVECINA_CIFRADO_WEBHOOKS` no se montan las suscripciones y hay aviso (nombra la variable).
 */

const AHORA = new Date('2026-12-19T15:00:00Z');
const CRON = 'secreto-de-prueba-no-real-0123456789abcdef';
const CIFRADO = Buffer.alloc(32, 5).toString('base64');

const LOCAL = {
  OBRAVECINA_NUBE: 'local',
  CRON_SECRET: CRON,
  OBRAVECINA_POSTGREST_URL: 'http://127.0.0.1:1',
  PGRST_JWT_SECRET: 'secreto-de-prueba-secreto-de-prueba',
  OBRAVECINA_S3_ENDPOINT: 'http://localhost:8333',
  OBRAVECINA_S3_BUCKET: 'fotos-de-prueba',
  OBRAVECINA_S3_ACCESS_KEY: 'clave-de-prueba',
  OBRAVECINA_S3_SECRET_KEY: 'secreto-de-prueba',
};

function falso(extra: Partial<Contenedor>): Contenedor {
  const reloj = new RelojFijo(AHORA);
  const base = {
    eleccion: { nube: 'local', datos: 'postgrest', ia: 'fija' },
    identidad: () => undefined,
    repositorioPuntos: () => new RepositorioPuntosEnMemoria(),
    repositorioCapturas: () => new RepositorioCapturasEnMemoria(),
    repositorioDetectores: () => new RepositorioDetectoresEnMemoria(),
    repositorioTemas: () => new RepositorioTemasEnMemoria(),
    repositorioOpiniones: () => new RepositorioOpinionesEnMemoria(),
    repositorioResultados: () =>
      new RepositorioResultadosEnMemoria(new RepositorioOpinionesEnMemoria(), [], [], reloj),
    repositorioHuellas: () => new RepositorioHuellasEnMemoria(),
    repositorioGrupos: () => new RepositorioGruposEnMemoria(),
    origenPedido: () => crearOrigenPedidoLocal(),
    proveedorClaves: () => new ProveedorClavesEnMemoria(),
    registroCron: () => new RegistroCronEnMemoria(),
    almacenFotos: () => new AlmacenFotosEnMemoria(),
    llm: () => {
      throw new Error('sin IA en esta prueba');
    },
    reloj: () => reloj,
  };
  return { ...base, ...extra } as unknown as Contenedor;
}

describe('T064 arranque con la API y los webhooks', () => {
  it('sin OBRAVECINA_CIFRADO_WEBHOOKS no se montan las suscripciones y hay aviso', () => {
    const { opciones, avisos } = opcionesDeArranque(LOCAL);
    expect(opciones.v1?.webhooks).toBeUndefined();
    expect(opciones.v1?.claveCifradoWebhooks).toBeUndefined();
    expect(opciones.v1?.colaDeEnvios).toBeUndefined();
    // Lo demás de la API sí: las claves, las obras y los límites no dependen del cifrado.
    expect(opciones.v1?.clavesApi).toBeDefined();
    expect(opciones.v1?.obrasApi).toBeDefined();
    expect(opciones.v1?.contadorLimites).toBeDefined();
    const aviso = avisos.find((a) => a.includes('OBRAVECINA_CIFRADO_WEBHOOKS'));
    expect(aviso).toBeDefined();
  });

  it('con una clave inválida tampoco, y el aviso no muestra el valor', () => {
    const mala = Buffer.alloc(12, 3).toString('base64');
    const { opciones, avisos } = opcionesDeArranque({
      ...LOCAL,
      OBRAVECINA_CIFRADO_WEBHOOKS: mala,
    });
    expect(opciones.v1?.webhooks).toBeUndefined();
    expect(avisos.join('\n')).toContain('OBRAVECINA_CIFRADO_WEBHOOKS');
    expect(avisos.join('\n')).not.toContain(mala);
  });

  it('con el contenedor completo, v1 recibe las piezas y la cola y la clave van juntas', () => {
    const m = crearMemoriaWebhooks({ reloj: new RelojFijo(AHORA) });
    const cola = new ColaDeEnviosMemoria(async () => 0, { presupuestoMs: 1000 });
    const clave = new Uint8Array(32).fill(5);
    const { opciones, avisos } = opcionesDeArranque(
      { OBRAVECINA_NUBE: 'local', CRON_SECRET: CRON },
      () =>
        falso({
          repositorioClavesApi: () => m.claves,
          repositorioObrasApi: () => m.obras,
          contadorLimites: () => m.contadores,
          repositorioCargasCsv: () => m.cargas,
          repositorioEventosHechos: () => m.hechos,
          repositorioWebhooks: () => m.webhooks,
          claveCifradoWebhooks: () => clave,
          colaDeEnvios: () => cola,
        }),
    );
    expect(avisos.filter((a) => !a.includes('BETTER_AUTH_SECRET'))).toEqual([]);
    expect(opciones.v1).toMatchObject({
      clavesApi: m.claves,
      obrasApi: m.obras,
      contadorLimites: m.contadores,
      cargasCsv: m.cargas,
      eventosHechos: m.hechos,
      webhooks: m.webhooks,
      claveCifradoWebhooks: clave,
      colaDeEnvios: cola,
    });
  });

  it('las suscripciones van completas o no van: sin la cola no se monta ninguna pieza', () => {
    const m = crearMemoriaWebhooks({ reloj: new RelojFijo(AHORA) });
    const { opciones } = opcionesDeArranque({ OBRAVECINA_NUBE: 'local', CRON_SECRET: CRON }, () =>
      falso({
        repositorioWebhooks: () => m.webhooks,
        claveCifradoWebhooks: () => new Uint8Array(32),
      }),
    );
    expect(opciones.v1?.webhooks).toBeUndefined();
    expect(opciones.v1?.claveCifradoWebhooks).toBeUndefined();
  });

  it('un contenedor sin ninguna pieza de la 008 sigue arrancando como antes', () => {
    const { opciones, avisos } = opcionesDeArranque(
      { OBRAVECINA_NUBE: 'local', CRON_SECRET: CRON },
      () => falso({}),
    );
    expect(opciones.v1?.clavesApi).toBeUndefined();
    expect(opciones.v1?.webhooks).toBeUndefined();
    expect(opciones.cron).toBeDefined();
    expect(avisos.filter((a) => !a.includes('BETTER_AUTH_SECRET'))).toEqual([]);
  });

  it('si una pieza no se puede crear, se avisa con el mensaje y el servidor sigue', () => {
    const { opciones, avisos } = opcionesDeArranque(
      { OBRAVECINA_NUBE: 'local', CRON_SECRET: CRON },
      () =>
        falso({
          repositorioObrasApi: () => {
            throw new Error('Falta la variable AMPLIFY_BACKEND_PUBLISHABLE_KEY');
          },
        }),
    );
    expect(opciones.v1?.obrasApi).toBeUndefined();
    expect(opciones.v1?.puntos).toBeDefined();
    expect(avisos.join('\n')).toContain('AMPLIFY_BACKEND_PUBLISHABLE_KEY');
  });

  it('con la clave válida y el contenedor real de AWS monta las suscripciones sin avisos de cifrado', () => {
    const c = crearContenedor({
      OBRAVECINA_NUBE: 'aws',
      AMPLIFY_BACKEND_URL: 'http://localhost:3001',
      AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'clave-publica-de-prueba',
      BUCKET_NAME: 'bucket',
      BUCKET_REGION: 'us-east-2',
      BEDROCK_REGION: 'us-east-2',
      BEDROCK_MODEL_ID: 'us.amazon.nova-2-lite-v1:0',
      OBRAVECINA_CIFRADO_WEBHOOKS: CIFRADO,
    });
    const { opciones, avisos } = opcionesDeArranque({ OBRAVECINA_NUBE: 'aws' }, () => c);
    expect(opciones.v1?.webhooks).toBeDefined();
    expect(opciones.v1?.colaDeEnvios?.constructor.name).toBe('ColaDeEnviosEnLinea');
    expect(avisos.some((a) => a.includes('OBRAVECINA_CIFRADO_WEBHOOKS'))).toBe(false);
  });
});

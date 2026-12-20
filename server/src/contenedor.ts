import {
  IdentidadAmplify,
  opcionesIdentidadAmplifyDesdeEntorno,
  RepositorioPanelAmplify,
  AlmacenFotosS3,
  LlmBedrock,
  opcionesBackendDesdeEntorno,
  opcionesBedrockDesdeEntorno,
  opcionesFotosDesdeEntorno,
  ProveedorClavesAmplify,
  RegistroCronAmplify,
  RepositorioCapturasAmplify,
  RepositorioDetectoresAmplify,
  RepositorioOpinionesAmplify,
  RepositorioPuntosAmplify,
  RepositorioGruposAmplify,
  RepositorioHuellasAmplify,
  RepositorioResultadosAmplify,
  RepositorioCasosAmplify,
  RepositorioCasosPanelAmplify,
  RepositorioPreguntasFrecuentesAmplify,
  RepositorioPaginaPublicaAmplify,
  RepositorioReducidasAmplify,
  RepositorioPropuestasAmplify,
  RepositorioPropuestasPublicoAmplify,
  RepositorioTemasAmplify,
  crearOrigenPedidoAws,
  ColaDeEnviosEnLinea,
  ContadorLimitesAmplify,
  RepositorioCargasCsvAmplify,
  RepositorioClavesApiAmplify,
  RepositorioEventosHechosAmplify,
  RepositorioEventosProgramadosAmplify,
  RepositorioObrasApiAmplify,
  RepositorioWebhooksAmplify,
  RepositorioOperacionAmplify,
  RepositorioConfiguracionAmplify,
  RepositorioConservacionAmplify,
} from '@obravecina/adapters-aws';
import {
  ColaDeEnviosEnLineaGcp,
  LlmVertex,
  opcionesVertexDesdeEntorno,
} from '@obravecina/adapters-gcp';
import {
  crearIdentidadBetterAuth,
  opcionesIdentidadDesdeEntorno,
  RepositorioPanelPostgrest,
  crearAlmacenFotosSeaweedFs,
  crearIaFija,
  NotificadorConsola,
  NotificadorNulo,
  opcionesPostgrestDesdeEntorno,
  opcionesSeaweedFsDesdeEntorno,
  ProveedorClavesPostgrest,
  RegistroCronPostgrest,
  RelojDelSistema,
  RepositorioCapturasPostgrest,
  RepositorioDetectoresPostgrest,
  RepositorioOpinionesPostgrest,
  RepositorioPuntosPostgrest,
  RepositorioGruposPostgrest,
  RepositorioHuellasPostgrest,
  RepositorioResultadosPostgrest,
  RepositorioCasosPanelPostgrest,
  RepositorioCasosPostgrest,
  RepositorioPreguntasFrecuentesPostgrest,
  RepositorioPaginaPublicaPostgrest,
  RepositorioReducidasPostgrest,
  RepositorioPropuestasPostgrest,
  RepositorioPropuestasPublicoPostgrest,
  RepositorioTemasPostgrest,
  crearOrigenPedidoLocal,
  ColaDeEnviosProceso,
  ContadorLimitesPostgrest,
  RepositorioCargasCsvPostgrest,
  RepositorioClavesApiPostgrest,
  RepositorioEventosHechosPostgrest,
  RepositorioEventosProgramadosPostgrest,
  RepositorioObrasApiPostgrest,
  RepositorioWebhooksPostgrest,
  RepositorioOperacionPostgrest,
  RepositorioConfiguracionPostgrest,
  RepositorioConservacionPostgrest,
} from '@obravecina/adapters-local';
import { numeroVigente, parametro, valorVigente } from '@obravecina/domain';
import { ReductorImagenesSharp } from './publica/reductor-sharp.js';
import { despachar } from './webhooks/despachador.js';
import { EmisorHttp } from './webhooks/emisor-http.js';
import { ResolvedorDnsNode } from './webhooks/resolvedor-dns.js';
import type {
  ColaDeEnvios,
  ContadorLimites,
  Drenador,
  EmisorWebhook,
  RepositorioCargasCsv,
  RepositorioClavesApi,
  RepositorioEventosHechos,
  RepositorioEventosProgramados,
  RepositorioObrasApi,
  RepositorioWebhooks,
  RepositorioOperacion,
  RepositorioConfiguracion,
  RepositorioConservacion,
  ResolvedorDns,
  IdentidadFuncionarios,
  RepositorioPanel,
  AlmacenFotos,
  LlmProvider,
  Notificador,
  ProveedorClaves,
  RegistroCron,
  Reloj,
  RepositorioCapturas,
  RepositorioDetectores,
  OrigenPedido,
  RepositorioGrupos,
  RepositorioHuellas,
  RepositorioOpiniones,
  RepositorioPuntos,
  RepositorioResultados,
  RepositorioCasos,
  RepositorioCasosPanel,
  RepositorioPreguntasFrecuentes,
  RepositorioPaginaPublica,
  RepositorioReducidas,
  ReductorImagenes,
  RepositorioPropuestas,
  RepositorioPropuestasPanel,
  RepositorioTemas,
} from '@obravecina/ports';

/**
 * Contenedor de adaptadores (001/research.md D-05). `OBRAVECINA_NUBE` da el adaptador por defecto
 * de cada puerto, y cada puerto puede elegir el suyo con su variable. Al arrancar se valida la
 * combinación y que estén las variables que cada adaptador exige; los errores nombran las
 * variables, nunca sus valores. Los adaptadores se crean al pedirlos.
 */

type Entorno = Readonly<Record<string, string | undefined>>;

const NUBES = ['aws', 'gcp', 'local'] as const;
export type Nube = (typeof NUBES)[number];

const PUERTOS = {
  datos: { variable: 'OBRAVECINA_DATOS', valores: ['amplify', 'postgrest'] },
  archivos: { variable: 'OBRAVECINA_ARCHIVOS', valores: ['s3', 'gcs', 'seaweedfs'] },
  ia: { variable: 'OBRAVECINA_IA', valores: ['bedrock', 'vertex', 'fija', 'xai'] },
  identidad: { variable: 'OBRAVECINA_IDENTIDAD', valores: ['amplify', 'better-auth'] },
  correo: { variable: 'OBRAVECINA_CORREO', valores: ['nulo', 'consola', 'ses'] },
} as const;
export type Puerto = keyof typeof PUERTOS;

export type Eleccion = { readonly nube: Nube } & {
  readonly [P in Puerto]: (typeof PUERTOS)[P]['valores'][number];
};

const POR_NUBE: Record<Nube, { readonly [P in Puerto]: Eleccion[P] }> = {
  aws: { datos: 'amplify', archivos: 's3', ia: 'bedrock', identidad: 'amplify', correo: 'nulo' },
  gcp: {
    datos: 'postgrest',
    archivos: 'gcs',
    ia: 'vertex',
    identidad: 'better-auth',
    correo: 'nulo',
  },
  local: {
    datos: 'postgrest',
    archivos: 'seaweedfs',
    ia: 'fija',
    identidad: 'better-auth',
    correo: 'consola',
  },
};

/**
 * Las variables que exige cada adaptador. Los que todavía no existen (`gcs` y
 * `ses`) suman las suyas cuando se implementen.
 */
const VARIABLES: { readonly [P in Puerto]: Partial<Record<Eleccion[P], readonly string[]>> } = {
  datos: {
    amplify: ['AMPLIFY_BACKEND_URL'],
    postgrest: ['OBRAVECINA_POSTGREST_URL', 'PGRST_JWT_SECRET'],
  },
  archivos: {
    s3: ['BUCKET_NAME', 'BUCKET_REGION'],
    seaweedfs: [
      'OBRAVECINA_S3_ENDPOINT',
      'OBRAVECINA_S3_BUCKET',
      'OBRAVECINA_S3_ACCESS_KEY',
      'OBRAVECINA_S3_SECRET_KEY',
    ],
  },
  ia: {
    bedrock: ['BEDROCK_REGION', 'BEDROCK_MODEL_ID'],
    vertex: ['GOOGLE_VERTEX_PROJECT', 'GOOGLE_VERTEX_LOCATION'],
    xai: ['XAI_API_KEY'],
  },
  identidad: { amplify: ['AMPLIFY_BACKEND_URL', 'AMPLIFY_BACKEND_PUBLISHABLE_KEY'] },
  correo: {},
};

/** La identidad y los datos deben ver el mismo `auth.uid()` (D-18). */
const IDENTIDAD_PARA_DATOS: Record<Eleccion['datos'], Eleccion['identidad']> = {
  amplify: 'amplify',
  postgrest: 'better-auth',
};

export class ErrorConfiguracion extends Error {
  override readonly name = 'ErrorConfiguracion';
}

function leer(entorno: Entorno, variable: string): string | undefined {
  const valor = entorno[variable];
  return valor === undefined || valor === '' ? undefined : valor;
}

function elegir<P extends Puerto>(puerto: P, entorno: Entorno, defecto: Eleccion[P]): Eleccion[P] {
  const { variable, valores } = PUERTOS[puerto];
  const valor = leer(entorno, variable);
  if (valor === undefined) return defecto;
  if (!(valores as readonly string[]).includes(valor)) {
    throw new ErrorConfiguracion(`${variable} no acepta ese valor. Valores: ${valores.join(', ')}`);
  }
  return valor as Eleccion[P];
}

/** Elige el adaptador de cada puerto y valida la combinación. */
export function elegirAdaptadores(entorno: Entorno): Eleccion {
  const nubeElegida = leer(entorno, 'OBRAVECINA_NUBE') ?? 'local';
  if (!(NUBES as readonly string[]).includes(nubeElegida)) {
    throw new ErrorConfiguracion(
      `OBRAVECINA_NUBE no acepta ese valor. Valores: ${NUBES.join(', ')}`,
    );
  }
  const nube = nubeElegida as Nube;
  const defecto = POR_NUBE[nube];
  const eleccion: Eleccion = {
    nube,
    datos: elegir('datos', entorno, defecto.datos),
    archivos: elegir('archivos', entorno, defecto.archivos),
    ia: elegir('ia', entorno, defecto.ia),
    identidad: elegir('identidad', entorno, defecto.identidad),
    correo: elegir('correo', entorno, defecto.correo),
  };
  const identidadEsperada = IDENTIDAD_PARA_DATOS[eleccion.datos];
  if (eleccion.identidad !== identidadEsperada) {
    throw new ErrorConfiguracion(
      `OBRAVECINA_IDENTIDAD=${eleccion.identidad} no comparte auth.uid() con ` +
        `OBRAVECINA_DATOS=${eleccion.datos}: use ${identidadEsperada}`,
    );
  }
  return eleccion;
}

/** Las variables que exigen los adaptadores elegidos y faltan, sin repetir. */
export function variablesFaltantes(
  eleccion: Eleccion,
  entorno: Entorno,
  puertos: readonly Puerto[] = Object.keys(PUERTOS) as Puerto[],
): string[] {
  const exigidas = puertos.flatMap(
    (puerto) => (VARIABLES[puerto] as Record<string, readonly string[]>)[eleccion[puerto]] ?? [],
  );
  return [...new Set(exigidas)].filter((variable) => leer(entorno, variable) === undefined);
}

/** Elige y comprueba que estén todas las variables. Lo llama el servidor al arrancar. */
export function validarEntorno(entorno: Entorno, puertos?: readonly Puerto[]): Eleccion {
  const eleccion = elegirAdaptadores(entorno);
  const faltan = variablesFaltantes(eleccion, entorno, puertos);
  if (faltan.length > 0) {
    throw new ErrorConfiguracion(`Faltan variables de entorno: ${faltan.join(', ')}`);
  }
  return eleccion;
}

export interface Contenedor {
  readonly eleccion: Eleccion;
  identidad(): IdentidadFuncionarios | undefined;
  repositorioPanel(): RepositorioPanel;
  repositorioPuntos(): RepositorioPuntos;
  repositorioCapturas(): RepositorioCapturas;
  repositorioDetectores(): RepositorioDetectores;
  repositorioTemas(): RepositorioTemas;
  repositorioOpiniones(): RepositorioOpiniones;
  repositorioResultados(): RepositorioResultados;
  repositorioHuellas(): RepositorioHuellas;
  repositorioGrupos(): RepositorioGrupos;
  /** Propuestas de puntos de los vecinos (005). Opcional para no romper dobles de prueba. */
  repositorioPropuestas?(): RepositorioPropuestas;
  /** Cola y decisiones de propuestas en el panel (005). Opcional por la misma razón. */
  repositorioPropuestasPanel?(): RepositorioPropuestasPanel;
  /** Preguntas con código de caso, lado público (006). Opcional por la misma razón. */
  repositorioCasos?(): RepositorioCasos;
  /** Casos en el panel (006). Opcional por la misma razón. */
  repositorioCasosPanel?(): RepositorioCasosPanel;
  /** Preguntas frecuentes (006). Opcional por la misma razón. */
  repositorioPreguntasFrecuentes?(): RepositorioPreguntasFrecuentes;
  /** Instantánea de la página pública (007). Opcional por la misma razón. */
  repositorioPaginaPublica?(): RepositorioPaginaPublica;
  /** Versiones livianas de las fotos aprobadas (007). Opcional por la misma razón. */
  repositorioReducidas?(): RepositorioReducidas;
  /** Reducción de imágenes a WebP (007; sharp vive en el servidor). */
  reductorImagenes?(): ReductorImagenes;
  /**
   * Avisos que deja crear el contenedor. Nombran variables, nunca sus valores. El servidor los
   * suma a los suyos.
   */
  readonly avisos?: readonly string[];
  /** Claves de cliente de la API (008). Opcional por la misma razón. */
  repositorioClavesApi?(): RepositorioClavesApi;
  /** Altas y cambios de obras por clave (008). Entra como `anon` (D-113). */
  repositorioObrasApi?(): RepositorioObrasApi;
  /** Contador de pedidos de la API para los límites (008 FR-007). */
  contadorLimites?(): ContadorLimites;
  /** Cargas del CSV de obras (008). */
  repositorioCargasCsv?(): RepositorioCargasCsv;
  /** Hechos que además dejan un evento de salida (008). */
  repositorioEventosHechos?(): RepositorioEventosHechos;
  /** Lo que leen y escriben las tareas de cron de los eventos (008 D-129). */
  repositorioEventosProgramados?(): RepositorioEventosProgramados;
  /** Panel de la instalación (009): operadores, municipalidades, auditoría. */
  repositorioOperacion?(): RepositorioOperacion;
  /** Valores de configuración por nivel (009). */
  repositorioConfiguracion?(): RepositorioConfiguracion;
  /** Borrado por plazo de las fotos (009 D-143). */
  repositorioConservacion?(): RepositorioConservacion;
  /** Suscripciones y envíos. Solo existe con `OBRAVECINA_CIFRADO_WEBHOOKS` válida. */
  repositorioWebhooks?(): RepositorioWebhooks;
  /** Clave de `OBRAVECINA_CIFRADO_WEBHOOKS` (32 bytes). Mismo caso que `repositorioWebhooks`. */
  claveCifradoWebhooks?(): Uint8Array;
  resolvedorDns?(): ResolvedorDns;
  emisorWebhook?(): EmisorWebhook;
  /** La cola de envíos de la nube elegida (D-112). Mismo caso que `repositorioWebhooks`. */
  colaDeEnvios?(): ColaDeEnvios;
  origenPedido(): OrigenPedido;
  proveedorClaves(): ProveedorClaves;
  registroCron(): RegistroCron;
  almacenFotos(): AlmacenFotos;
  llm(): LlmProvider;
  notificador(): Notificador;
  reloj(): Reloj;
}

function noExiste(variable: string, valor: string): never {
  throw new ErrorConfiguracion(`El adaptador ${valor} de ${variable} todavía no existe`);
}

/** Modelos del catálogo que la IA fija acepta en desarrollo. */
function modelosIaPermitidos(): string[] {
  const modelos: string[] = [];
  for (const clave of ['ia.modelo_bedrock', 'ia.modelo_vertex'] as const) {
    const p = parametro(clave);
    if (p.tipo === 'texto') modelos.push(...p.permitidos);
  }
  return modelos;
}

/** Crea una sola vez cada adaptador, al pedirlo por primera vez. */
function unaVez<T>(crear: () => T): () => T {
  let instancia: T | undefined;
  return () => (instancia ??= crear());
}

const VARIABLE_CIFRADO = 'OBRAVECINA_CIFRADO_WEBHOOKS';
const BYTES_CIFRADO = 32;

/**
 * La clave que cifra los secretos de los webhooks (D-115): 32 bytes en base64. Si falta o no es
 * válida no se tumba el servidor: solo no habrá suscripciones. El aviso nombra la variable, nunca
 * su valor.
 */
export function leerClaveCifrado(
  entorno: Entorno,
): { readonly clave: Uint8Array } | { readonly aviso: string } {
  const valor = leer(entorno, VARIABLE_CIFRADO);
  if (valor === undefined) {
    return { aviso: `Sin ${VARIABLE_CIFRADO}: no se montan las suscripciones de webhooks.` };
  }
  const normal = valor.replaceAll('-', '+').replaceAll('_', '/').replace(/=+$/, '');
  const bytes = /^[A-Za-z0-9+/]+$/.test(normal) ? Buffer.from(normal, 'base64') : undefined;
  if (bytes?.length !== BYTES_CIFRADO) {
    return {
      aviso: `${VARIABLE_CIFRADO} no es base64 de ${BYTES_CIFRADO} bytes: no se montan las suscripciones de webhooks.`,
    };
  }
  return { clave: new Uint8Array(bytes) };
}

/**
 * `puertos` acota las variables que se exigen al arrancar: un comando que solo usa la identidad y
 * los datos (el de instalación, 009 D-134) no necesita el bucket ni Bedrock. Sin él, se exigen todas.
 */
export function crearContenedor(
  entorno: Entorno = process.env,
  puertos?: readonly Puerto[],
): Contenedor {
  const eleccion = validarEntorno(entorno, puertos);
  const cifrado = leerClaveCifrado(entorno);

  const backend = unaVez(() => {
    if (eleccion.datos !== 'amplify') noExiste('OBRAVECINA_DATOS', eleccion.datos);
    return opcionesBackendDesdeEntorno(entorno);
  });
  const postgrest = unaVez(() => {
    if (eleccion.datos !== 'postgrest') noExiste('OBRAVECINA_DATOS', eleccion.datos);
    return opcionesPostgrestDesdeEntorno(entorno);
  });

  const repositorioPanel = unaVez(() =>
    eleccion.datos === 'postgrest'
      ? new RepositorioPanelPostgrest(postgrest())
      : new RepositorioPanelAmplify(backend()),
  );
  const reloj = unaVez(() => new RelojDelSistema());
  const repositorioWebhooks = unaVez(() =>
    eleccion.datos === 'postgrest'
      ? new RepositorioWebhooksPostgrest(postgrest())
      : new RepositorioWebhooksAmplify(backend()),
  );
  const resolvedorDns = unaVez(() => new ResolvedorDnsNode());
  const emisorWebhook = unaVez(() => new EmisorHttp());

  /** Solo con la clave de cifrado: el despachador descifra los secretos para firmar. */
  const conCifrado =
    'clave' in cifrado
      ? (() => {
          const claveCifrado = cifrado.clave;
          const drenador: Drenador = (pedido) =>
            despachar(
              {
                webhooks: repositorioWebhooks(),
                dns: resolvedorDns(),
                emisor: emisorWebhook(),
                claveCifrado,
                reloj: reloj(),
                parametros: {
                  timeoutEnvioSeg: numeroVigente('webhook.timeout_envio_seg'),
                  reintentosMaxHoras: numeroVigente('webhook.reintentos_max_horas'),
                  conservacionAuditoriaAnios: numeroVigente('auditoria.conservacion_anios'),
                },
                auditar: (entrada) => repositorioPanel().auditar(entrada),
              },
              pedido,
            );
          // Un fallo al drenar no tumba nada: el cron reintenta. Solo el nombre del error, sin datos.
          const alFallar = (error: unknown): void => {
            console.error(
              `Fallo al drenar los envíos de webhooks (${error instanceof Error ? error.name : 'desconocido'}).`,
            );
          };
          const timeoutEnvioSeg = numeroVigente('webhook.timeout_envio_seg');
          const colaDeEnvios = unaVez((): ColaDeEnvios => {
            switch (eleccion.nube) {
              case 'aws':
                return new ColaDeEnviosEnLinea({ drenador, timeoutEnvioSeg, alFallar });
              case 'gcp':
                return new ColaDeEnviosEnLineaGcp({ drenador, timeoutEnvioSeg, alFallar });
              case 'local':
                return new ColaDeEnviosProceso({
                  drenador,
                  proximoIntentoEn: () => repositorioWebhooks().proximoIntentoEn(),
                  presupuestoMs: timeoutEnvioSeg * 1000,
                  alFallar,
                });
            }
          });
          return {
            repositorioWebhooks,
            claveCifradoWebhooks: () => claveCifrado,
            resolvedorDns,
            emisorWebhook,
            colaDeEnvios,
          };
        })()
      : {};

  const contenedor: Contenedor = {
    eleccion,
    ...('aviso' in cifrado && { avisos: [cifrado.aviso] }),
    ...conCifrado,
    repositorioOperacion: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioOperacionPostgrest(postgrest())
        : new RepositorioOperacionAmplify(backend()),
    ),
    repositorioConfiguracion: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioConfiguracionPostgrest(postgrest())
        : new RepositorioConfiguracionAmplify(backend()),
    ),
    repositorioConservacion: unaVez(() => {
      const reducidas = contenedor.repositorioReducidas?.();
      if (!reducidas)
        throw new Error('La conservación de fotos necesita el repositorio de reducidas.');
      const opciones = { almacen: contenedor.almacenFotos(), reducidas };
      return eleccion.datos === 'postgrest'
        ? new RepositorioConservacionPostgrest({ ...postgrest(), ...opciones })
        : new RepositorioConservacionAmplify({ ...backend(), ...opciones });
    }),
    repositorioClavesApi: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioClavesApiPostgrest(postgrest())
        : new RepositorioClavesApiAmplify(backend()),
    ),
    // La clave de cliente entra como `anon` en las dos nubes (D-113): lo hace el adaptador.
    repositorioObrasApi: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioObrasApiPostgrest(postgrest())
        : new RepositorioObrasApiAmplify(backend()),
    ),
    contadorLimites: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new ContadorLimitesPostgrest(postgrest())
        : new ContadorLimitesAmplify(backend()),
    ),
    repositorioCargasCsv: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioCargasCsvPostgrest(postgrest())
        : new RepositorioCargasCsvAmplify(backend()),
    ),
    repositorioEventosHechos: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioEventosHechosPostgrest(postgrest())
        : new RepositorioEventosHechosAmplify(backend()),
    ),
    repositorioEventosProgramados: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioEventosProgramadosPostgrest(postgrest())
        : new RepositorioEventosProgramadosAmplify(backend()),
    ),
    identidad: unaVez(() => {
      const segundos = numeroVigente('panel.sesion_max_horas') * 3600;
      if (eleccion.identidad === 'amplify')
        return new IdentidadAmplify(opcionesIdentidadAmplifyDesdeEntorno(entorno, segundos));
      // No montar un panel efímero si el stack local aún no tiene identidad persistente.
      if (!entorno['BETTER_AUTH_SECRET'] || !entorno['DATABASE_URL']) return undefined;
      return crearIdentidadBetterAuth(opcionesIdentidadDesdeEntorno(entorno, segundos));
    }),
    repositorioPanel,
    repositorioPuntos: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioPuntosPostgrest(postgrest())
        : new RepositorioPuntosAmplify(backend()),
    ),
    repositorioCapturas: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioCapturasPostgrest(postgrest())
        : new RepositorioCapturasAmplify(backend()),
    ),
    repositorioDetectores: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioDetectoresPostgrest(postgrest())
        : new RepositorioDetectoresAmplify(backend()),
    ),
    repositorioTemas: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioTemasPostgrest(postgrest())
        : new RepositorioTemasAmplify(backend()),
    ),
    repositorioOpiniones: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioOpinionesPostgrest(postgrest())
        : new RepositorioOpinionesAmplify(backend()),
    ),
    repositorioResultados: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioResultadosPostgrest(postgrest())
        : new RepositorioResultadosAmplify(backend()),
    ),
    repositorioHuellas: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioHuellasPostgrest(postgrest())
        : new RepositorioHuellasAmplify(backend()),
    ),
    repositorioGrupos: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioGruposPostgrest(postgrest())
        : new RepositorioGruposAmplify(backend()),
    ),
    repositorioPropuestas: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioPropuestasPublicoPostgrest(postgrest())
        : new RepositorioPropuestasPublicoAmplify(backend()),
    ),
    repositorioPropuestasPanel: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioPropuestasPostgrest(postgrest())
        : new RepositorioPropuestasAmplify(backend()),
    ),
    repositorioCasos: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioCasosPostgrest(postgrest())
        : new RepositorioCasosAmplify(backend()),
    ),
    repositorioCasosPanel: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioCasosPanelPostgrest(postgrest())
        : new RepositorioCasosPanelAmplify(backend()),
    ),
    repositorioPreguntasFrecuentes: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioPreguntasFrecuentesPostgrest(postgrest())
        : new RepositorioPreguntasFrecuentesAmplify(backend()),
    ),
    repositorioPaginaPublica: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioPaginaPublicaPostgrest(postgrest())
        : new RepositorioPaginaPublicaAmplify(backend()),
    ),
    repositorioReducidas: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioReducidasPostgrest(postgrest())
        : new RepositorioReducidasAmplify(backend()),
    ),
    reductorImagenes: unaVez(() => new ReductorImagenesSharp()),
    // Atado al alojamiento: solo OBRAVECINA_NUBE (D-05). GCP llega después.
    origenPedido: unaVez(() =>
      eleccion.nube === 'aws' ? crearOrigenPedidoAws() : crearOrigenPedidoLocal(),
    ),
    proveedorClaves: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new ProveedorClavesPostgrest(postgrest())
        : new ProveedorClavesAmplify(backend()),
    ),
    registroCron: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RegistroCronPostgrest(postgrest())
        : new RegistroCronAmplify(backend()),
    ),
    almacenFotos: unaVez((): AlmacenFotos => {
      switch (eleccion.archivos) {
        case 's3':
          return new AlmacenFotosS3(opcionesFotosDesdeEntorno(entorno));
        case 'seaweedfs':
          return crearAlmacenFotosSeaweedFs(opcionesSeaweedFsDesdeEntorno(entorno));
        default:
          return noExiste('OBRAVECINA_ARCHIVOS', eleccion.archivos);
      }
    }),
    llm: unaVez((): LlmProvider => {
      switch (eleccion.ia) {
        case 'bedrock': {
          const modelo = String(valorVigente('ia.modelo_bedrock'));
          return new LlmBedrock(opcionesBedrockDesdeEntorno(modelo, entorno));
        }
        case 'vertex': {
          const opciones = opcionesVertexDesdeEntorno(entorno);
          return new LlmVertex(opciones);
        }
        case 'fija':
          return crearIaFija({ modelosPermitidos: modelosIaPermitidos() });
        default:
          return noExiste('OBRAVECINA_IA', eleccion.ia);
      }
    }),
    notificador: unaVez((): Notificador => {
      switch (eleccion.correo) {
        case 'nulo':
          return new NotificadorNulo();
        case 'consola':
          return new NotificadorConsola();
        default:
          return noExiste('OBRAVECINA_CORREO', eleccion.correo);
      }
    }),
    // El reloj sigue al alojamiento (D-05): todas las nubes usan el del sistema.
    reloj,
  };
  return contenedor;
}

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
} from '@obravecina/adapters-aws';
import { LlmVertex, opcionesVertexDesdeEntorno } from '@obravecina/adapters-gcp';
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
} from '@obravecina/adapters-local';
import { numeroVigente, parametro, valorVigente } from '@obravecina/domain';
import { ReductorImagenesSharp } from './publica/reductor-sharp.js';
import type {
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
type Puerto = keyof typeof PUERTOS;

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
export function variablesFaltantes(eleccion: Eleccion, entorno: Entorno): string[] {
  const exigidas = (Object.keys(PUERTOS) as Puerto[]).flatMap(
    (puerto) => (VARIABLES[puerto] as Record<string, readonly string[]>)[eleccion[puerto]] ?? [],
  );
  return [...new Set(exigidas)].filter((variable) => leer(entorno, variable) === undefined);
}

/** Elige y comprueba que estén todas las variables. Lo llama el servidor al arrancar. */
export function validarEntorno(entorno: Entorno): Eleccion {
  const eleccion = elegirAdaptadores(entorno);
  const faltan = variablesFaltantes(eleccion, entorno);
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

export function crearContenedor(entorno: Entorno = process.env): Contenedor {
  const eleccion = validarEntorno(entorno);

  const backend = unaVez(() => {
    if (eleccion.datos !== 'amplify') noExiste('OBRAVECINA_DATOS', eleccion.datos);
    return opcionesBackendDesdeEntorno(entorno);
  });
  const postgrest = unaVez(() => {
    if (eleccion.datos !== 'postgrest') noExiste('OBRAVECINA_DATOS', eleccion.datos);
    return opcionesPostgrestDesdeEntorno(entorno);
  });

  return {
    eleccion,
    identidad: unaVez(() => {
      const segundos = numeroVigente('panel.sesion_max_horas') * 3600;
      if (eleccion.identidad === 'amplify')
        return new IdentidadAmplify(opcionesIdentidadAmplifyDesdeEntorno(entorno, segundos));
      // No montar un panel efímero si el stack local aún no tiene identidad persistente.
      if (!entorno['BETTER_AUTH_SECRET'] || !entorno['DATABASE_URL']) return undefined;
      return crearIdentidadBetterAuth(opcionesIdentidadDesdeEntorno(entorno, segundos));
    }),
    repositorioPanel: unaVez(() =>
      eleccion.datos === 'postgrest'
        ? new RepositorioPanelPostgrest(postgrest())
        : new RepositorioPanelAmplify(backend()),
    ),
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
    reloj: unaVez(() => new RelojDelSistema()),
  };
}

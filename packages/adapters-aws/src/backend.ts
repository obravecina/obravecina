import type {
  EntradaInstantanea,
  FilaInstantanea,
  InstantaneaPublica,
  RepositorioPaginaPublica,
  RepositorioReducidas,
  VersionReducida,
} from '@obravecina/ports';
import type {
  ActorPanel as ActorCasos,
  BorradorCaso,
  CanalOficialCaso,
  CasoPanel,
  CasoPublico,
  CupoCaso,
  FichaObraCaso,
  MotivoArchivoCaso,
  NuevaRespuestaCaso,
  NuevoBorradorCaso,
  NuevoCanalCaso,
  NuevoCaso,
  ObraParaCaso,
  PalabraClaveCaso,
  PreguntaFrecuentePanel,
  PreguntaFrecuentePublica,
  ReaccionCaso,
  RespuestaDeCasoPanel,
  RepositorioCasos,
  RepositorioCasosPanel,
  RepositorioPreguntasFrecuentes,
  ResultadoArchivoCaso,
  ResultadoCreacionCaso,
  ResultadoPublicacionFrecuente,
  ResultadoReaccionCaso,
  ResultadoRespuestaCaso,
  TotalCasos,
} from '@obravecina/ports';
import type {
  AreaPorRevisar,
  CapturaDePropuesta,
  FotoPropuestaVencida,
  CandidatoDuplicado,
  DecisionPropuesta,
  MarcaDePropuesta,
  NuevaPropuesta,
  ObraParaProponer,
  PropuestaReservada,
  RepositorioPropuestas,
  ResultadoConfirmacionPropuesta,
  EstadoPropuestaPorCodigo,
  MaximoPuntos,
  NuevoPuntoDePropuesta,
  PropuestaPanel,
  RepositorioPropuestasPanel,
  ResultadoAltaPunto,
  ResultadoCambioMaximo,
  ResultadoEstadoPunto,
  ActividadPanel,
  ActorPanel,
  CambioRol,
  CambiosRespuestaPanel,
  CapturaAprobadaPanel,
  ComentarioAprobadoPanel,
  EstadoRespuestaPanel,
  NuevaRespuestaPanel,
  PublicacionRespuesta,
  RespuestaPanelDatos,
  CapturaParaModerar,
  ComentarioParaModerar,
  ComentarioPendiente,
  DatosObraPanel,
  ElementoColaFotos,
  EntradaAuditoria,
  EntradaAuditoriaNueva,
  FiltrosAuditoria,
  FuncionarioPanel,
  GrupoParaDecidir,
  NuevoFuncionario,
  ObraPanel,
  PerfilPanel,
  RepositorioPanel,
} from '@obravecina/ports';
import { createClient, type AwsCredentialsProvider } from '@aws-amplifygen3/backend-client-js';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';
import {
  NIVELES_RESOLUCION,
  catalogo,
  indiceMasBajoPermitido,
  objetoReducido,
  objetosDeCaptura,
  CUI_PATRON_PE,
} from '@obravecina/domain';
import type * as Puertos009 from '@obravecina/ports';
import type {
  AmbitoClave,
  Captura,
  EstadoCaptura,
  FichaPunto,
  ModoGuia,
  NuevaCaptura,
  ProveedorClaves,
  PuntoFoto,
  RegistroCron,
  DetectorPublicado,
  RepositorioCapturas,
  RepositorioDetectores,
  RectanguloMapa,
  RepositorioGrupos,
  RepositorioHuellas,
  RepositorioOpiniones,
  AreaObra,
  RepositorioPuntos,
  RepositorioResultados,
  RepositorioTemas,
  GrupoSospechoso,
  HuellaOpinion,
  EstadoGrupo,
  ResultadoObra,
  ResultadoPublico,
  SemanaResultado,
  ResultadoOpinion,
  ResultadoReserva,
  RevisionCaptura,
  Calificacion,
  EstadoComentario,
  EstadoOpinion,
  EstadoTema,
  NuevaOpinion,
  Opinion,
  Tema,
} from '@obravecina/ports';
/** El CUI de las obras de Perú, del perfil del país (009 FR-015). */
const PATRON_CUI = new RegExp(CUI_PATRON_PE);

/**
 * Repositorios sobre el backend de Amplify Gen 3 (001/research.md D-03 y D-04; T028). Escriben
 * como `service_role`: cada pedido va firmado con SigV4 y la firma salta la RLS, así que este
 * cliente vive solo en el servidor, nunca en el navegador ni en variables `VITE_*`.
 *
 * Desplegado, firma con el rol del entorno (`amplifygen3:Connect` en el modo `scoped`) y para la
 * región de `AWS_REGION`. Contra el stack local firma con credenciales de relleno.
 */

export interface OpcionesBackendAmplify {
  /** `AMPLIFY_BACKEND_URL`, tal cual, sin ruta. */
  readonly urlBackend: string;
  /** `AMPLIFY_BACKEND_PUBLISHABLE_KEY`, para clientes con JWT del funcionario (D-55). */
  readonly clavePublicable?: string;
  /** Por defecto, la cadena de credenciales de Node (el rol del entorno al desplegar). */
  readonly credenciales?: AwsCredentialsProvider;
  /** Para las pruebas: reemplaza el `fetch` después de firmar. */
  readonly fetch?: typeof fetch;
}

/** Lee las opciones del entorno. Si falta una variable, el error la nombra sin mostrar valores. */
export function opcionesBackendDesdeEntorno(
  entorno: Readonly<Record<string, string | undefined>> = process.env,
): OpcionesBackendAmplify {
  const urlBackend = entorno['AMPLIFY_BACKEND_URL'];
  if (!urlBackend) throw new Error('Falta la variable AMPLIFY_BACKEND_URL');
  const clavePublicable = entorno['AMPLIFY_BACKEND_PUBLISHABLE_KEY'] || undefined;
  return { urlBackend, ...(clavePublicable && { clavePublicable }) };
}

type ClienteServicio = ReturnType<typeof crearClienteServicio>;

/**
 * Cliente de la Data API con la credencial de una persona (la RLS ve su `auth.uid()`), no la del
 * servicio. Lo usan las pruebas de aislamiento de 009 (T067).
 */
export function crearClienteConCredencial(opciones: OpcionesBackendAmplify, credencial: string) {
  if (!opciones.clavePublicable) throw new ErrorDatos('clave publicable', '401');
  return createClient(opciones.urlBackend, opciones.clavePublicable, {
    webTokenProvider: () => credencial,
    ...(opciones.fetch && { global: { fetch: opciones.fetch } }),
  });
}

export function crearClienteServicio(opciones: OpcionesBackendAmplify) {
  return createClient(opciones.urlBackend, {
    awsCredentialsProvider: opciones.credenciales ?? fromNodeProviderChain(),
    ...(opciones.fetch && { global: { fetch: opciones.fetch } }),
  });
}

/** Falla de la Data API. Solo lleva el código y el estado, nunca los datos de la fila. */
export class ErrorDatos extends Error {
  override readonly name = 'ErrorDatos';
  readonly codigo: string;
  constructor(operacion: string, codigo: string | undefined) {
    super(`La Data API rechazó ${operacion} (${codigo ?? 'sin código'})`);
    this.codigo = codigo ?? '';
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------------------------

const COLUMNAS_PUNTO =
  'id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado, foto_referencia_id';

interface FilaPunto {
  id: string;
  obra_id: string;
  codigo: string;
  nombre_publico: string;
  lat: number | string;
  lng: number | string;
  radio_m: number;
  rumbo_ref: number;
  inclinacion_ref: number;
  estado: PuntoFoto['estado'];
  foto_referencia_id: string | null;
  municipalidad_id?: string;
}

function aPunto(f: FilaPunto): PuntoFoto {
  return {
    id: f.id,
    obraId: f.obra_id,
    codigo: f.codigo,
    nombrePublico: f.nombre_publico,
    lat: Number(f.lat),
    lng: Number(f.lng),
    radioM: f.radio_m,
    rumboRef: f.rumbo_ref,
    inclinacionRef: f.inclinacion_ref,
    estado: f.estado,
    fotoReferenciaId: f.foto_referencia_id,
    ...(f.municipalidad_id !== undefined && { municipalidadId: f.municipalidad_id }),
  };
}

const COLUMNAS_FICHA =
  'codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado, obra_nombre, obra_estado, silueta_objeto, municipalidad_id, obra_cui';

interface FilaFicha {
  codigo: string;
  nombre_publico: string;
  lat: number | string;
  lng: number | string;
  radio_m: number;
  rumbo_ref: number;
  inclinacion_ref: number;
  estado: FichaPunto['estado'];
  obra_nombre: string;
  obra_estado: FichaPunto['obraEstado'];
  silueta_objeto: string | null;
  municipalidad_id?: string | null;
  obra_cui?: string | null;
}

function aFicha(f: FilaFicha): FichaPunto {
  return {
    codigo: f.codigo,
    nombrePublico: f.nombre_publico,
    lat: Number(f.lat),
    lng: Number(f.lng),
    radioM: f.radio_m,
    rumboRef: f.rumbo_ref,
    inclinacionRef: f.inclinacion_ref,
    estado: f.estado,
    obraNombre: f.obra_nombre,
    obraEstado: f.obra_estado,
    siluetaObjeto: f.silueta_objeto,
    ...(f.municipalidad_id ? { municipalidadId: f.municipalidad_id } : {}),
    ...(f.obra_cui ? { obraCui: f.obra_cui } : {}),
  };
}

export class RepositorioPuntosAmplify implements RepositorioPuntos {
  readonly #cliente: ClienteServicio;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async zonasMapa() {
    const { data, error } = await this.#cliente
      .from('municipalidades')
      .select(
        'municipalidadId:id,nombre,pmtilesUrl:mapa_pmtiles_url,bbox:mapa_bbox,bytes:mapa_bytes,version:mapa_version',
      )
      .not('mapa_pmtiles_url', 'is', null)
      .order('id');
    if (error) throw new ErrorDatos('zonas de mapa', error.code);
    return (data ?? []) as unknown as Puertos009.ZonaMapa[];
  }

  async areaDeObra(cui: string): Promise<AreaObra | undefined> {
    const { data: obra, error } = await this.#cliente
      .from('obras')
      .select('cui,estado,area')
      .eq('cui', cui)
      .in('estado', ['activa', 'terminada'])
      .maybeSingle<AreaObra>();
    if (error) throw new ErrorDatos('el área de la obra', error.code);

    return obra?.estado === 'activa' || obra?.estado === 'terminada' ? obra : undefined;
  }

  async porCodigo(codigo: string): Promise<PuntoFoto | undefined> {
    const { data, error } = await this.#cliente
      .from('puntos_foto')
      .select(COLUMNAS_PUNTO)
      .eq('codigo', codigo)
      .maybeSingle<FilaPunto>();
    if (error) throw new ErrorDatos('la lectura del punto', error.code);
    if (!data) return undefined;
    const punto = aPunto(data);
    if (punto.municipalidadId) return punto;
    const obra = await this.#cliente
      .from('obras')
      .select('municipalidad_id')
      .eq('id', data.obra_id)
      .maybeSingle<{ municipalidad_id: string }>();
    if (obra.error) throw new ErrorDatos('la municipalidad de la obra', obra.error.code);
    return obra.data?.municipalidad_id
      ? { ...punto, municipalidadId: obra.data.municipalidad_id }
      : punto;
  }

  async porId(id: string): Promise<PuntoFoto | undefined> {
    if (!UUID.test(id)) return undefined;
    const { data, error } = await this.#cliente
      .from('puntos_foto')
      .select(COLUMNAS_PUNTO)
      .eq('id', id)
      .maybeSingle<FilaPunto>();
    if (error) throw new ErrorDatos('la lectura del punto', error.code);
    if (!data) return undefined;
    const punto = aPunto(data);
    if (punto.municipalidadId) return punto;
    const obra = await this.#cliente
      .from('obras')
      .select('municipalidad_id')
      .eq('id', data.obra_id)
      .maybeSingle<{ municipalidad_id: string }>();
    if (obra.error) throw new ErrorDatos('la municipalidad de la obra', obra.error.code);
    return obra.data?.municipalidad_id
      ? { ...punto, municipalidadId: obra.data.municipalidad_id }
      : punto;
  }

  async fichaPublica(codigo: string): Promise<FichaPunto | undefined> {
    const { data, error } = await this.#cliente
      .from('v_puntos_publicos')
      .select(COLUMNAS_FICHA)
      .eq('codigo', codigo)
      .maybeSingle<FilaFicha>();
    if (error) throw new ErrorDatos('la lectura de la ficha del punto', error.code);
    return data ? aFicha(data) : undefined;
  }

  async listarFichasEnBbox(
    rectangulo: RectanguloMapa,
    limite: number,
  ): Promise<readonly FichaPunto[]> {
    const { data, error } = await this.#cliente
      .from('v_puntos_publicos')
      .select(COLUMNAS_FICHA)
      .eq('estado', 'activo')
      .gte('lng', rectangulo.oeste)
      .lte('lng', rectangulo.este)
      .gte('lat', rectangulo.sur)
      .lte('lat', rectangulo.norte)
      .order('codigo', { ascending: true })
      .limit(limite);
    if (error) throw new ErrorDatos('la lista de puntos del mapa', error.code);
    return ((data ?? []) as FilaFicha[]).map(aFicha);
  }
}

// ---------------------------------------------------------------------------------------------

const COLUMNAS_CAPTURA =
  'id, punto_id, capturada_en, enviada_en, modo_guia, captura_manual, ubicacion_imprecisa, enviada_desde_cola, id_anonimo_dia, estado, objeto, zonas_auto, zonas_vecino, version_detectores_tel, placas_bajo_meta, zonas_servidor, corregida_en_servidor, version_detectores_srv, revisada_en';

interface FilaCaptura {
  id: string;
  punto_id: string;
  capturada_en: string;
  enviada_en: string;
  modo_guia: ModoGuia;
  captura_manual: boolean;
  ubicacion_imprecisa: boolean;
  enviada_desde_cola: boolean;
  id_anonimo_dia: string;
  estado: EstadoCaptura;
  objeto: string;
  zonas_auto?: number | null;
  zonas_vecino?: number | null;
  version_detectores_tel?: string | null;
  placas_bajo_meta?: boolean | null;
  zonas_servidor?: number | null;
  corregida_en_servidor?: boolean | null;
  version_detectores_srv?: string | null;
  revisada_en?: string | null;
}

function aCaptura(f: FilaCaptura): Captura {
  return {
    id: f.id,
    puntoId: f.punto_id,
    capturadaEn: new Date(f.capturada_en),
    enviadaEn: new Date(f.enviada_en),
    modoGuia: f.modo_guia,
    capturaManual: f.captura_manual,
    ubicacionImprecisa: f.ubicacion_imprecisa,
    enviadaDesdeCola: f.enviada_desde_cola,
    idAnonimoDia: f.id_anonimo_dia,
    estado: f.estado,
    objeto: f.objeto,
    ...(f.zonas_auto != null && { zonasAuto: f.zonas_auto }),
    ...(f.zonas_vecino != null && { zonasVecino: f.zonas_vecino }),
    ...(f.version_detectores_tel != null && { versionDetectoresTel: f.version_detectores_tel }),
    ...(f.placas_bajo_meta != null && { placasBajoMeta: f.placas_bajo_meta }),
    ...(f.zonas_servidor != null && { zonasServidor: f.zonas_servidor }),
    ...(f.corregida_en_servidor != null && { corregidaEnServidor: f.corregida_en_servidor }),
    ...(f.version_detectores_srv != null && { versionDetectoresSrv: f.version_detectores_srv }),
    ...(f.revisada_en != null && { revisadaEn: new Date(f.revisada_en) }),
  };
}

/** Violación de unicidad de PostgreSQL; `service_role` recibe el código de la causa. */
const UNICIDAD = '23505';

export class RepositorioCapturasAmplify implements RepositorioCapturas {
  readonly #cliente: ClienteServicio;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async reservar(c: NuevaCaptura): Promise<ResultadoReserva> {
    const { data, error } = await this.#cliente
      .from('capturas')
      .insert({
        punto_id: c.puntoId,
        capturada_en: c.capturadaEn.toISOString(),
        enviada_en: c.enviadaEn.toISOString(),
        modo_guia: c.modoGuia,
        captura_manual: c.capturaManual,
        ubicacion_imprecisa: c.ubicacionImprecisa,
        enviada_desde_cola: c.enviadaDesdeCola,
        id_anonimo_dia: c.idAnonimoDia,
        estado: 'reservada',
        objeto: c.objeto,
        ...(c.zonasAuto !== undefined && { zonas_auto: c.zonasAuto }),
        ...(c.zonasVecino !== undefined && { zonas_vecino: c.zonasVecino }),
        ...(c.versionDetectoresTel !== undefined && {
          version_detectores_tel: c.versionDetectoresTel,
        }),
        ...(c.placasBajoMeta !== undefined && { placas_bajo_meta: c.placasBajoMeta }),
      })
      .select(COLUMNAS_CAPTURA)
      .single<FilaCaptura>();
    if (error?.code === UNICIDAD) return { ok: false, motivo: 'ya_capturado_hoy' };
    if (error || !data) throw new ErrorDatos('la reserva de la captura', error?.code);
    return { ok: true, captura: aCaptura(data) };
  }

  async obtener(id: string): Promise<Captura | undefined> {
    if (!UUID.test(id)) return undefined;
    const { data, error } = await this.#cliente
      .from('capturas')
      .select(COLUMNAS_CAPTURA)
      .eq('id', id)
      .maybeSingle<FilaCaptura>();
    if (error) throw new ErrorDatos('la lectura de la captura', error.code);
    return data ? aCaptura(data) : undefined;
  }

  async delIdAnonimo(puntoId: string, idAnonimoDia: string): Promise<Captura | undefined> {
    if (!UUID.test(puntoId)) return undefined;
    const { data, error } = await this.#cliente
      .from('capturas')
      .select(COLUMNAS_CAPTURA)
      .eq('punto_id', puntoId)
      .eq('id_anonimo_dia', idAnonimoDia)
      .maybeSingle<FilaCaptura>();
    if (error) throw new ErrorDatos('la búsqueda de la captura del día', error.code);
    return data ? aCaptura(data) : undefined;
  }

  async vencerReservas(antesDe: Date): Promise<number> {
    const { data, error } = await this.#cliente
      .from('capturas')
      .update({ estado: 'vencida' })
      .eq('estado', 'reservada')
      .lt('enviada_en', antesDe.toISOString())
      .select('id');
    if (error) throw new ErrorDatos('el vencimiento de reservas', error.code);
    return (data ?? []).length;
  }

  async cambiarEstado(id: string, de: EstadoCaptura, a: EstadoCaptura): Promise<boolean> {
    if (!UUID.test(id)) return false;
    const { data, error } = await this.#cliente
      .from('capturas')
      .update({ estado: a })
      .eq('id', id)
      .eq('estado', de)
      .select('id');
    if (error) throw new ErrorDatos('el cambio de estado de la captura', error.code);
    return (data ?? []).length === 1;
  }

  async pendientesRevision(): Promise<readonly Captura[]> {
    const { data, error } = await this.#cliente
      .from('capturas')
      .select(COLUMNAS_CAPTURA)
      .eq('estado', 'en_cuarentena')
      .is('revisada_en', null)
      .order('enviada_en', { ascending: true });
    if (error) throw new ErrorDatos('la lista de revisiones pendientes', error.code);
    return ((data ?? []) as FilaCaptura[]).map(aCaptura);
  }

  async guardarRevision(id: string, revision: RevisionCaptura): Promise<boolean> {
    if (!UUID.test(id)) return false;
    const { data, error } = await this.#cliente
      .from('capturas')
      .update({
        estado: 'revisada',
        objeto: revision.objeto,
        zonas_servidor: revision.zonasServidor,
        corregida_en_servidor: revision.corregidaEnServidor,
        version_detectores_srv: revision.versionDetectoresSrv,
        revisada_en: revision.revisadaEn.toISOString(),
        ...(revision.placasBajoMeta !== undefined && { placas_bajo_meta: revision.placasBajoMeta }),
      })
      .eq('id', id)
      .eq('estado', 'en_cuarentena')
      .is('revisada_en', null)
      .select('id');
    if (error) throw new ErrorDatos('el guardado de la revisión', error.code);
    return (data ?? []).length === 1;
  }
}

// ---------------------------------------------------------------------------------------------

function aHexBytea(b: Uint8Array): string {
  return `\\x${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`;
}

function deHexBytea(texto: string): Uint8Array {
  const hex = texto.startsWith('\\x') ? texto.slice(2) : texto;
  if (!/^(?:[0-9a-f]{2})*$/i.test(hex)) throw new ErrorDatos('la lectura de la clave', 'bytea');
  const b = new Uint8Array(hex.length / 2);
  for (let i = 0; i < b.length; i++) b[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return b;
}

/** Tabla `claves_rotativas` (D-07): solo `service_role` la lee. */
export class ProveedorClavesAmplify implements ProveedorClaves {
  readonly #cliente: ClienteServicio;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async claveDelPeriodo(
    ambito: AmbitoClave,
    periodo: string,
    borrarDespuesDe: Date,
  ): Promise<Uint8Array> {
    // Si dos pedidos llegan a la vez, el segundo no pisa la clave del primero.
    const nueva = crypto.getRandomValues(new Uint8Array(32));
    const { error: errorAlta } = await this.#cliente.from('claves_rotativas').upsert(
      {
        ambito,
        periodo,
        clave: aHexBytea(nueva),
        borrar_despues_de: borrarDespuesDe.toISOString(),
      },
      { onConflict: 'ambito,periodo', ignoreDuplicates: true },
    );
    if (errorAlta) throw new ErrorDatos('el alta de la clave', errorAlta.code);

    const { data, error } = await this.#cliente
      .from('claves_rotativas')
      .select('clave')
      .eq('ambito', ambito)
      .eq('periodo', periodo)
      .single<{ clave: string }>();
    if (error || !data) throw new ErrorDatos('la lectura de la clave', error?.code);
    return deHexBytea(data.clave);
  }

  async borrarVencidas(ahora: Date): Promise<number> {
    const { count, error } = await this.#cliente
      .from('claves_rotativas')
      .delete({ count: 'exact' })
      .lt('borrar_despues_de', ahora.toISOString());
    if (error) throw new ErrorDatos('el borrado de claves vencidas', error.code);
    return count ?? 0;
  }
}

/** Detectores vigentes (002/data-model.md). La lectura pública la usa el servidor. */
export class RepositorioDetectoresAmplify implements RepositorioDetectores {
  readonly #cliente: ClienteServicio;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async vigentes(): Promise<readonly DetectorPublicado[]> {
    const { data, error } = await this.#cliente
      .from('detectores')
      .select('nombre, version, bajo_meta')
      .eq('estado', 'vigente');
    if (error) throw new ErrorDatos('la lectura de los detectores', error.code);
    return (data ?? []).map((fila) => {
      const f = fila as {
        nombre: DetectorPublicado['nombre'];
        version: string;
        bajo_meta: boolean;
      };
      return { nombre: f.nombre, version: f.version, bajoMeta: f.bajo_meta };
    });
  }
}

/** Tablas `cron_llamadas` y `cron_tareas` (ADR 0009; T027): solo `service_role` las lee. */
export class RegistroCronAmplify implements RegistroCron {
  readonly #cliente: ClienteServicio;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async registrarLlamada(ventana: Date): Promise<number> {
    const { error: errorAlta } = await this.#cliente
      .from('cron_llamadas')
      .insert({ ventana: ventana.toISOString() });
    if (errorAlta) throw new ErrorDatos('el registro de la llamada al cron', errorAlta.code);

    const { count, error } = await this.#cliente
      .from('cron_llamadas')
      .select('id', { count: 'exact', head: true })
      .eq('ventana', ventana.toISOString());
    if (error) throw new ErrorDatos('el conteo de llamadas al cron', error.code);
    return count ?? 0;
  }

  async reservarTarea(tarea: string, ventana: Date): Promise<boolean> {
    // Con `ignoreDuplicates`, la respuesta solo trae la fila si este pedido la insertó.
    const { data, error } = await this.#cliente
      .from('cron_tareas')
      .upsert(
        { tarea, ventana: ventana.toISOString() },
        { onConflict: 'tarea,ventana', ignoreDuplicates: true },
      )
      .select('tarea');
    if (error) throw new ErrorDatos('la reserva de la tarea del cron', error.code);
    return (data?.length ?? 0) > 0;
  }

  async liberarTarea(tarea: string, ventana: Date): Promise<void> {
    const { error } = await this.#cliente
      .from('cron_tareas')
      .delete()
      .eq('tarea', tarea)
      .eq('ventana', ventana.toISOString());
    if (error) throw new ErrorDatos('la liberación de la tarea del cron', error.code);
  }

  async borrarAnteriores(ventana: Date): Promise<void> {
    for (const tabla of ['cron_llamadas', 'cron_tareas'] as const) {
      const { error } = await this.#cliente
        .from(tabla)
        .delete()
        .lt('ventana', ventana.toISOString());
      if (error) throw new ErrorDatos(`el borrado de ${tabla} anteriores`, error.code);
    }
  }
}

interface FilaTema {
  id: string;
  municipalidad_id: string;
  texto_es: string;
  texto_en: string;
  orden: number;
  estado: EstadoTema;
}

export class RepositorioTemasAmplify implements RepositorioTemas {
  readonly #cliente: ClienteServicio;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async activosDe(municipalidadId: string): Promise<readonly Tema[]> {
    if (!UUID.test(municipalidadId)) return [];
    const { data, error } = await this.#cliente
      .from('temas')
      .select('id, municipalidad_id, texto_es, texto_en, orden, estado')
      .eq('municipalidad_id', municipalidadId)
      .eq('estado', 'activo')
      .order('orden', { ascending: true });
    if (error) throw new ErrorDatos('la lectura de temas', error.code);
    return ((data ?? []) as FilaTema[]).map((f) => ({
      id: f.id,
      municipalidadId: f.municipalidad_id,
      textoEs: f.texto_es,
      textoEn: f.texto_en,
      orden: f.orden,
      estado: f.estado,
    }));
  }

  async guardar(tema: Tema): Promise<void> {
    const { error } = await this.#cliente.from('temas').upsert({
      id: tema.id,
      municipalidad_id: tema.municipalidadId,
      texto_es: tema.textoEs,
      texto_en: tema.textoEn,
      orden: tema.orden,
      estado: tema.estado,
    });
    if (error) throw new ErrorDatos('el guardado del tema', error.code);
  }
}

interface FilaOpinion {
  id: string;
  punto_id: string;
  obra_id: string;
  semana: string;
  calificacion: Calificacion;
  temas: string[] | null;
  comentario: string | null;
  comentario_tuvo_ocultamiento: boolean;
  estado_comentario: EstadoComentario | null;
  id_anonimo_semana: string;
  estado: EstadoOpinion;
  grupo_id: string | null;
  creada_en: string;
}

const COLUMNAS_OPINION =
  'id, punto_id, obra_id, semana, calificacion, temas, comentario, comentario_tuvo_ocultamiento, estado_comentario, id_anonimo_semana, estado, grupo_id, creada_en';

function aOpinion(f: FilaOpinion): Opinion {
  return {
    id: f.id,
    puntoId: f.punto_id,
    obraId: f.obra_id,
    semana: f.semana,
    calificacion: f.calificacion,
    temas: f.temas ?? [],
    comentario: f.comentario,
    comentarioTuvoOcultamiento: f.comentario_tuvo_ocultamiento,
    estadoComentario: f.estado_comentario,
    idAnonimoSemana: f.id_anonimo_semana,
    estado: f.estado,
    grupoId: f.grupo_id,
    creadaEn: new Date(f.creada_en),
  };
}

export class RepositorioOpinionesAmplify implements RepositorioOpiniones {
  readonly #cliente: ClienteServicio;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async registrar(datos: NuevaOpinion): Promise<ResultadoOpinion> {
    const { data, error } = await this.#cliente
      .from('opiniones')
      .insert({
        punto_id: datos.puntoId,
        obra_id: datos.obraId,
        semana: datos.semana,
        calificacion: datos.calificacion,
        temas: [...datos.temas],
        comentario: datos.comentario,
        comentario_tuvo_ocultamiento: datos.comentarioTuvoOcultamiento,
        estado_comentario: datos.estadoComentario,
        id_anonimo_semana: datos.idAnonimoSemana,
        estado: 'valida',
        ...(datos.creadaEn && { creada_en: datos.creadaEn.toISOString() }),
      })
      .select(COLUMNAS_OPINION)
      .single<FilaOpinion>();
    if (error?.code === UNICIDAD) return { ok: false, motivo: 'ya_opino_esta_semana' };
    if (error || !data) throw new ErrorDatos('el registro de la opinión', error?.code);
    return { ok: true, opinion: aOpinion(data) };
  }

  async obtener(id: string): Promise<Opinion | undefined> {
    if (!UUID.test(id)) return undefined;
    const { data, error } = await this.#cliente
      .from('opiniones')
      .select(COLUMNAS_OPINION)
      .eq('id', id)
      .maybeSingle<FilaOpinion>();
    if (error) throw new ErrorDatos('la lectura de la opinión', error.code);
    return data ? aOpinion(data) : undefined;
  }

  async contarPorPunto(puntoId: string): Promise<number> {
    if (!UUID.test(puntoId)) return 0;
    const { count, error } = await this.#cliente
      .from('opiniones')
      .select('id', { count: 'exact', head: true })
      .eq('punto_id', puntoId);
    if (error) throw new ErrorDatos('el conteo de opiniones', error.code);
    return count ?? 0;
  }

  async porIdAnonimoSemana(idAnonimoSemana: string): Promise<Opinion | undefined> {
    const { data, error } = await this.#cliente
      .from('opiniones')
      .select(COLUMNAS_OPINION)
      .eq('id_anonimo_semana', idAnonimoSemana)
      .maybeSingle<FilaOpinion>();
    if (error) throw new ErrorDatos('la búsqueda de la opinión semanal', error.code);
    return data ? aOpinion(data) : undefined;
  }

  async listarDelPunto(puntoId: string): Promise<readonly Opinion[]> {
    if (!UUID.test(puntoId)) return [];
    const { data, error } = await this.#cliente
      .from('opiniones')
      .select(COLUMNAS_OPINION)
      .eq('punto_id', puntoId);
    if (error) throw new ErrorDatos('el listado de opiniones del punto', error.code);
    return ((data ?? []) as FilaOpinion[]).map(aOpinion);
  }

  async asignarGrupo(
    ids: readonly string[],
    grupoId: string | null,
    estado: EstadoOpinion,
  ): Promise<void> {
    const validos = ids.filter((id) => UUID.test(id));
    if (validos.length === 0) return;
    const { error } = await this.#cliente
      .from('opiniones')
      .update({ grupo_id: grupoId, estado })
      .in('id', validos);
    if (error) throw new ErrorDatos('la marca del grupo de opiniones', error.code);
  }
}

interface FilaResultado {
  punto_id?: string;
  obra_id?: string;
  base: number;
  pocas_opiniones: boolean;
  promedio: number | string | null;
  distribucion: number[] | null;
  temas_top: unknown;
}

interface FilaTendencia {
  semana: string;
  base: number;
  pocas_opiniones: boolean;
  promedio: number | string | null;
}

function numeroONulo(valor: number | string | null): number | null {
  if (valor === null) return null;
  const n = typeof valor === 'number' ? valor : Number(valor);
  return Number.isFinite(n) ? n : null;
}

function temasTop(valor: unknown): ResultadoPublico['temasTop'] {
  if (valor === null || valor === undefined) return null;
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const fila = item as { temaId?: unknown; cantidad?: unknown };
    if (typeof fila.temaId !== 'string' || typeof fila.cantidad !== 'number') return [];
    return [{ temaId: fila.temaId, cantidad: fila.cantidad }];
  });
}

function aResultado(f: FilaResultado, ventana: string): ResultadoPublico {
  return {
    ventana,
    base: f.base,
    pocasOpiniones: f.pocas_opiniones,
    promedio: numeroONulo(f.promedio),
    distribucion: f.distribucion,
    temasTop: f.pocas_opiniones ? null : temasTop(f.temas_top),
  };
}

/** Lee las vistas públicas de resultados (D-45). */
export class RepositorioResultadosAmplify implements RepositorioResultados {
  readonly #cliente: ClienteServicio;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async #ventana(): Promise<string> {
    const { data, error } = await this.#cliente
      .from('parametros_defecto')
      .select('valor')
      .eq('clave', 'opinion.ventana_semanas')
      .maybeSingle<{ valor: unknown }>();
    if (error) throw new ErrorDatos('la ventana de resultados', error.code);
    const semanas = typeof data?.valor === 'number' ? data.valor : 4;
    return `ultimas_${semanas}_semanas`;
  }

  async porPunto(puntoId: string): Promise<ResultadoPublico | undefined> {
    if (!UUID.test(puntoId)) return undefined;
    const { data, error } = await this.#cliente
      .from('v_resultado_punto')
      .select('punto_id, base, pocas_opiniones, promedio, distribucion, temas_top')
      .eq('punto_id', puntoId)
      .maybeSingle<FilaResultado>();
    if (error) throw new ErrorDatos('el resultado del punto', error.code);
    return data ? aResultado(data, await this.#ventana()) : undefined;
  }

  async porObra(obraId: string): Promise<ResultadoObra | undefined> {
    if (!UUID.test(obraId)) return undefined;
    const { data, error } = await this.#cliente
      .from('v_resultado_obra')
      .select('obra_id, base, pocas_opiniones, promedio, distribucion, temas_top')
      .eq('obra_id', obraId)
      .maybeSingle<FilaResultado>();
    if (error) throw new ErrorDatos('el resultado de la obra', error.code);
    if (!data) return undefined;
    const tendencia = await this.#cliente
      .from('v_tendencia_semanal')
      .select('semana, base, pocas_opiniones, promedio')
      .eq('obra_id', obraId)
      .is('punto_id', null)
      .order('semana', { ascending: true });
    if (tendencia.error) throw new ErrorDatos('la tendencia de la obra', tendencia.error.code);
    const filas = ((tendencia.data ?? []) as FilaTendencia[]).map((s): SemanaResultado => ({
      semana: s.semana,
      base: s.base,
      pocasOpiniones: s.pocas_opiniones,
      promedio: numeroONulo(s.promedio),
    }));
    return { ...aResultado(data, await this.#ventana()), tendencia: filas };
  }

  async obraPorCui(cui: string): Promise<string | undefined> {
    if (!PATRON_CUI.test(cui)) return undefined;
    const { data, error } = await this.#cliente
      .from('obras')
      .select('id')
      .eq('cui', cui)
      .maybeSingle<{ id: string }>();
    if (error) throw new ErrorDatos('la obra por CUI', error.code);
    return data?.id;
  }
}

interface FilaHuella {
  opinion_id: string;
  huella_red: string;
  id_anonimo_semana: string;
  borrar_despues_de: string;
}

/** Tabla `huellas_opinion`: solo `service_role` (FR-019). */
export class RepositorioHuellasAmplify implements RepositorioHuellas {
  readonly #cliente: ClienteServicio;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async guardar(huella: HuellaOpinion): Promise<void> {
    const { error } = await this.#cliente.from('huellas_opinion').upsert({
      opinion_id: huella.opinionId,
      huella_red: huella.huellaRed,
      id_anonimo_semana: huella.idAnonimoSemana,
      borrar_despues_de: huella.borrarDespuesDe.toISOString(),
    });
    if (error) throw new ErrorDatos('el guardado de la huella', error.code);
  }

  async obtener(opinionId: string): Promise<HuellaOpinion | undefined> {
    if (!UUID.test(opinionId)) return undefined;
    const { data, error } = await this.#cliente
      .from('huellas_opinion')
      .select('opinion_id, huella_red, id_anonimo_semana, borrar_despues_de')
      .eq('opinion_id', opinionId)
      .maybeSingle<FilaHuella>();
    if (error) throw new ErrorDatos('la lectura de la huella', error.code);
    if (!data) return undefined;
    return {
      opinionId: data.opinion_id,
      huellaRed: data.huella_red,
      idAnonimoSemana: data.id_anonimo_semana,
      borrarDespuesDe: new Date(data.borrar_despues_de),
    };
  }

  async borrarVencidas(ahora: Date): Promise<number> {
    const { count, error } = await this.#cliente
      .from('huellas_opinion')
      .delete({ count: 'exact' })
      .lte('borrar_despues_de', ahora.toISOString());
    if (error) throw new ErrorDatos('el borrado de huellas vencidas', error.code);
    return count ?? 0;
  }
}

interface FilaGrupo {
  id: string;
  punto_id: string;
  dia: string;
  calificacion: Calificacion;
  temas: string[] | null;
  cantidad: number;
  redes: number;
  telefonos: number;
  estado: EstadoGrupo;
  decidido_por: string | null;
  decidido_en: string | null;
}

function aGrupo(f: FilaGrupo): GrupoSospechoso {
  return {
    id: f.id,
    puntoId: f.punto_id,
    dia: f.dia,
    calificacion: f.calificacion,
    temas: f.temas ?? [],
    cantidad: f.cantidad,
    redes: f.redes,
    telefonos: f.telefonos,
    estado: f.estado,
    decididoPor: f.decidido_por,
    decididoEn: f.decidido_en ? new Date(f.decidido_en) : null,
  };
}

const COLUMNAS_GRUPO =
  'id, punto_id, dia, calificacion, temas, cantidad, redes, telefonos, estado, decidido_por, decidido_en';

/** Tabla `grupos_sospechosos` (FR-011, FR-012). */
export class RepositorioGruposAmplify implements RepositorioGrupos {
  readonly #cliente: ClienteServicio;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async guardar(grupo: GrupoSospechoso): Promise<GrupoSospechoso> {
    const { data, error } = await this.#cliente
      .from('grupos_sospechosos')
      .upsert({
        id: grupo.id,
        punto_id: grupo.puntoId,
        dia: grupo.dia,
        calificacion: grupo.calificacion,
        temas: [...grupo.temas],
        cantidad: grupo.cantidad,
        redes: grupo.redes,
        telefonos: grupo.telefonos,
        estado: grupo.estado,
        decidido_por: grupo.decididoPor,
        decidido_en: grupo.decididoEn?.toISOString() ?? null,
      })
      .select(COLUMNAS_GRUPO)
      .single<FilaGrupo>();
    if (error || !data) throw new ErrorDatos('el guardado del grupo', error?.code);
    return aGrupo(data);
  }

  async delPunto(puntoId: string): Promise<readonly GrupoSospechoso[]> {
    if (!UUID.test(puntoId)) return [];
    const { data, error } = await this.#cliente
      .from('grupos_sospechosos')
      .select(COLUMNAS_GRUPO)
      .eq('punto_id', puntoId);
    if (error) throw new ErrorDatos('el listado de grupos', error.code);
    return ((data ?? []) as FilaGrupo[]).map(aGrupo);
  }

  async decidir(
    id: string,
    estado: Exclude<EstadoGrupo, 'separado'>,
    decididoPor: string,
    decididoEn: Date,
  ): Promise<boolean> {
    if (!UUID.test(id)) return false;
    const { data, error } = await this.#cliente
      .from('grupos_sospechosos')
      .update({
        estado,
        decidido_por: decididoPor,
        decidido_en: decididoEn.toISOString(),
      })
      .eq('id', id)
      .select('id');
    if (error) throw new ErrorDatos('la decisión del grupo', error.code);
    return (data ?? []).length === 1;
  }
}

/** Solo el servidor accede a la vista y a las dos fechas de actividad. */
export class RepositorioPanelAmplify implements RepositorioPanel {
  readonly #cliente: ClienteServicio;
  readonly #opciones: OpcionesBackendAmplify;
  constructor(opciones: OpcionesBackendAmplify) {
    this.#opciones = opciones;
    this.#cliente = crearClienteServicio(opciones);
  }
  #clienteActor(actor: ActorPanel) {
    const clave = this.#opciones.clavePublicable;
    if (!clave || !actor.credencial) {
      throw new ErrorDatos('credencial del funcionario', '401');
    }
    const token = actor.credencial;
    return createClient(this.#opciones.urlBackend, clave, {
      webTokenProvider: () => token,
      ...(this.#opciones.fetch && { global: { fetch: this.#opciones.fetch } }),
    });
  }
  async perfil(id: string) {
    const { data, error } = await this.#cliente
      .from('perfil_sesion_panel')
      .select('*')
      .eq('id', id)
      .maybeSingle<PerfilPanel>();
    if (error) throw new ErrorDatos('perfil del panel', error.code);
    return data ?? null;
  }
  async actividad(id: string) {
    const { data, error } = await this.#cliente
      .from('actividad_panel')
      .select('inicio,ultimo_uso')
      .eq('funcionario_id', id)
      .maybeSingle<{ inicio: string; ultimo_uso: string }>();
    if (error) throw new ErrorDatos('actividad del panel', error.code);
    return data ? { inicio: new Date(data.inicio), ultimoUso: new Date(data.ultimo_uso) } : null;
  }
  async registrar(id: string, a: ActividadPanel) {
    const { error } = await this.#cliente.from('actividad_panel').upsert(
      {
        funcionario_id: id,
        inicio: a.inicio.toISOString(),
        ultimo_uso: a.ultimoUso.toISOString(),
      },
      { onConflict: 'funcionario_id' },
    );
    if (error) throw new ErrorDatos('registro de actividad', error.code);
  }
  async activar(id: string) {
    const { error } = await this.#cliente
      .from('funcionarios')
      .update({ estado: 'activo' })
      .eq('id', id)
      .eq('estado', 'invitado');
    if (error) throw new ErrorDatos('activación del funcionario', error.code);
  }
  async auditar(entrada: EntradaAuditoriaNueva) {
    const { error } = await this.#cliente.from('auditoria').insert({ ...entrada });
    if (error) throw new ErrorDatos('auditoría del panel', error.code);
  }
  async reiniciarDemostracion(): Promise<number> {
    const { data, error } = await this.#cliente.rpc('reiniciar_demostracion');
    if (error) throw new ErrorDatos('reinicio de demostración', error.code);
    return typeof data === 'number' ? data : 0;
  }
  async obras(municipalidadId: string): Promise<readonly ObraPanel[]> {
    const { data, error } = await this.#cliente
      .from('v_panel_obras')
      .select('id,nombre')
      .eq('municipalidad_id', municipalidadId)
      .order('nombre', { ascending: true });
    if (error) throw new ErrorDatos('obras del panel', error.code);
    return (data ?? []) as ObraPanel[];
  }
  async obra(
    municipalidadId: string,
    obraId: string,
    sensibles = false,
  ): Promise<DatosObraPanel | null> {
    const { data: fila, error } = await this.#cliente
      .from('v_panel_obras')
      .select('id,nombre,dias_sin_fotos,fotos_pendientes,comentarios_pendientes')
      .eq('municipalidad_id', municipalidadId)
      .eq('id', obraId)
      .maybeSingle<{
        id: string;
        nombre: string;
        dias_sin_fotos: number;
        fotos_pendientes: number;
        comentarios_pendientes: number;
      }>();
    if (error) throw new ErrorDatos('obra del panel', error.code);
    if (!fila) return null;
    const { data: puntosData, error: errorPuntos } = await this.#cliente
      .from('v_panel_puntos_obra')
      .select('id,nombre,ultima_foto')
      .eq('municipalidad_id', municipalidadId)
      .eq('obra_id', obraId)
      .order('nombre', { ascending: true });
    if (errorPuntos) throw new ErrorDatos('puntos de la obra', errorPuntos.code);
    const puntos = (
      (puntosData ?? []) as { id: string; nombre: string; ultima_foto: string | null }[]
    ).map((p) => ({
      id: p.id,
      nombre: p.nombre,
      ultimaFoto: p.ultima_foto ? new Date(p.ultima_foto) : null,
    }));
    const { data: gruposData, error: errorGrupos } = await this.#cliente
      .from('v_panel_grupos_obra')
      .select('id,cantidad,dia')
      .eq('municipalidad_id', municipalidadId)
      .eq('obra_id', obraId)
      .order('dia', { ascending: false })
      .limit(1);
    if (errorGrupos) throw new ErrorDatos('grupos de la obra', errorGrupos.code);
    const grupo =
      ((gruposData ?? []) as { id: string; cantidad: number; dia: string }[])[0] ?? null;
    // 006 T056: casos sin respuesta aprobada; sin los sensibles si quien mira no los puede ver.
    let casos = this.#cliente
      .from('v_panel_casos')
      .select('id')
      .eq('municipalidad_id', municipalidadId)
      .eq('obra_id', obraId)
      .in('estado', ['abierto', 'en_revision', 'atencion_personal']);
    if (!sensibles) casos = casos.eq('via', 'consulta').is('marca', null);
    const { data: casosData, error: errorCasos } = await casos;
    if (errorCasos) throw new ErrorDatos('casos de la obra', errorCasos.code);
    const preguntas = (casosData ?? []).length;
    return {
      obra: { id: fila.id, nombre: fila.nombre },
      diasSinFotos: Number(fila.dias_sin_fotos),
      contadores: {
        fotos: Number(fila.fotos_pendientes),
        comentarios: Number(fila.comentarios_pendientes),
        preguntas,
        propuestas: 0,
      },
      puntos,
      grupoAdvertencia: grupo,
    };
  }
  async colaFotos(municipalidadId: string, obraId: string): Promise<readonly ElementoColaFotos[]> {
    const { data, error } = await this.#cliente
      .from('v_panel_cola_fotos')
      .select(
        'id,punto_id,punto_nombre,capturada_en,captura_manual,ubicacion_imprecisa,corregida_en_servidor,objeto,cuarentena_max_dias,aviso_por_vencer_dias,vence_en,por_vencer',
      )
      .eq('municipalidad_id', municipalidadId)
      .eq('obra_id', obraId);
    if (error) throw new ErrorDatos('cola de fotos', error.code);
    return (
      (data ?? []) as {
        id: string;
        punto_id: string;
        punto_nombre: string | null;
        capturada_en: string;
        captura_manual: boolean;
        ubicacion_imprecisa: boolean;
        corregida_en_servidor: boolean;
        objeto: string;
        cuarentena_max_dias: number;
        aviso_por_vencer_dias: number;
        vence_en?: string | null;
        por_vencer?: boolean | null;
      }[]
    ).map((f) => ({
      id: f.id,
      puntoId: f.punto_id,
      ...(f.punto_nombre && { puntoNombre: f.punto_nombre }),
      capturadaEn: new Date(f.capturada_en),
      capturaManual: Boolean(f.captura_manual),
      ubicacionImprecisa: Boolean(f.ubicacion_imprecisa),
      corregidaEnServidor: Boolean(f.corregida_en_servidor),
      objeto: f.objeto,
      cuarentenaMaxDias: Number(f.cuarentena_max_dias),
      avisoPorVencerDias: Number(f.aviso_por_vencer_dias),
      ...(f.vence_en && { venceEn: new Date(f.vence_en) }),
      ...(typeof f.por_vencer === 'boolean' && { porVencer: f.por_vencer }),
    }));
  }
  async capturaParaModerar(
    municipalidadId: string,
    capturaId: string,
  ): Promise<CapturaParaModerar | null> {
    const { data: f, error } = await this.#cliente
      .from('v_panel_captura')
      .select('id,obra_id,municipalidad_id,punto_id,estado,objeto,revisada_en,nota_rechazo_max')
      .eq('municipalidad_id', municipalidadId)
      .eq('id', capturaId)
      .maybeSingle<{
        id: string;
        obra_id: string;
        municipalidad_id: string;
        punto_id: string;
        estado: CapturaParaModerar['estado'];
        objeto: string;
        revisada_en: string | null;
        nota_rechazo_max: number;
      }>();
    if (error) throw new ErrorDatos('captura para moderar', error.code);
    if (!f) return null;
    return {
      id: f.id,
      obraId: f.obra_id,
      municipalidadId: f.municipalidad_id,
      puntoId: f.punto_id,
      estado: f.estado,
      objeto: f.objeto,
      revisadaEn: f.revisada_en ? new Date(f.revisada_en) : null,
      notaRechazoMax: Number(f.nota_rechazo_max),
    };
  }
  async aprobarCaptura(
    actor: ActorPanel,
    capturaId: string,
    datos: { readonly objeto: string; readonly moderadaEn: Date },
  ): Promise<boolean> {
    const { data, error } = await this.#clienteActor(actor)
      .from('capturas')
      .update({
        estado: 'aprobada',
        objeto: datos.objeto,
        moderada_por: actor.funcionarioId,
        moderada_en: datos.moderadaEn.toISOString(),
      })
      .eq('id', capturaId)
      .eq('estado', 'revisada')
      .select('id');
    if (error) throw new ErrorDatos('aprobación de captura', error.code);
    return Array.isArray(data) && data.length === 1;
  }
  async retirarCaptura(
    _actor: ActorPanel,
    capturaId: string,
    datos: { readonly motivo: string; readonly municipalidadId: string },
  ): Promise<boolean> {
    // Como service_role: la política de la moderación solo deja actualizar capturas `revisada`.
    const propia = await this.#cliente
      .from('v_panel_capturas_aprobadas')
      .select('id')
      .eq('id', capturaId)
      .eq('municipalidad_id', datos.municipalidadId)
      .maybeSingle<{ id: string }>();
    if (propia.error) throw new ErrorDatos('la foto por retirar', propia.error.code);
    if (!propia.data) return false;
    const { data, error } = await this.#cliente
      .from('capturas')
      .update({ estado: 'retirada', nota_interna: datos.motivo })
      .eq('id', capturaId)
      .eq('estado', 'aprobada')
      .select('id');
    if (error) throw new ErrorDatos('el retiro de la foto', error.code);
    return Array.isArray(data) && data.length === 1;
  }
  async rechazarCaptura(
    actor: ActorPanel,
    capturaId: string,
    datos: {
      readonly motivo: string;
      readonly notaInterna: string | null;
      readonly moderadaEn: Date;
    },
  ): Promise<boolean> {
    const { data, error } = await this.#clienteActor(actor)
      .from('capturas')
      .update({
        estado: 'rechazada',
        motivo_rechazo: datos.motivo,
        nota_interna: datos.notaInterna,
        moderada_por: actor.funcionarioId,
        moderada_en: datos.moderadaEn.toISOString(),
      })
      .eq('id', capturaId)
      .eq('estado', 'revisada')
      .select('id');
    if (error) throw new ErrorDatos('rechazo de captura', error.code);
    return Array.isArray(data) && data.length === 1;
  }
  async comentariosPendientes(
    municipalidadId: string,
    obraId: string,
  ): Promise<readonly ComentarioPendiente[]> {
    const { data: obra, error: errObra } = await this.#cliente
      .from('v_panel_obras')
      .select('id')
      .eq('municipalidad_id', municipalidadId)
      .eq('id', obraId)
      .maybeSingle<{ id: string }>();
    if (errObra) throw new ErrorDatos('obra de comentarios', errObra.code);
    if (!obra) return [];
    const { data, error } = await this.#cliente
      .from('opiniones')
      .select('id,punto_id,semana,calificacion,comentario,comentario_tuvo_ocultamiento,creada_en')
      .eq('obra_id', obraId)
      .eq('estado_comentario', 'pendiente')
      .not('comentario', 'is', null)
      .order('creada_en', { ascending: true });
    if (error) throw new ErrorDatos('comentarios pendientes', error.code);
    const lista = (data ?? []) as {
      id: string;
      punto_id: string;
      semana: string;
      calificacion: Calificacion;
      comentario: string;
      comentario_tuvo_ocultamiento: boolean;
      creada_en: string;
    }[];
    if (lista.length === 0) return [];
    const { data: puntosData, error: errPuntos } = await this.#cliente
      .from('v_panel_puntos_obra')
      .select('id,nombre')
      .eq('municipalidad_id', municipalidadId)
      .eq('obra_id', obraId);
    if (errPuntos) throw new ErrorDatos('puntos de comentarios', errPuntos.code);
    const nombres = new Map(
      ((puntosData ?? []) as { id: string; nombre: string }[]).map((p) => [p.id, p.nombre]),
    );
    return lista.map((f) => {
      const puntoNombre = nombres.get(f.punto_id);
      return {
        id: f.id,
        puntoId: f.punto_id,
        ...(puntoNombre && { puntoNombre }),
        semana: f.semana,
        calificacion: f.calificacion,
        comentario: f.comentario,
        comentarioTuvoOcultamiento: Boolean(f.comentario_tuvo_ocultamiento),
        creadaEn: new Date(f.creada_en),
      };
    });
  }
  async comentarioParaModerar(
    municipalidadId: string,
    opinionId: string,
  ): Promise<ComentarioParaModerar | null> {
    const { data: f, error } = await this.#cliente
      .from('opiniones')
      .select('id,obra_id,estado_comentario')
      .eq('id', opinionId)
      .not('comentario', 'is', null)
      .maybeSingle<{
        id: string;
        obra_id: string;
        estado_comentario: EstadoComentario | null;
      }>();
    if (error) throw new ErrorDatos('comentario para moderar', error.code);
    if (!f) return null;
    const { data: obra, error: errObra } = await this.#cliente
      .from('v_panel_obras')
      .select('id')
      .eq('municipalidad_id', municipalidadId)
      .eq('id', f.obra_id)
      .maybeSingle<{ id: string }>();
    if (errObra) throw new ErrorDatos('obra del comentario', errObra.code);
    if (!obra) return null;
    return {
      id: f.id,
      obraId: f.obra_id,
      municipalidadId,
      estadoComentario: f.estado_comentario,
    };
  }
  async decidirComentario(
    actor: ActorPanel,
    opinionId: string,
    decision: 'aprobado' | 'rechazado',
  ): Promise<boolean> {
    const { data, error } = await this.#clienteActor(actor)
      .from('opiniones')
      .update({ estado_comentario: decision })
      .eq('id', opinionId)
      .eq('estado_comentario', 'pendiente')
      .select('id');
    if (error) throw new ErrorDatos('decisión de comentario', error.code);
    return Array.isArray(data) && data.length === 1;
  }
  async grupoParaDecidir(
    municipalidadId: string,
    grupoId: string,
  ): Promise<GrupoParaDecidir | null> {
    const { data: f, error } = await this.#cliente
      .from('v_panel_grupo')
      .select('id,obra_id,municipalidad_id,estado')
      .eq('municipalidad_id', municipalidadId)
      .eq('id', grupoId)
      .maybeSingle<{
        id: string;
        obra_id: string;
        municipalidad_id: string;
        estado: EstadoGrupo;
      }>();
    if (error) throw new ErrorDatos('grupo para decidir', error.code);
    if (!f) return null;
    return {
      id: f.id,
      obraId: f.obra_id,
      municipalidadId: f.municipalidad_id,
      estado: f.estado,
    };
  }
  async decidirGrupo(
    actor: ActorPanel,
    grupoId: string,
    datos: { readonly decision: 'reintegrado' | 'mantenido_fuera'; readonly decididoEn: Date },
  ): Promise<boolean> {
    const { data, error } = await this.#clienteActor(actor)
      .from('grupos_sospechosos')
      .update({
        estado: datos.decision,
        decidido_por: actor.funcionarioId,
        decidido_en: datos.decididoEn.toISOString(),
      })
      .eq('id', grupoId)
      .eq('estado', 'separado')
      .select('id');
    if (error) throw new ErrorDatos('decisión de grupo', error.code);
    return Array.isArray(data) && data.length === 1;
  }
  async anonimizarAuditoria(ahora: Date): Promise<number> {
    const { data, error } = await this.#cliente.rpc('anonimizar_auditoria', {
      p_ahora: ahora.toISOString(),
    });
    if (error) throw new ErrorDatos('anonimización de auditoría', error.code);
    return typeof data === 'number' ? data : 0;
  }
  async auditoria(
    municipalidadId: string,
    filtros: FiltrosAuditoria,
  ): Promise<readonly EntradaAuditoria[]> {
    let consulta = this.#cliente
      .from('v_panel_auditoria')
      .select(
        'id,persona_id,persona_nombre,accion,elemento_tipo,elemento_id,motivo,nota_interna,creada_en',
      )
      .eq('municipalidad_id', municipalidadId)
      .order('creada_en', { ascending: false })
      .limit(200);
    if (filtros.obraId) consulta = consulta.eq('obra_id', filtros.obraId);
    if (filtros.personaId) consulta = consulta.eq('persona_id', filtros.personaId);
    if (filtros.accion) consulta = consulta.eq('accion', filtros.accion);
    const { data, error } = await consulta;
    if (error) throw new ErrorDatos('auditoría del panel', error.code);
    return (
      (data ?? []) as {
        id: string;
        persona_id: string | null;
        persona_nombre: string | null;
        accion: string;
        elemento_tipo: EntradaAuditoria['elementoTipo'];
        elemento_id: string | null;
        motivo: string | null;
        nota_interna: string | null;
        creada_en: string;
      }[]
    ).map((f) => ({
      id: f.id,
      personaId: f.persona_id,
      personaNombre: f.persona_nombre,
      accion: f.accion,
      elementoTipo: f.elemento_tipo,
      elementoId: f.elemento_id,
      motivo: f.motivo,
      notaInterna: f.nota_interna,
      creadaEn: new Date(f.creada_en),
    }));
  }
  async funcionarios(municipalidadId: string): Promise<readonly FuncionarioPanel[]> {
    const { data, error } = await this.#cliente
      .from('v_panel_funcionarios')
      .select(
        'id,correo,nombre,estado,es_cuenta_demostracion,es_funcionario_prueba,creado_en,rol,asignado_en',
      )
      .eq('municipalidad_id', municipalidadId)
      .order('creado_en', { ascending: true });
    if (error) throw new ErrorDatos('funcionarios del panel', error.code);
    return (
      (data ?? []) as {
        id: string;
        correo: string;
        nombre: string;
        estado: FuncionarioPanel['estado'];
        es_cuenta_demostracion: boolean;
        es_funcionario_prueba: boolean;
        creado_en: string;
        rol: FuncionarioPanel['rol'];
        asignado_en: string | null;
      }[]
    ).map((f) => ({
      id: f.id,
      correo: f.correo,
      nombre: f.nombre,
      estado: f.estado,
      rol: f.rol,
      cuentaDemo: Boolean(f.es_cuenta_demostracion),
      funcionarioPrueba: Boolean(f.es_funcionario_prueba),
      creadoEn: new Date(f.creado_en),
      asignadoEn: f.asignado_en ? new Date(f.asignado_en) : null,
    }));
  }
  async crearFuncionario(datos: NuevoFuncionario): Promise<FuncionarioPanel> {
    const { error: errFunc } = await this.#cliente.from('funcionarios').insert({
      id: datos.id,
      municipalidad_id: datos.municipalidadId,
      correo: datos.correo,
      nombre: datos.nombre,
      estado: 'invitado',
      creado_en: datos.asignadoEn.toISOString(),
    });
    if (errFunc) throw new ErrorDatos('alta de funcionario', errFunc.code);
    const { error: errRol } = await this.#cliente.from('roles_funcionario').insert({
      funcionario_id: datos.id,
      municipalidad_id: datos.municipalidadId,
      rol: datos.rol,
      asignado_por: datos.asignadoPor,
      asignado_en: datos.asignadoEn.toISOString(),
    });
    if (errRol) throw new ErrorDatos('rol de funcionario', errRol.code);
    return {
      id: datos.id,
      correo: datos.correo,
      nombre: datos.nombre,
      estado: 'invitado',
      rol: datos.rol,
      cuentaDemo: false,
      funcionarioPrueba: false,
      creadoEn: datos.asignadoEn,
      asignadoEn: datos.asignadoEn,
    };
  }
  async cambiarRol(
    municipalidadId: string,
    funcionarioId: string,
    datos: CambioRol,
  ): Promise<boolean> {
    const { data, error } = await this.#cliente
      .from('roles_funcionario')
      .update({
        rol: datos.rol,
        asignado_por: datos.asignadoPor,
        asignado_en: datos.asignadoEn.toISOString(),
      })
      .eq('municipalidad_id', municipalidadId)
      .eq('funcionario_id', funcionarioId)
      .select('funcionario_id');
    if (error) throw new ErrorDatos('cambio de rol', error.code);
    return Array.isArray(data) && data.length === 1;
  }
  async darDeBajaFuncionario(municipalidadId: string, funcionarioId: string): Promise<boolean> {
    const { data, error } = await this.#cliente
      .from('funcionarios')
      .update({ estado: 'de_baja' })
      .eq('municipalidad_id', municipalidadId)
      .eq('id', funcionarioId)
      .neq('estado', 'de_baja')
      .select('id');
    if (error) throw new ErrorDatos('baja de funcionario', error.code);
    return Array.isArray(data) && data.length === 1;
  }
  async respuestas(
    municipalidadId: string,
    obraId: string,
    soloPublicadas: boolean,
  ): Promise<readonly RespuestaPanelDatos[]> {
    let consulta = this.#cliente
      .from('v_panel_respuestas')
      .select(COLUMNAS_RESPUESTA)
      .eq('municipalidad_id', municipalidadId)
      .eq('obra_id', obraId)
      .order('creada_en', { ascending: false });
    if (soloPublicadas) consulta = consulta.eq('estado', 'publicada');
    const { data, error } = await consulta;
    if (error) throw new ErrorDatos('respuestas del panel', error.code);
    return ((data ?? []) as unknown as FilaRespuesta[]).map(respuestaDesdeFila);
  }
  async respuesta(municipalidadId: string, respuestaId: string) {
    const { data, error } = await this.#cliente
      .from('v_panel_respuestas')
      .select(COLUMNAS_RESPUESTA)
      .eq('municipalidad_id', municipalidadId)
      .eq('id', respuestaId)
      .maybeSingle<FilaRespuesta>();
    if (error) throw new ErrorDatos('respuesta del panel', error.code);
    return data ? respuestaDesdeFila(data) : null;
  }
  async crearRespuesta(actor: ActorPanel, nueva: NuevaRespuestaPanel) {
    const { error } = await this.#clienteActor(actor).from('respuestas').insert({
      id: nueva.id,
      obra_id: nueva.obraId,
      texto_es: nueva.textoEs,
      cita_opinion_id: nueva.citaOpinionId,
      cita_fragmento: nueva.citaFragmento,
      captura_id: nueva.capturaId,
      creada_por: nueva.creadaPor,
      creada_en: nueva.creadaEn.toISOString(),
    });
    if (error) throw new ErrorDatos('borrador de respuesta', error.code);
    const { data, error: errLectura } = await this.#cliente
      .from('v_panel_respuestas')
      .select(COLUMNAS_RESPUESTA)
      .eq('id', nueva.id)
      .maybeSingle<FilaRespuesta>();
    if (errLectura) throw new ErrorDatos('borrador de respuesta', errLectura.code);
    if (!data) throw new ErrorDatos('borrador de respuesta', 'PGRST116');
    return respuestaDesdeFila(data);
  }
  async actualizarRespuesta(
    actor: ActorPanel,
    respuestaId: string,
    cambios: CambiosRespuestaPanel,
    estadosEsperados: readonly EstadoRespuestaPanel[],
  ): Promise<boolean> {
    const { data, error } = await this.#clienteActor(actor)
      .from('respuestas')
      .update(columnasDeCambios(cambios))
      .eq('id', respuestaId)
      .in('estado', [...estadosEsperados])
      .select('id');
    if (error) throw new ErrorDatos('edición de respuesta', error.code);
    return Array.isArray(data) && data.length === 1;
  }
  async publicarRespuesta(
    actor: ActorPanel,
    respuestaId: string,
    datos: PublicacionRespuesta,
  ): Promise<boolean> {
    const { data, error } = await this.#clienteActor(actor).rpc('publicar_respuesta', {
      p_id: respuestaId,
      p_publicada_en: datos.publicadaEn.toISOString(),
      p_aprobar_ingles_por: datos.aprobarInglesPor ?? null,
      p_municipalidad_id: datos.municipalidadId,
      p_clave: datos.claveIdempotencia,
      p_cuerpo: datos.cuerpoEvento,
    });
    if (error) throw new ErrorDatos('publicación de respuesta', error.code);
    return data === true;
  }
  async retirarRespuesta(
    actor: ActorPanel,
    respuestaId: string,
    datos: { readonly motivo: string; readonly retiradaEn: Date },
  ): Promise<boolean> {
    const { data, error } = await this.#clienteActor(actor)
      .from('respuestas')
      .update({
        estado: 'retirada',
        retirada_en: datos.retiradaEn.toISOString(),
        motivo_retiro: datos.motivo,
      })
      .eq('id', respuestaId)
      .eq('estado', 'publicada')
      .select('id');
    if (error) throw new ErrorDatos('retiro de respuesta', error.code);
    return Array.isArray(data) && data.length === 1;
  }
  async comentariosAprobados(
    municipalidadId: string,
    obraId: string,
  ): Promise<readonly ComentarioAprobadoPanel[]> {
    const { data: obra, error: errObra } = await this.#cliente
      .from('v_panel_obras')
      .select('id')
      .eq('municipalidad_id', municipalidadId)
      .eq('id', obraId)
      .maybeSingle<{ id: string }>();
    if (errObra) throw new ErrorDatos('obra de comentarios aprobados', errObra.code);
    if (!obra) return [];
    const { data, error } = await this.#cliente
      .from('opiniones')
      .select('id,comentario')
      .eq('obra_id', obraId)
      .eq('estado_comentario', 'aprobado')
      .not('comentario', 'is', null)
      .order('creada_en', { ascending: false });
    if (error) throw new ErrorDatos('comentarios aprobados', error.code);
    return ((data ?? []) as { id: string; comentario: string }[]).map((f) => ({
      id: f.id,
      comentario: f.comentario,
    }));
  }
  async capturasAprobadas(
    municipalidadId: string,
    obraId: string,
  ): Promise<readonly CapturaAprobadaPanel[]> {
    const { data, error } = await this.#cliente
      .from('v_panel_capturas_aprobadas')
      .select('id,punto_nombre')
      .eq('municipalidad_id', municipalidadId)
      .eq('obra_id', obraId);
    if (error) throw new ErrorDatos('capturas aprobadas', error.code);
    return ((data ?? []) as { id: string; punto_nombre: string | null }[]).map((f) => ({
      id: f.id,
      ...(f.punto_nombre && { puntoNombre: f.punto_nombre }),
    }));
  }
  async publicarEnIngles(municipalidadId: string): Promise<boolean> {
    const { data, error } = await this.#cliente
      .from('municipalidades')
      .select('publicar_en_ingles')
      .eq('id', municipalidadId)
      .maybeSingle<{ publicar_en_ingles: boolean }>();
    if (error) throw new ErrorDatos('publicación en inglés', error.code);
    return data?.publicar_en_ingles === true;
  }
  async fijarPublicarEnIngles(municipalidadId: string, valor: boolean): Promise<void> {
    const { error } = await this.#cliente
      .from('municipalidades')
      .update({ publicar_en_ingles: valor })
      .eq('id', municipalidadId);
    if (error) throw new ErrorDatos('publicación en inglés', error.code);
  }
}

const COLUMNAS_RESPUESTA =
  'id,obra_id,municipalidad_id,obra_cui,texto_es,texto_en,texto_en_estado,texto_en_aprobada_por,' +
  'estado,editada,publicada_en,retirada_en,motivo_retiro,creada_por,cita_opinion_id,' +
  'cita_fragmento,captura_id,creada_en';

interface FilaRespuesta {
  id: string;
  obra_id: string;
  municipalidad_id: string;
  obra_cui: string;
  texto_es: string;
  texto_en: string | null;
  texto_en_estado: RespuestaPanelDatos['textoEnEstado'];
  texto_en_aprobada_por: string | null;
  estado: EstadoRespuestaPanel;
  editada: boolean;
  publicada_en: string | null;
  retirada_en: string | null;
  motivo_retiro: string | null;
  creada_por: string;
  cita_opinion_id: string | null;
  cita_fragmento: string | null;
  captura_id: string | null;
  creada_en: string;
}

function respuestaDesdeFila(f: FilaRespuesta): RespuestaPanelDatos {
  return {
    id: f.id,
    obraId: f.obra_id,
    municipalidadId: f.municipalidad_id,
    obraCui: f.obra_cui,
    textoEs: f.texto_es,
    textoEn: f.texto_en,
    textoEnEstado: f.texto_en_estado,
    textoEnAprobadaPor: f.texto_en_aprobada_por,
    estado: f.estado,
    editada: Boolean(f.editada),
    publicadaEn: f.publicada_en ? new Date(f.publicada_en) : null,
    retiradaEn: f.retirada_en ? new Date(f.retirada_en) : null,
    motivoRetiro: f.motivo_retiro,
    creadaPor: f.creada_por,
    citaOpinionId: f.cita_opinion_id,
    citaFragmento: f.cita_fragmento,
    capturaId: f.captura_id,
    creadaEn: new Date(f.creada_en),
  };
}

function columnasDeCambios(c: CambiosRespuestaPanel): Record<string, unknown> {
  return {
    ...(c.textoEs !== undefined && { texto_es: c.textoEs }),
    ...(c.textoEn !== undefined && { texto_en: c.textoEn }),
    ...(c.textoEnEstado !== undefined && { texto_en_estado: c.textoEnEstado }),
    ...(c.textoEnAprobadaPor !== undefined && { texto_en_aprobada_por: c.textoEnAprobadaPor }),
    ...(c.editada !== undefined && { editada: c.editada }),
    ...(c.citaOpinionId !== undefined && { cita_opinion_id: c.citaOpinionId }),
    ...(c.citaFragmento !== undefined && { cita_fragmento: c.citaFragmento }),
    ...(c.capturaId !== undefined && { captura_id: c.capturaId }),
  };
}

const COLUMNAS_PROPUESTA =
  'id,obra_id,municipalidad_id,estado,lat,lng,rumbo,rumbo_origen,inclinacion,motivo_vecino,capturada_en,objeto,foto_estado,duplicado_punto_id,duplicado_punto_nombre,duplicado_propuesta_id,area_revisar,area_no_cumple,motivo_rechazo,punto_id,ajustada,decidida_por,decidida_en,archivada_en,creada_en,atrasada_dias,nota_rechazo_max';

interface FilaPropuesta {
  id: string;
  obra_id: string;
  municipalidad_id: string;
  estado: PropuestaPanel['estado'];
  lat: string | number | null;
  lng: string | number | null;
  rumbo: number | null;
  rumbo_origen: 'brujula' | 'mapa';
  inclinacion: number | null;
  motivo_vecino: string | null;
  capturada_en: string;
  objeto: string | null;
  foto_estado: PropuestaPanel['fotoEstado'];
  duplicado_punto_id: string | null;
  duplicado_punto_nombre: string | null;
  duplicado_propuesta_id: string | null;
  area_revisar: boolean;
  area_no_cumple: 'dentro' | 'lejos' | null;
  motivo_rechazo: string | null;
  punto_id: string | null;
  ajustada: boolean;
  decidida_por: string | null;
  decidida_en: string | null;
  archivada_en: string | null;
  creada_en: string;
  atrasada_dias: number;
  nota_rechazo_max: number;
}

function aPropuesta(f: FilaPropuesta): PropuestaPanel {
  return {
    id: f.id,
    obraId: f.obra_id,
    municipalidadId: f.municipalidad_id,
    estado: f.estado,
    lat: f.lat === null ? null : Number(f.lat),
    lng: f.lng === null ? null : Number(f.lng),
    rumbo: f.rumbo,
    rumboOrigen: f.rumbo_origen,
    inclinacion: f.inclinacion,
    motivoVecino: f.motivo_vecino,
    capturadaEn: new Date(f.capturada_en),
    objeto: f.objeto,
    fotoEstado: f.foto_estado,
    duplicadoPuntoId: f.duplicado_punto_id,
    duplicadoPuntoNombre: f.duplicado_punto_nombre,
    duplicadoPropuestaId: f.duplicado_propuesta_id,
    areaRevisar: Boolean(f.area_revisar),
    areaNoCumple: f.area_no_cumple,
    motivoRechazo: f.motivo_rechazo,
    puntoId: f.punto_id,
    ajustada: Boolean(f.ajustada),
    decididaPor: f.decidida_por,
    decididaEn: f.decidida_en ? new Date(f.decidida_en) : null,
    archivadaEn: f.archivada_en ? new Date(f.archivada_en) : null,
    creadaEn: new Date(f.creada_en),
    atrasadaDias: Number(f.atrasada_dias),
    notaRechazoMax: Number(f.nota_rechazo_max),
  };
}

const CHECK_VIOLATION = '23514';

/**
 * Propuestas, puntos y máximo sobre la Data API de Amplify (005). Las decisiones, los puntos y el
 * máximo van con la credencial del funcionario (D-64); la cola, el cupo y la consulta por código,
 * como servicio. Los disparadores de la base hacen cumplir el máximo y las transiciones.
 */
export class RepositorioPropuestasAmplify implements RepositorioPropuestasPanel {
  readonly #cliente: ClienteServicio;
  readonly #opciones: OpcionesBackendAmplify;
  constructor(opciones: OpcionesBackendAmplify) {
    this.#opciones = opciones;
    this.#cliente = crearClienteServicio(opciones);
  }
  #clienteActor(actor: ActorPanel) {
    const clave = this.#opciones.clavePublicable;
    if (!clave || !actor.credencial) {
      throw new ErrorDatos('credencial del funcionario', '401');
    }
    const token = actor.credencial;
    return createClient(this.#opciones.urlBackend, clave, {
      webTokenProvider: () => token,
      ...(this.#opciones.fetch && { global: { fetch: this.#opciones.fetch } }),
    });
  }
  async colaPropuestas(municipalidadId: string, obraId: string) {
    const { data, error } = await this.#cliente
      .from('v_panel_propuestas')
      .select(COLUMNAS_PROPUESTA)
      .eq('municipalidad_id', municipalidadId)
      .eq('obra_id', obraId)
      .eq('estado', 'en_revision')
      .order('creada_en', { ascending: true });
    if (error) throw new ErrorDatos('cola de propuestas', error.code);
    return ((data ?? []) as unknown as FilaPropuesta[]).map(aPropuesta);
  }
  async propuestaParaDecidir(municipalidadId: string, propuestaId: string) {
    const { data, error } = await this.#cliente
      .from('v_panel_propuestas')
      .select(COLUMNAS_PROPUESTA)
      .eq('municipalidad_id', municipalidadId)
      .eq('id', propuestaId)
      .maybeSingle<FilaPropuesta>();
    if (error) throw new ErrorDatos('propuesta', error.code);
    return data ? aPropuesta(data) : null;
  }
  async contextoObra(municipalidadId: string, obraId: string) {
    const { data: obra, error } = await this.#cliente
      .from('obras')
      .select('area')
      .eq('id', obraId)
      .eq('municipalidad_id', municipalidadId)
      .maybeSingle<{ area: unknown }>();
    if (error) throw new ErrorDatos('obra', error.code);
    if (!obra) return null;
    const { data: distancia, error: errDist } = await this.#cliente.rpc('parametro_vigente', {
      p_clave: 'propuesta.distancia_max_m',
      p_municipalidad: municipalidadId,
      p_obra: obraId,
    });
    if (errDist) throw new ErrorDatos('distancia máxima', errDist.code);
    const { data: puntos, error: errPuntos } = await this.#cliente
      .from('puntos_foto')
      .select('id,codigo,nombre_publico,lat,lng,rumbo_ref,estado')
      .eq('obra_id', obraId)
      .order('codigo', { ascending: true });
    if (errPuntos) throw new ErrorDatos('puntos de la obra', errPuntos.code);
    return {
      area: obra.area ?? null,
      distanciaMaxM: Number(distancia),
      puntos: (
        (puntos ?? []) as unknown as {
          id: string;
          codigo: string;
          nombre_publico: string;
          lat: string | number;
          lng: string | number;
          rumbo_ref: number;
          estado: 'activo' | 'inactivo';
        }[]
      ).map((f) => ({
        id: f.id,
        codigo: f.codigo,
        nombrePublico: f.nombre_publico,
        lat: Number(f.lat),
        lng: Number(f.lng),
        rumbo: f.rumbo_ref,
        estado: f.estado,
      })),
    };
  }
  async crearCapturaDePropuesta(actor: ActorPanel, c: CapturaDePropuesta): Promise<void> {
    const { error } = await this.#clienteActor(actor).from('capturas').insert({
      id: c.id,
      punto_id: c.puntoId,
      propuesta_id: c.propuestaId,
      origen: 'propuesta',
      estado: 'revisada',
      capturada_en: c.capturadaEn.toISOString(),
      enviada_en: c.enviadaEn.toISOString(),
      revisada_en: c.revisadaEn.toISOString(),
      modo_guia: 'sin_silueta',
      objeto: c.objeto,
    });
    if (error) throw new ErrorDatos('captura de la propuesta', error.code);
  }
  async fijarAreaNoCumple(propuestaId: string, valor: 'dentro' | 'lejos' | null): Promise<void> {
    const { error } = await this.#cliente
      .from('propuestas_punto')
      .update({ area_no_cumple: valor, area_revisar: false })
      .eq('id', propuestaId);
    if (error) throw new ErrorDatos('el área de la propuesta', error.code);
  }
  async crearPunto(actor: ActorPanel, punto: NuevoPuntoDePropuesta): Promise<ResultadoAltaPunto> {
    const { error } = await this.#clienteActor(actor).from('puntos_foto').insert({
      id: punto.id,
      obra_id: punto.obraId,
      codigo: punto.codigo,
      nombre_publico: punto.nombrePublico,
      lat: punto.lat,
      lng: punto.lng,
      radio_m: punto.radioM,
      rumbo_ref: punto.rumboRef,
      inclinacion_ref: punto.inclinacionRef,
      estado: 'activo',
    });
    if (!error) return 'creado';
    if (error.code === CHECK_VIOLATION) return 'obra_en_maximo';
    throw new ErrorDatos('alta de punto', error.code);
  }
  async decidirPropuesta(actor: ActorPanel, propuestaId: string, d: DecisionPropuesta) {
    const { data, error } = await this.#clienteActor(actor)
      .from('propuestas_punto')
      .update({
        estado: d.estado,
        punto_id: d.puntoId ?? null,
        ajustada: d.estado === 'ajustada',
        ...(d.ajuste && { lat: d.ajuste.lat, lng: d.ajuste.lng, rumbo: d.ajuste.rumbo }),
        motivo_rechazo: d.motivoRechazo ?? null,
        nota_interna: d.notaInterna ?? null,
        decidida_por: actor.funcionarioId,
        decidida_en: d.decididaEn.toISOString(),
      })
      .eq('id', propuestaId)
      .eq('estado', 'en_revision')
      .select('id');
    if (error) throw new ErrorDatos('decisión de propuesta', error.code);
    return Array.isArray(data) && data.length === 1;
  }
  async cambiarEstadoPunto(
    actor: ActorPanel,
    puntoId: string,
    estado: 'activo' | 'inactivo',
  ): Promise<ResultadoEstadoPunto> {
    const { data, error } = await this.#clienteActor(actor)
      .from('puntos_foto')
      .update({ estado })
      .eq('id', puntoId)
      .select('id');
    if (error) {
      if (error.code === CHECK_VIOLATION) return 'obra_en_maximo';
      throw new ErrorDatos('estado del punto', error.code);
    }
    return Array.isArray(data) && data.length === 1 ? 'ok' : 'no_encontrado';
  }
  async maximoPuntos(municipalidadId: string, obraId: string): Promise<MaximoPuntos | null> {
    const { data: obra, error: errObra } = await this.#cliente
      .from('v_panel_obras')
      .select('id')
      .eq('municipalidad_id', municipalidadId)
      .eq('id', obraId)
      .maybeSingle();
    if (errObra) throw new ErrorDatos('obra', errObra.code);
    if (!obra) return null;
    const { data: maximo, error: errMax } = await this.#cliente.rpc('parametro_vigente', {
      p_clave: 'obra.puntos_max_activos',
      p_municipalidad: municipalidadId,
      p_obra: obraId,
    });
    if (errMax) throw new ErrorDatos('máximo de puntos', errMax.code);
    const { data: activos, error: errAct } = await this.#cliente
      .from('puntos_foto')
      .select('id')
      .eq('obra_id', obraId)
      .eq('estado', 'activo');
    if (errAct) throw new ErrorDatos('puntos activos', errAct.code);
    return { maximo: Number(maximo), activos: (activos ?? []).length };
  }
  async cambiarMaximoPuntos(
    actor: ActorPanel,
    municipalidadId: string,
    obraId: string,
    valor: number,
  ): Promise<ResultadoCambioMaximo> {
    const { error } = await this.#clienteActor(actor).from('valores_parametro').upsert(
      {
        nivel: 'obra',
        municipalidad_id: municipalidadId,
        obra_id: obraId,
        clave: 'obra.puntos_max_activos',
        valor,
        cambiado_por: actor.funcionarioId,
        cambiado_en: new Date().toISOString(),
      },
      { onConflict: 'nivel,obra_id,clave' },
    );
    if (!error) return 'ok';
    if (error.code !== CHECK_VIOLATION) throw new ErrorDatos('máximo de puntos', error.code);
    return String(error.message ?? '').includes('menor que los puntos activos')
      ? 'maximo_bajo_activos'
      : 'fuera_de_rango';
  }
  async cupoPropuestaUsado(idAnonimoSemana: string): Promise<boolean> {
    const { data, error } = await this.#cliente
      .from('cupos_propuesta')
      .select('id_anonimo_semana')
      .eq('id_anonimo_semana', idAnonimoSemana);
    if (error) throw new ErrorDatos('cupo de propuesta', error.code);
    return (data ?? []).length > 0;
  }
  async estadoPropuestasPorCodigo(
    codigosHash: readonly string[],
  ): Promise<readonly EstadoPropuestaPorCodigo[]> {
    const pedidos = codigosHash.slice(0, 20);
    if (pedidos.length === 0) return [];
    const { data, error } = await this.#cliente
      .from('propuestas_punto')
      .select('codigo_hash,estado,motivo_rechazo,punto_id,archivada_en')
      .in('codigo_hash', pedidos);
    if (error) throw new ErrorDatos('estado por código', error.code);
    return (
      (data ?? []) as unknown as {
        codigo_hash: string;
        estado: EstadoPropuestaPorCodigo['estado'];
        motivo_rechazo: string | null;
        punto_id: string | null;
        archivada_en: string | null;
      }[]
    ).map((f) => ({
      codigoHash: f.codigo_hash,
      estado: f.estado,
      motivoRechazo: f.motivo_rechazo,
      puntoId: f.punto_id,
      archivada: f.archivada_en !== null,
    }));
  }
}

interface FilaReserva {
  id: string;
  obra_id: string;
  estado: PropuestaReservada['estado'];
  secreto_subida_hash: string | null;
  lat: number | string;
  lng: number | string;
  rumbo: number;
  capturada_en: string;
  objeto: string | null;
}

const COLUMNAS_RESERVA = 'id,obra_id,estado,secreto_subida_hash,lat,lng,rumbo,capturada_en,objeto';

function aReserva(f: FilaReserva): PropuestaReservada {
  return {
    id: f.id,
    obraId: f.obra_id,
    estado: f.estado,
    secretoSubidaHash: f.secreto_subida_hash,
    lat: Number(f.lat),
    lng: Number(f.lng),
    rumbo: f.rumbo,
    capturadaEn: new Date(f.capturada_en),
    objeto: f.objeto,
  };
}

/**
 * Lado público de las propuestas sobre el backend de Amplify (005 historias 1 y 2). Todo corre
 * como servicio (001 D-04); la confirmación es la función `confirmar_propuesta`, una sola
 * transacción (D-67).
 */
export class RepositorioPropuestasPublicoAmplify implements RepositorioPropuestas {
  readonly #cliente: ClienteServicio;
  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async #vigente(clave: string, municipalidadId: string, obraId: string): Promise<number> {
    const { data, error } = await this.#cliente.rpc('parametro_vigente', {
      p_clave: clave,
      p_municipalidad: municipalidadId,
      p_obra: obraId,
    });
    if (error) throw new ErrorDatos('valor vigente', error.code);
    return Number(data);
  }

  obraParaProponer(cui: string): Promise<ObraParaProponer | undefined> {
    return this.#obra('cui', cui);
  }

  obraParaProponerPorId(id: string): Promise<ObraParaProponer | undefined> {
    return this.#obra('id', id);
  }

  async descartarReserva(id: string): Promise<void> {
    const { error } = await this.#cliente
      .from('propuestas_punto')
      .delete()
      .eq('id', id)
      .eq('estado', 'reservada');
    // Un id que no es uuid no existe: no hay nada que descartar.
    if (error && error.code !== '22P02')
      throw new ErrorDatos('el descarte de la reserva', error.code);
  }

  async #obra(columna: 'cui' | 'id', valor: string): Promise<ObraParaProponer | undefined> {
    const { data, error } = await this.#cliente
      .from('obras')
      .select('id,municipalidad_id,estado,area')
      .eq(columna, valor)
      .maybeSingle<{
        id: string;
        municipalidad_id: string;
        estado: ObraParaProponer['estado'];
        area: unknown;
      }>();
    if (error) {
      if (error.code === '22P02') return undefined;
      throw new ErrorDatos('la obra', error.code);
    }
    if (!data) return undefined;
    const activos = await this.#cliente
      .from('puntos_foto')
      .select('id')
      .eq('obra_id', data.id)
      .eq('estado', 'activo');
    if (activos.error) throw new ErrorDatos('puntos activos', activos.error.code);
    return {
      id: data.id,
      municipalidadId: data.municipalidad_id,
      estado: data.estado,
      area: data.area ?? null,
      distanciaMaxM: await this.#vigente(
        'propuesta.distancia_max_m',
        data.municipalidad_id,
        data.id,
      ),
      puntosActivos: (activos.data ?? []).length,
      maximo: await this.#vigente('obra.puntos_max_activos', data.municipalidad_id, data.id),
    };
  }

  async cupoUsado(idAnonimoSemana: string): Promise<boolean> {
    const { data, error } = await this.#cliente
      .from('cupos_propuesta')
      .select('id_anonimo_semana')
      .eq('id_anonimo_semana', idAnonimoSemana);
    if (error) throw new ErrorDatos('cupo de propuesta', error.code);
    return (data ?? []).length > 0;
  }

  async reservar(p: NuevaPropuesta): Promise<PropuestaReservada> {
    const { data, error } = await this.#cliente
      .from('propuestas_punto')
      .insert({
        obra_id: p.obraId,
        codigo_hash: p.codigoHash,
        secreto_subida_hash: p.secretoSubidaHash,
        estado: 'reservada',
        lat: p.lat,
        lng: p.lng,
        rumbo: p.rumbo,
        rumbo_origen: p.rumboOrigen,
        inclinacion: p.inclinacion,
        motivo_vecino: p.motivo,
        capturada_en: p.capturadaEn.toISOString(),
        objeto: p.objeto,
        foto_estado: 'reservada',
      })
      .select(COLUMNAS_RESERVA)
      .single<FilaReserva>();
    if (error || !data) throw new ErrorDatos('la reserva de la propuesta', error?.code);
    return aReserva(data);
  }

  async obtener(id: string): Promise<PropuestaReservada | undefined> {
    const { data, error } = await this.#cliente
      .from('propuestas_punto')
      .select(COLUMNAS_RESERVA)
      .eq('id', id)
      .maybeSingle<FilaReserva>();
    if (error) {
      // Un id que no es uuid no existe; no es una falla del servicio.
      if (error.code === '22P02') return undefined;
      throw new ErrorDatos('la lectura de la propuesta', error.code);
    }
    return data ? aReserva(data) : undefined;
  }

  async candidatosDuplicado(obraId: string) {
    const puntos = await this.#cliente
      .from('puntos_foto')
      .select('id,lat,lng,rumbo_ref')
      .eq('obra_id', obraId)
      .eq('estado', 'activo');
    if (puntos.error) throw new ErrorDatos('puntos activos', puntos.error.code);
    const propuestas = await this.#cliente
      .from('propuestas_punto')
      .select('id,lat,lng,rumbo')
      .eq('obra_id', obraId)
      .eq('estado', 'en_revision');
    if (propuestas.error) throw new ErrorDatos('propuestas', propuestas.error.code);
    const aCandidato = (f: {
      id: string;
      lat: number | string | null;
      lng: number | string | null;
      rumbo: number | null;
    }): CandidatoDuplicado[] =>
      f.lat === null || f.lng === null || f.rumbo === null
        ? []
        : [{ id: f.id, lat: Number(f.lat), lng: Number(f.lng), rumbo: f.rumbo }];
    return {
      puntos: (
        (puntos.data ?? []) as unknown as {
          id: string;
          lat: number;
          lng: number;
          rumbo_ref: number;
        }[]
      ).flatMap((f) => aCandidato({ ...f, rumbo: f.rumbo_ref })),
      propuestas: (
        (propuestas.data ?? []) as unknown as {
          id: string;
          lat: number;
          lng: number;
          rumbo: number | null;
        }[]
      ).flatMap(aCandidato),
    };
  }

  async confirmar(
    id: string,
    cupo: { idAnonimoSemana: string; obraId: string; semana: string },
    marcas: readonly MarcaDePropuesta[],
  ): Promise<ResultadoConfirmacionPropuesta> {
    const { data, error } = await this.#cliente.rpc('confirmar_propuesta', {
      p_id: id,
      p_id_anonimo: cupo.idAnonimoSemana,
      p_obra: cupo.obraId,
      p_semana: cupo.semana,
      p_marcas: marcas.map((m) => ({
        id: m.id,
        tipo: m.marca?.tipo ?? null,
        ref: m.marca?.id ?? null,
      })),
    });
    if (error) throw new ErrorDatos('la confirmación de la propuesta', error.code);
    if (data === 'ok' || data === 'cupo_usado' || data === 'no_vigente') return data;
    throw new ErrorDatos('la confirmación de la propuesta', 'respuesta');
  }

  async pendientesRevision() {
    const { data, error } = await this.#cliente
      .from('propuestas_punto')
      .select('id,objeto')
      .eq('estado', 'en_revision')
      .eq('foto_estado', 'en_cuarentena')
      .order('creada_en', { ascending: true });
    if (error) throw new ErrorDatos('revisiones pendientes', error.code);
    return ((data ?? []) as unknown as { id: string; objeto: string | null }[]).flatMap((f) =>
      f.objeto ? [{ id: f.id, objeto: f.objeto }] : [],
    );
  }

  async guardarRevision(id: string, objeto: string): Promise<boolean> {
    const { data, error } = await this.#cliente
      .from('propuestas_punto')
      .update({ foto_estado: 'revisada', objeto })
      .eq('id', id)
      .eq('foto_estado', 'en_cuarentena')
      .select('id');
    if (error) throw new ErrorDatos('el guardado de la revisión', error.code);
    return (data ?? []).length === 1;
  }

  async vencerReservas(antesDe: Date): Promise<readonly string[]> {
    const { data, error } = await this.#cliente
      .from('propuestas_punto')
      .delete()
      .eq('estado', 'reservada')
      .lt('creada_en', antesDe.toISOString())
      .select('objeto');
    if (error) throw new ErrorDatos('el vencimiento de reservas', error.code);
    return ((data ?? []) as unknown as { objeto: string | null }[]).flatMap((f) =>
      f.objeto ? [f.objeto] : [],
    );
  }

  async borrarCuposAnteriores(semana: string): Promise<number> {
    const { data, error } = await this.#cliente
      .from('cupos_propuesta')
      .delete()
      .lt('semana', semana)
      .select('id_anonimo_semana');
    if (error) throw new ErrorDatos('el borrado de cupos', error.code);
    return (data ?? []).length;
  }

  async estadoPorCodigos(
    codigosHash: readonly string[],
  ): Promise<readonly EstadoPropuestaPorCodigo[]> {
    const pedidos = codigosHash.slice(0, 20);
    if (pedidos.length === 0) return [];
    const { data, error } = await this.#cliente
      .from('propuestas_punto')
      .select('codigo_hash,estado,motivo_rechazo,punto_id,archivada_en')
      .in('codigo_hash', pedidos);
    if (error) throw new ErrorDatos('estado por código', error.code);
    return (
      (data ?? []) as unknown as {
        codigo_hash: string;
        estado: EstadoPropuestaPorCodigo['estado'];
        motivo_rechazo: string | null;
        punto_id: string | null;
        archivada_en: string | null;
      }[]
    ).map((f) => ({
      codigoHash: f.codigo_hash,
      estado: f.estado,
      motivoRechazo: f.motivo_rechazo,
      puntoId: f.punto_id,
      archivada: f.archivada_en !== null,
    }));
  }

  async archivarDecididas(antesDe: Date, ahora: Date): Promise<number> {
    const { data, error } = await this.#cliente
      .from('propuestas_punto')
      .update({
        archivada_en: ahora.toISOString(),
        lat: null,
        lng: null,
        rumbo: null,
        inclinacion: null,
        motivo_vecino: null,
      })
      .in('estado', ['aprobada', 'ajustada', 'fusionada', 'rechazada'])
      .is('archivada_en', null)
      .lt('decidida_en', antesDe.toISOString())
      .select('id');
    if (error) throw new ErrorDatos('el archivo de propuestas', error.code);
    return (data ?? []).length;
  }

  async fotosPorVencer(antesDe: Date): Promise<readonly FotoPropuestaVencida[]> {
    const { data, error } = await this.#cliente
      .from('propuestas_punto')
      .select('id,obra_id,objeto')
      .eq('estado', 'en_revision')
      .in('foto_estado', ['en_cuarentena', 'revisada'])
      .not('objeto', 'is', null)
      .lt('capturada_en', antesDe.toISOString());
    if (error) throw new ErrorDatos('fotos de propuestas vencidas', error.code);
    const municipalidades = new Map<string, string>();
    const salida: FotoPropuestaVencida[] = [];
    for (const f of (data ?? []) as unknown as { id: string; obra_id: string; objeto: string }[]) {
      let muni = municipalidades.get(f.obra_id);
      if (!muni) {
        const o = await this.#cliente
          .from('obras')
          .select('municipalidad_id')
          .eq('id', f.obra_id)
          .maybeSingle<{ municipalidad_id: string }>();
        if (o.error) throw new ErrorDatos('la obra', o.error.code);
        if (!o.data) continue;
        muni = o.data.municipalidad_id;
        municipalidades.set(f.obra_id, muni);
      }
      salida.push({ id: f.id, obraId: f.obra_id, municipalidadId: muni, objeto: f.objeto });
    }
    return salida;
  }

  async marcarFotoVencida(id: string): Promise<void> {
    const { error } = await this.#cliente
      .from('propuestas_punto')
      .update({ foto_estado: 'vencida', objeto: null })
      .eq('id', id)
      .eq('estado', 'en_revision');
    if (error) throw new ErrorDatos('la foto vencida', error.code);
  }

  async areaPorRevisar(): Promise<readonly AreaPorRevisar[]> {
    const { data, error } = await this.#cliente
      .from('propuestas_punto')
      .select('id,obra_id,lat,lng')
      .eq('estado', 'en_revision')
      .eq('area_revisar', true);
    if (error) throw new ErrorDatos('propuestas por revisar', error.code);
    const obras = new Map<string, { area: unknown; distanciaMaxM: number }>();
    const resultado: AreaPorRevisar[] = [];
    for (const f of (data ?? []) as unknown as {
      id: string;
      obra_id: string;
      lat: number | string;
      lng: number | string;
    }[]) {
      let obra = obras.get(f.obra_id);
      if (!obra) {
        const o = await this.#cliente
          .from('obras')
          .select('municipalidad_id,area')
          .eq('id', f.obra_id)
          .maybeSingle<{ municipalidad_id: string; area: unknown }>();
        if (o.error) throw new ErrorDatos('la obra', o.error.code);
        if (!o.data) continue;
        obra = {
          area: o.data.area ?? null,
          distanciaMaxM: await this.#vigente(
            'propuesta.distancia_max_m',
            o.data.municipalidad_id,
            f.obra_id,
          ),
        };
        obras.set(f.obra_id, obra);
      }
      resultado.push({
        id: f.id,
        lat: Number(f.lat),
        lng: Number(f.lng),
        area: obra.area,
        distanciaMaxM: obra.distanciaMaxM,
      });
    }
    return resultado;
  }

  async fijarAreaNoCumple(id: string, valor: 'dentro' | 'lejos' | null): Promise<void> {
    const { error } = await this.#cliente
      .from('propuestas_punto')
      .update({ area_no_cumple: valor, area_revisar: false })
      .eq('id', id);
    if (error) throw new ErrorDatos('el área de la propuesta', error.code);
  }
}

// ---------------------------------------------------------------------------------------------
// Preguntas con código de caso (006). El mismo SQL que `adapters-local/src/postgrest.ts`.
// ---------------------------------------------------------------------------------------------

const CASO_CHECK = '23514';
const PERMISO_DENEGADO = '42501';
const UUID_CASO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface FilaCasoPanel {
  id: string;
  obra_id: string;
  municipalidad_id: string;
  obra_cui: string;
  obra_nombre: string;
  via: CasoPanel['via'];
  pregunta: string;
  idioma: CasoPanel['idioma'];
  marca: CasoPanel['marca'];
  barrera: CasoPanel['barrera'];
  requiere_persona: boolean;
  estado: CasoPanel['estado'];
  motivo_archivo: CasoPanel['motivoArchivo'];
  nota_interna: string | null;
  creado_en: string;
  ultima_actualizacion_en: string;
  ultima_respuesta_en: string | null;
  vencido: boolean;
  vence_en: string | null;
  tiene_ficha: boolean;
  prioridad: CasoPanel['prioridad'];
  ultimo_borrador: string | null;
  ultima_respuesta: string | null;
}

const COLUMNAS_CASO_PANEL =
  'id,obra_id,municipalidad_id,obra_cui,obra_nombre,via,pregunta,idioma,marca,barrera,requiere_persona,estado,motivo_archivo,nota_interna,creado_en,ultima_actualizacion_en,ultima_respuesta_en,vencido,prioridad,ultimo_borrador,ultima_respuesta,vence_en,tiene_ficha';

function aCasoPanel(f: FilaCasoPanel): CasoPanel {
  return {
    id: f.id,
    obraId: f.obra_id,
    municipalidadId: f.municipalidad_id,
    obraCui: f.obra_cui,
    obraNombre: f.obra_nombre,
    via: f.via,
    pregunta: f.pregunta,
    idioma: f.idioma,
    marca: f.marca,
    barrera: f.barrera,
    requierePersona: f.requiere_persona,
    estado: f.estado,
    motivoArchivo: f.motivo_archivo,
    notaInterna: f.nota_interna,
    creadoEn: new Date(f.creado_en),
    ultimaActualizacionEn: new Date(f.ultima_actualizacion_en),
    ultimaRespuestaEn: f.ultima_respuesta_en ? new Date(f.ultima_respuesta_en) : null,
    vencido: f.vencido,
    venceEn: f.vence_en ? new Date(f.vence_en) : null,
    tieneFicha: f.tiene_ficha,
    prioridad: f.prioridad,
    ultimoBorrador: f.ultimo_borrador,
    ultimaRespuesta: f.ultima_respuesta,
  };
}

interface FilaCanalCaso {
  id: string;
  tipo: CanalOficialCaso['tipo'];
  tema: CanalOficialCaso['tema'];
  nombre_es: string;
  nombre_en: string;
  telefono: string | null;
  enlace: string | null;
  orden: number;
  activo: boolean;
}
const COLUMNAS_CANAL_CASO = 'id,tipo,tema,nombre_es,nombre_en,telefono,enlace,orden,activo';
const aCanalCaso = (f: FilaCanalCaso): CanalOficialCaso => ({
  id: f.id,
  tipo: f.tipo,
  tema: f.tema,
  nombreEs: f.nombre_es,
  nombreEn: f.nombre_en,
  telefono: f.telefono,
  enlace: f.enlace,
  orden: Number(f.orden),
  activo: f.activo,
});

interface FilaPalabraCaso {
  id: string;
  termino: string;
  idioma: PalabraClaveCaso['idioma'];
  tipo: PalabraClaveCaso['tipo'];
}
const aPalabraCaso = (f: FilaPalabraCaso): PalabraClaveCaso => ({
  id: f.id,
  termino: f.termino,
  idioma: f.idioma,
  tipo: f.tipo,
});

interface FilaFichaObra {
  que_se_construye: string;
  ejecutor: string;
  monto: number | string;
  moneda: string;
  plazo_inicio: string;
  plazo_fin: string;
  avance_pct: number | string;
  fuente: string;
  datos_al: string;
}
const COLUMNAS_FICHA_OBRA =
  'que_se_construye,ejecutor,monto,moneda,plazo_inicio,plazo_fin,avance_pct,fuente,datos_al';
const aFichaObra = (f: FilaFichaObra): FichaObraCaso => ({
  queSeConstruye: f.que_se_construye,
  ejecutor: f.ejecutor,
  monto: Number(f.monto),
  moneda: f.moneda,
  plazoInicio: f.plazo_inicio,
  plazoFin: f.plazo_fin,
  avancePct: Number(f.avance_pct),
  fuente: f.fuente,
  datosAl: new Date(f.datos_al),
});

interface FilaFrecuente {
  id: string;
  obra_id: string;
  pregunta_es: string;
  respuesta_es: string;
  pregunta_en: string | null;
  respuesta_en: string | null;
  texto_en_estado: PreguntaFrecuentePanel['textoEnEstado'];
  texto_en_aprobado_por: string | null;
  estado: PreguntaFrecuentePanel['estado'];
  publicada_en: string;
}
const COLUMNAS_FRECUENTE =
  'id,obra_id,pregunta_es,respuesta_es,pregunta_en,respuesta_en,texto_en_estado,texto_en_aprobado_por,estado,publicada_en';
const aFrecuente = (f: FilaFrecuente): PreguntaFrecuentePanel => ({
  id: f.id,
  obraId: f.obra_id,
  preguntaEs: f.pregunta_es,
  respuestaEs: f.respuesta_es,
  preguntaEn: f.pregunta_en,
  respuestaEn: f.respuesta_en,
  textoEnEstado: f.texto_en_estado,
  textoEnAprobadoPor: f.texto_en_aprobado_por,
  estado: f.estado,
  publicadaEn: new Date(f.publicada_en),
});

function clienteDeActor(opciones: OpcionesBackendAmplify, actor: ActorCasos) {
  const clave = opciones.clavePublicable;
  if (!clave || !actor.credencial) throw new ErrorDatos('credencial del funcionario', '401');
  const token = actor.credencial;
  return createClient(opciones.urlBackend, clave, {
    webTokenProvider: () => token,
    ...(opciones.fetch && { global: { fetch: opciones.fetch } }),
  });
}

/** Lado público de los casos (006), como servicio: el vecino no tiene cuenta. */
export class RepositorioCasosAmplify implements RepositorioCasos {
  readonly #cliente: ClienteServicio;
  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async #vigente(clave: string, municipalidadId: string, obraId: string): Promise<number> {
    const { data, error } = await this.#cliente.rpc('parametro_vigente', {
      p_clave: clave,
      p_municipalidad: municipalidadId,
      p_obra: obraId,
    });
    if (error) throw new ErrorDatos('valor vigente', error.code);
    return Number(data);
  }

  async canalesActivos(municipalidadId: string): Promise<readonly CanalOficialCaso[]> {
    const { data, error } = await this.#cliente
      .from('canales_oficiales')
      .select(COLUMNAS_CANAL_CASO)
      .eq('municipalidad_id', municipalidadId)
      .eq('activo', true)
      .order('orden', { ascending: true });
    if (error) throw new ErrorDatos('los canales', error.code);
    return ((data ?? []) as unknown as FilaCanalCaso[]).map(aCanalCaso);
  }

  async obraParaCaso(cui: string): Promise<ObraParaCaso | undefined> {
    const { data: obra, error } = await this.#cliente
      .from('obras')
      .select('id,municipalidad_id,cui,nombre')
      .eq('cui', cui)
      .maybeSingle<{ id: string; municipalidad_id: string; cui: string; nombre: string }>();
    if (error) throw new ErrorDatos('la obra por CUI', error.code);
    if (!obra) return undefined;
    const ficha = await this.#cliente
      .from('fichas_obra')
      .select(COLUMNAS_FICHA_OBRA)
      .eq('obra_id', obra.id)
      .maybeSingle<FilaFichaObra>();
    if (ficha.error) throw new ErrorDatos('la ficha de la obra', ficha.error.code);
    const canales = await this.#cliente
      .from('canales_oficiales')
      .select(COLUMNAS_CANAL_CASO)
      .eq('municipalidad_id', obra.municipalidad_id)
      .eq('activo', true)
      .order('orden', { ascending: true });
    if (canales.error) throw new ErrorDatos('los canales', canales.error.code);
    const palabras = await this.#cliente
      .from('palabras_clave')
      .select('id,termino,idioma,tipo')
      .eq('municipalidad_id', obra.municipalidad_id)
      .is('retirado_en', null);
    if (palabras.error) throw new ErrorDatos('las palabras clave', palabras.error.code);
    return {
      id: obra.id,
      municipalidadId: obra.municipalidad_id,
      cui: obra.cui,
      nombre: obra.nombre,
      ficha: ficha.data ? aFichaObra(ficha.data) : null,
      canales: ((canales.data ?? []) as unknown as FilaCanalCaso[]).map(aCanalCaso),
      palabrasClave: ((palabras.data ?? []) as unknown as FilaPalabraCaso[]).map(aPalabraCaso),
      preguntaMaxCaracteres: await this.#vigente(
        'caso.pregunta_max_caracteres',
        obra.municipalidad_id,
        obra.id,
      ),
      preguntasPorDia: await this.#vigente(
        'caso.preguntas_por_telefono_dia',
        obra.municipalidad_id,
        obra.id,
      ),
    };
  }

  async tomarCupo(cupo: CupoCaso): Promise<boolean> {
    const { data, error } = await this.#cliente.rpc('tomar_cupo_caso', {
      p_id: cupo.idAnonimoDia,
      p_dia: cupo.dia,
      p_maximo: cupo.maximo,
    });
    if (error) throw new ErrorDatos('el cupo de casos', error.code);
    return data === true;
  }

  async crear(n: NuevoCaso): Promise<ResultadoCreacionCaso> {
    let anterior: string | null = null;
    if (n.casoAnteriorHash) {
      const a = await this.#cliente
        .from('casos')
        .select('id')
        .eq('codigo_hash', n.casoAnteriorHash)
        .in('estado', ['cerrado', 'archivado'])
        .maybeSingle<{ id: string }>();
      if (a.error) throw new ErrorDatos('el caso anterior', a.error.code);
      anterior = a.data?.id ?? null;
    }
    const { data, error } = await this.#cliente
      .from('casos')
      .insert({
        obra_id: n.obraId,
        codigo_hash: n.codigoHash,
        via: n.via,
        pregunta: n.pregunta,
        idioma: n.idioma,
        marca: n.marca,
        barrera: n.barrera,
        requiere_persona: n.requierePersona,
        estado: n.estado ?? 'abierto',
        caso_anterior_id: anterior,
      })
      .select('id')
      .single<{ id: string }>();
    if (error || !data) throw new ErrorDatos('el alta del caso', error?.code);
    return { resultado: 'ok', id: data.id };
  }

  async estadoPorCodigos(codigosHash: readonly string[]): Promise<readonly CasoPublico[]> {
    const hashes = codigosHash.slice(0, 20).filter((h) => /^[A-Za-z0-9_-]{43}$/.test(h));
    if (hashes.length === 0) return [];
    const { data, error } = await this.#cliente
      .from('v_caso_publico')
      .select('*')
      .in('codigo_hash', hashes);
    if (error) throw new ErrorDatos('el estado de los casos', error.code);
    return (
      (data ?? []) as unknown as {
        codigo_hash: string;
        pregunta: string;
        estado: CasoPublico['estado'];
        idioma: CasoPublico['idioma'];
        ultima_actualizacion_en: string;
        requiere_persona: boolean;
        obra_cui: string;
        municipalidad_id: string;
        respuesta_id: string | null;
        respuesta_aprobada_en: string | null;
        respuesta_texto: string | null;
        respuesta_idioma: 'es' | 'en' | null;
        respuesta_reaccion: ReaccionCaso | null;
      }[]
    ).map((x) => ({
      codigoHash: x.codigo_hash,
      pregunta: x.pregunta,
      estado: x.estado,
      idioma: x.idioma,
      ultimaActualizacionEn: new Date(x.ultima_actualizacion_en),
      requierePersona: x.requiere_persona,
      obraCui: x.obra_cui,
      municipalidadId: x.municipalidad_id,
      respuesta:
        x.respuesta_id && x.respuesta_texto && x.respuesta_idioma
          ? {
              id: x.respuesta_id,
              texto: x.respuesta_texto,
              idioma: x.respuesta_idioma,
              aprobadaEn: new Date(x.respuesta_aprobada_en ?? x.ultima_actualizacion_en),
              reaccion: x.respuesta_reaccion,
            }
          : null,
    }));
  }

  async reaccionar(
    codigoHash: string,
    respuestaId: string,
    reaccion: ReaccionCaso,
  ): Promise<ResultadoReaccionCaso> {
    if (!UUID_CASO.test(respuestaId)) return 'no_encontrado';
    const { data, error } = await this.#cliente.rpc('reaccionar_caso', {
      p_hash: codigoHash,
      p_respuesta: respuestaId,
      p_reaccion: reaccion,
    });
    if (error) throw new ErrorDatos('la reacción', error.code);
    return data as ResultadoReaccionCaso;
  }

  async sumarConsumoIa(municipalidadId: string, mes: string, usd: number): Promise<number> {
    const { data, error } = await this.#cliente.rpc('sumar_consumo_ia', {
      p_municipalidad: municipalidadId,
      p_mes: mes,
      p_usd: usd,
    });
    if (error) throw new ErrorDatos('el consumo de IA', error.code);
    return Number(data);
  }

  async consumoIaMes(municipalidadId: string, mes: string): Promise<number> {
    const { data, error } = await this.#cliente
      .from('consumo_ia')
      .select('usd_estimado')
      .eq('municipalidad_id', municipalidadId)
      .eq('mes', mes)
      .maybeSingle<{ usd_estimado: number | string }>();
    if (error) throw new ErrorDatos('el consumo de IA', error.code);
    return data ? Number(data.usd_estimado) : 0;
  }

  async cerrarSinReaccion(antesDe: Date): Promise<number> {
    const { data, error } = await this.#cliente
      .from('casos')
      .update({ estado: 'cerrado' })
      .eq('estado', 'respondido')
      .lt('ultima_respuesta_en', antesDe.toISOString())
      .select('id');
    if (error) throw new ErrorDatos('el cierre sin reacción', error.code);
    return (data ?? []).length;
  }

  async borrarVencidos(ahora: Date): Promise<number> {
    const { data, error } = await this.#cliente
      .from('casos')
      .delete()
      .lt('borrar_en', ahora.toISOString())
      .select('id');
    if (error) throw new ErrorDatos('el borrado de casos', error.code);
    return (data ?? []).length;
  }

  async borrarCuposAnteriores(dia: string): Promise<number> {
    const { data, error } = await this.#cliente
      .from('cupos_caso')
      .delete()
      .lt('dia', dia)
      .select('id_anonimo_dia');
    if (error) throw new ErrorDatos('el borrado de cupos', error.code);
    return (data ?? []).length;
  }
}

/** Casos en el panel (006). Lecturas por vistas como servicio; escrituras con la credencial. */
export class RepositorioCasosPanelAmplify implements RepositorioCasosPanel {
  readonly #cliente: ClienteServicio;
  readonly #opciones: OpcionesBackendAmplify;
  constructor(opciones: OpcionesBackendAmplify) {
    this.#opciones = opciones;
    this.#cliente = crearClienteServicio(opciones);
  }

  async cola(municipalidadId: string, obraId: string, sensibles: boolean) {
    let q = this.#cliente
      .from('v_panel_casos')
      .select(COLUMNAS_CASO_PANEL)
      .eq('municipalidad_id', municipalidadId)
      .eq('obra_id', obraId);
    if (!sensibles) q = q.eq('via', 'consulta').is('marca', null);
    const { data, error } = await q
      .order('prioridad', { ascending: true })
      .order('creado_en', { ascending: true });
    if (error) throw new ErrorDatos('la cola de casos', error.code);
    return ((data ?? []) as unknown as FilaCasoPanel[]).map(aCasoPanel);
  }

  async totales(municipalidadId: string, obraId: string): Promise<readonly TotalCasos[]> {
    const { data, error } = await this.#cliente
      .from('v_panel_casos_totales')
      .select('*')
      .eq('municipalidad_id', municipalidadId)
      .eq('obra_id', obraId);
    if (error) throw new ErrorDatos('los totales de casos', error.code);
    return (
      (data ?? []) as unknown as {
        obra_id: string;
        via: TotalCasos['via'];
        barrera: TotalCasos['barrera'];
        marca: TotalCasos['marca'];
        estado: TotalCasos['estado'];
        total: number;
      }[]
    ).map((x) => ({
      obraId: x.obra_id,
      via: x.via,
      barrera: x.barrera,
      marca: x.marca,
      estado: x.estado,
      total: Number(x.total),
    }));
  }

  async detalle(municipalidadId: string, casoId: string, sensibles: boolean) {
    if (!UUID_CASO.test(casoId)) return null;
    let q = this.#cliente
      .from('v_panel_casos')
      .select(COLUMNAS_CASO_PANEL)
      .eq('municipalidad_id', municipalidadId)
      .eq('id', casoId);
    if (!sensibles) q = q.eq('via', 'consulta').is('marca', null);
    const { data, error } = await q.maybeSingle<FilaCasoPanel>();
    if (error) throw new ErrorDatos('el caso', error.code);
    return data ? aCasoPanel(data) : null;
  }

  async fichaDeObra(obraId: string): Promise<FichaObraCaso | null> {
    const { data, error } = await this.#cliente
      .from('fichas_obra')
      .select(COLUMNAS_FICHA_OBRA)
      .eq('obra_id', obraId)
      .maybeSingle<FilaFichaObra>();
    if (error) throw new ErrorDatos('la ficha de la obra', error.code);
    return data ? aFichaObra(data) : null;
  }

  async frecuentesDeObra(obraId: string): Promise<readonly PreguntaFrecuentePanel[]> {
    const { data, error } = await this.#cliente
      .from('preguntas_frecuentes')
      .select(COLUMNAS_FRECUENTE)
      .eq('obra_id', obraId)
      .eq('estado', 'publicada');
    if (error) throw new ErrorDatos('las preguntas frecuentes', error.code);
    return ((data ?? []) as unknown as FilaFrecuente[]).map(aFrecuente);
  }

  async borradorVigente(casoId: string): Promise<BorradorCaso | null> {
    if (!UUID_CASO.test(casoId)) return null;
    const { data, error } = await this.#cliente
      .from('borradores_caso')
      .select('id,texto,idioma,fuera_de_tema,modelo,prompt_version,fuentes,creado_en')
      .eq('caso_id', casoId)
      .order('creado_en', { ascending: false })
      .limit(1);
    if (error) throw new ErrorDatos('el borrador', error.code);
    const [f] = (data ?? []) as unknown as {
      id: string;
      texto: string;
      idioma: 'es' | 'en';
      fuera_de_tema: boolean;
      modelo: string;
      prompt_version: string;
      fuentes: string[];
      creado_en: string;
    }[];
    return f
      ? {
          id: f.id,
          casoId,
          texto: f.texto,
          idioma: f.idioma,
          fueraDeTema: f.fuera_de_tema,
          modelo: f.modelo,
          promptVersion: f.prompt_version,
          fuentes: f.fuentes,
          creadoEn: new Date(f.creado_en),
        }
      : null;
  }

  async respuestasDeCaso(casoId: string): Promise<readonly RespuestaDeCasoPanel[]> {
    if (!UUID_CASO.test(casoId)) return [];
    const { data, error } = await this.#cliente
      .from('respuestas_caso')
      .select('id,texto,idioma,origen,aprobada_por,aprobada_en,reaccion')
      .eq('caso_id', casoId)
      .order('aprobada_en', { ascending: true });
    if (error) throw new ErrorDatos('las respuestas del caso', error.code);
    return (
      (data ?? []) as unknown as {
        id: string;
        texto: string;
        idioma: 'es' | 'en';
        origen: RespuestaDeCasoPanel['origen'];
        aprobada_por: string;
        aprobada_en: string;
        reaccion: RespuestaDeCasoPanel['reaccion'];
      }[]
    ).map((r) => ({
      id: r.id,
      texto: r.texto,
      idioma: r.idioma,
      origen: r.origen,
      aprobadaPor: r.aprobada_por,
      aprobadaEn: new Date(r.aprobada_en),
      reaccion: r.reaccion,
    }));
  }

  async guardarBorrador(
    casoId: string,
    b: NuevoBorradorCaso,
  ): Promise<BorradorCaso | 'no_permitido'> {
    const { data, error } = await this.#cliente
      .from('borradores_caso')
      .insert({
        caso_id: casoId,
        texto: b.texto,
        idioma: b.idioma,
        fuera_de_tema: b.fueraDeTema,
        modelo: b.modelo,
        prompt_version: b.promptVersion,
        fuentes: b.fuentes,
      })
      .select('id')
      .single<{ id: string }>();
    if (error) {
      if (error.code === CASO_CHECK) return 'no_permitido';
      throw new ErrorDatos('el borrador', error.code);
    }
    const p = await this.#cliente
      .from('casos')
      .update({ estado: 'en_revision' })
      .eq('id', casoId)
      .eq('estado', 'abierto');
    if (p.error) throw new ErrorDatos('el estado del caso', p.error.code);
    return { ...b, id: data.id, casoId, creadoEn: new Date() };
  }

  async responder(
    actor: ActorCasos,
    casoId: string,
    r: NuevaRespuestaCaso,
  ): Promise<ResultadoRespuestaCaso> {
    if (!UUID_CASO.test(casoId)) return 'no_encontrado';
    const { data, error } = await clienteDeActor(this.#opciones, actor).rpc('responder_caso', {
      p_caso: casoId,
      p_texto: r.texto,
      p_idioma: r.idioma,
      p_origen: r.origen,
      p_borrador: r.borradorId,
    });
    if (error) {
      if (error.code === PERMISO_DENEGADO || error.code === CASO_CHECK) return 'no_permitido';
      throw new ErrorDatos('la respuesta', error.code);
    }
    return data as ResultadoRespuestaCaso;
  }

  async archivar(
    actor: ActorCasos,
    casoId: string,
    motivo: MotivoArchivoCaso,
    notaInterna: string | null,
  ): Promise<ResultadoArchivoCaso> {
    if (!UUID_CASO.test(casoId)) return 'no_encontrado';
    const { data, error } = await clienteDeActor(this.#opciones, actor)
      .from('casos')
      .update({ estado: 'archivado', motivo_archivo: motivo, nota_interna: notaInterna })
      .eq('id', casoId)
      .in('estado', ['abierto', 'en_revision', 'atencion_personal'])
      .select('id');
    if (error) throw new ErrorDatos('el archivo del caso', error.code);
    if ((data ?? []).length === 1) return 'ok';
    const existe = await this.#cliente.from('v_panel_casos').select('id').eq('id', casoId);
    if (existe.error) throw new ErrorDatos('el caso', existe.error.code);
    return (existe.data ?? []).length > 0 ? 'estado_invalido' : 'no_encontrado';
  }

  async canales(municipalidadId: string): Promise<readonly CanalOficialCaso[]> {
    const { data, error } = await this.#cliente
      .from('canales_oficiales')
      .select(COLUMNAS_CANAL_CASO)
      .eq('municipalidad_id', municipalidadId)
      .order('orden', { ascending: true });
    if (error) throw new ErrorDatos('los canales', error.code);
    return ((data ?? []) as unknown as FilaCanalCaso[]).map(aCanalCaso);
  }

  async guardarCanal(
    actor: ActorCasos,
    municipalidadId: string,
    c: NuevoCanalCaso,
    id?: string,
  ): Promise<CanalOficialCaso | null> {
    const cuerpo = {
      tipo: c.tipo,
      tema: c.tema,
      nombre_es: c.nombreEs,
      nombre_en: c.nombreEn,
      telefono: c.telefono,
      enlace: c.enlace,
      orden: c.orden,
      activo: c.activo,
    };
    const tabla = clienteDeActor(this.#opciones, actor).from('canales_oficiales');
    const { data, error } =
      id === undefined
        ? await tabla
            .insert({ ...cuerpo, municipalidad_id: municipalidadId })
            .select(COLUMNAS_CANAL_CASO)
        : await tabla
            .update(cuerpo)
            .eq('id', id)
            .eq('municipalidad_id', municipalidadId)
            .select(COLUMNAS_CANAL_CASO);
    if (error) throw new ErrorDatos('el canal', error.code);
    const [f] = (data ?? []) as unknown as FilaCanalCaso[];
    return f ? aCanalCaso(f) : null;
  }

  async palabrasClave(municipalidadId: string): Promise<readonly PalabraClaveCaso[]> {
    const { data, error } = await this.#cliente
      .from('palabras_clave')
      .select('id,termino,idioma,tipo')
      .eq('municipalidad_id', municipalidadId)
      .is('retirado_en', null)
      .order('creado_en', { ascending: true });
    if (error) throw new ErrorDatos('las palabras clave', error.code);
    return ((data ?? []) as unknown as FilaPalabraCaso[]).map(aPalabraCaso);
  }

  async agregarPalabraClave(
    actor: ActorCasos,
    municipalidadId: string,
    p: Omit<PalabraClaveCaso, 'id'>,
  ): Promise<PalabraClaveCaso> {
    const { data, error } = await clienteDeActor(this.#opciones, actor)
      .from('palabras_clave')
      .insert({
        municipalidad_id: municipalidadId,
        termino: p.termino,
        idioma: p.idioma,
        tipo: p.tipo,
        creado_por: actor.funcionarioId,
      })
      .select('id,termino,idioma,tipo')
      .single<FilaPalabraCaso>();
    if (error || !data) throw new ErrorDatos('la palabra clave', error?.code);
    return aPalabraCaso(data);
  }

  async retirarPalabraClave(
    actor: ActorCasos,
    municipalidadId: string,
    id: string,
  ): Promise<boolean> {
    if (!UUID_CASO.test(id)) return false;
    const { data, error } = await clienteDeActor(this.#opciones, actor)
      .from('palabras_clave')
      .update({ retirado_en: new Date().toISOString() })
      .eq('id', id)
      .eq('municipalidad_id', municipalidadId)
      .is('retirado_en', null)
      .select('id');
    if (error) throw new ErrorDatos('el retiro de la palabra clave', error.code);
    return (data ?? []).length === 1;
  }
}

/** Preguntas frecuentes (006): un registro aparte, sin vínculo con el caso (FR-024). */
export class RepositorioPreguntasFrecuentesAmplify implements RepositorioPreguntasFrecuentes {
  readonly #cliente: ClienteServicio;
  readonly #opciones: OpcionesBackendAmplify;
  constructor(opciones: OpcionesBackendAmplify) {
    this.#opciones = opciones;
    this.#cliente = crearClienteServicio(opciones);
  }

  /** `true` si la pregunta frecuente es de una obra de la municipalidad. */
  async #esDe(municipalidadId: string, id: string): Promise<boolean> {
    if (!UUID_CASO.test(id)) return false;
    const f = await this.#cliente
      .from('preguntas_frecuentes')
      .select('obra_id')
      .eq('id', id)
      .maybeSingle<{ obra_id: string }>();
    if (f.error) throw new ErrorDatos('la pregunta frecuente', f.error.code);
    if (!f.data) return false;
    const o = await this.#cliente
      .from('obras')
      .select('id')
      .eq('id', f.data.obra_id)
      .eq('municipalidad_id', municipalidadId)
      .maybeSingle<{ id: string }>();
    if (o.error) throw new ErrorDatos('la obra', o.error.code);
    return o.data !== null;
  }

  async publicadas(obraCui: string): Promise<readonly PreguntaFrecuentePublica[]> {
    const obra = await this.#cliente
      .from('obras')
      .select('id')
      .eq('cui', obraCui)
      .maybeSingle<{ id: string }>();
    if (obra.error) throw new ErrorDatos('la obra por CUI', obra.error.code);
    if (!obra.data) return [];
    const { data, error } = await this.#cliente
      .from('preguntas_frecuentes')
      .select(COLUMNAS_FRECUENTE)
      .eq('obra_id', obra.data.id)
      .eq('estado', 'publicada')
      .order('publicada_en', { ascending: true });
    if (error) throw new ErrorDatos('las preguntas frecuentes', error.code);
    return ((data ?? []) as unknown as FilaFrecuente[]).map((x) => ({
      id: x.id,
      preguntaEs: x.pregunta_es,
      respuestaEs: x.respuesta_es,
      preguntaEn: x.texto_en_estado === 'aprobada' ? x.pregunta_en : null,
      respuestaEn: x.texto_en_estado === 'aprobada' ? x.respuesta_en : null,
    }));
  }

  async delPanel(
    municipalidadId: string,
    obraId: string,
  ): Promise<readonly PreguntaFrecuentePanel[]> {
    const o = await this.#cliente
      .from('obras')
      .select('id')
      .eq('id', obraId)
      .eq('municipalidad_id', municipalidadId)
      .maybeSingle<{ id: string }>();
    if (o.error) throw new ErrorDatos('la obra', o.error.code);
    if (!o.data) return [];
    const { data, error } = await this.#cliente
      .from('preguntas_frecuentes')
      .select(COLUMNAS_FRECUENTE)
      .eq('obra_id', obraId)
      .order('publicada_en', { ascending: false });
    if (error) throw new ErrorDatos('las preguntas frecuentes', error.code);
    return ((data ?? []) as unknown as FilaFrecuente[]).map(aFrecuente);
  }

  async porId(municipalidadId: string, id: string): Promise<PreguntaFrecuentePanel | null> {
    if (!(await this.#esDe(municipalidadId, id))) return null;
    const { data, error } = await this.#cliente
      .from('preguntas_frecuentes')
      .select(COLUMNAS_FRECUENTE)
      .eq('id', id)
      .maybeSingle();
    if (error) throw new ErrorDatos('la pregunta frecuente', error.code);
    return data ? aFrecuente(data as unknown as FilaFrecuente) : null;
  }

  async publicarDesdeCaso(
    actor: ActorCasos,
    casoId: string,
    preguntaEs: string,
    respuestaEs: string,
  ): Promise<ResultadoPublicacionFrecuente> {
    if (!UUID_CASO.test(casoId)) return 'no_encontrado';
    const caso = await this.#cliente
      .from('casos')
      .select('id')
      .eq('id', casoId)
      .maybeSingle<{ id: string }>();
    if (caso.error) throw new ErrorDatos('el caso', caso.error.code);
    if (!caso.data) return 'no_encontrado';
    const { data, error } = await this.#cliente.rpc('publicar_pregunta_frecuente', {
      p_caso: casoId,
      p_pregunta_es: preguntaEs,
      p_respuesta_es: respuestaEs,
      p_por: actor.funcionarioId,
    });
    if (error) {
      if (error.code === CASO_CHECK) return 'no_permitido';
      throw new ErrorDatos('la pregunta frecuente', error.code);
    }
    const f = await this.#cliente
      .from('preguntas_frecuentes')
      .select(COLUMNAS_FRECUENTE)
      .eq('id', String(data))
      .maybeSingle<FilaFrecuente>();
    if (f.error || !f.data) throw new ErrorDatos('la pregunta frecuente', f.error?.code);
    return aFrecuente(f.data);
  }

  async guardarTextoEn(
    actor: ActorCasos,
    municipalidadId: string,
    id: string,
    texto: { readonly preguntaEn: string; readonly respuestaEn: string },
    estado: 'propuesta' | 'aprobada',
  ): Promise<PreguntaFrecuentePanel | null> {
    if (!(await this.#esDe(municipalidadId, id))) return null;
    const { data, error } = await clienteDeActor(this.#opciones, actor)
      .from('preguntas_frecuentes')
      .update({
        pregunta_en: texto.preguntaEn,
        respuesta_en: texto.respuestaEn,
        texto_en_estado: estado,
        texto_en_aprobado_por: estado === 'aprobada' ? actor.funcionarioId : null,
      })
      .eq('id', id)
      .select(COLUMNAS_FRECUENTE);
    if (error) throw new ErrorDatos('el texto en inglés', error.code);
    const [f] = (data ?? []) as unknown as FilaFrecuente[];
    return f ? aFrecuente(f) : null;
  }

  async retirar(actor: ActorCasos, municipalidadId: string, id: string): Promise<boolean> {
    if (!(await this.#esDe(municipalidadId, id))) return false;
    const { data, error } = await clienteDeActor(this.#opciones, actor)
      .from('preguntas_frecuentes')
      .update({ estado: 'retirada', retirada_en: new Date().toISOString() })
      .eq('id', id)
      .eq('estado', 'publicada')
      .select('id');
    if (error) throw new ErrorDatos('el retiro de la pregunta frecuente', error.code);
    return (data ?? []).length === 1;
  }
}

// ---------------------------------------------------------------------------------------------
// Página pública y versiones livianas (007; research.md D-93 a D-96). Mismo SQL que el adaptador
// local: el adaptador habla como `service_role` y la ruta pública solo usa `leer`.

interface FilaInstantaneaAmplify {
  datos: InstantaneaPublica;
  version: number | string;
  generada_en: string;
  sucia: boolean;
  sucia_desde: string | null;
}

type CifrasPublicas = EntradaInstantanea['resultados']['obra'];

const SIN_CIFRAS_PUBLICA: CifrasPublicas = {
  base: 0,
  pocasOpiniones: true,
  promedio: null,
  distribucion: null,
  temasTop: null,
};

/** De una fila de `v_resultado_*` a las cifras de la instantánea (sin `ventana`). */
function aCifras(f: FilaResultado | undefined): CifrasPublicas {
  if (!f) return SIN_CIFRAS_PUBLICA;
  return {
    base: f.base,
    pocasOpiniones: f.pocas_opiniones,
    promedio: f.pocas_opiniones ? null : numeroONulo(f.promedio),
    distribucion: f.pocas_opiniones ? null : f.distribucion,
    temasTop: f.pocas_opiniones ? null : temasTop(f.temas_top),
  };
}

export class RepositorioPaginaPublicaAmplify implements RepositorioPaginaPublica {
  readonly #cliente: ClienteServicio;
  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async leer(cui: string): Promise<FilaInstantanea | undefined> {
    const { data, error } = await this.#cliente
      .from('instantaneas_publicas')
      .select('datos,version,generada_en,sucia,sucia_desde,obras!inner(estado)')
      .eq('cui', cui)
      .in('obras.estado', ['activa', 'terminada'])
      .limit(1);
    if (error) throw new ErrorDatos('la instantánea pública', error.code);
    const f = ((data ?? []) as unknown as FilaInstantaneaAmplify[])[0];
    if (!f) return undefined;
    return {
      datos: f.datos,
      version: Number(f.version),
      generadaEn: new Date(f.generada_en),
      sucia: f.sucia,
      suciaDesde: f.sucia_desde ? new Date(f.sucia_desde) : null,
    };
  }

  async listar(desde: string | undefined, limite: number): Promise<readonly FilaInstantanea[]> {
    // Mismo cliente que `leer` (010 T038, skill aws-amplify: backend-auth-data-api.md): el Data API
    // devuelve a lo sumo 1 000 filas, así que se pagina con `order` + cursor + `limit`, y la RLS de
    // `obras` deja ver solo `activa` o `terminada`. No se piden `sucia` ni `sucia_desde`.
    let consulta = this.#cliente
      .from('instantaneas_publicas')
      .select('datos,version,generada_en,obras!inner(estado)')
      .in('obras.estado', ['activa', 'terminada']);
    if (desde !== undefined) consulta = consulta.gt('cui', desde);
    const { data, error } = await consulta.order('cui', { ascending: true }).limit(limite);
    if (error) throw new ErrorDatos('la lista de instantáneas públicas', error.code);
    return ((data ?? []) as unknown as Omit<FilaInstantaneaAmplify, 'sucia' | 'sucia_desde'>[]).map(
      (f) => ({
        datos: f.datos,
        version: Number(f.version),
        generadaEn: new Date(f.generada_en),
        sucia: false,
        suciaDesde: null,
      }),
    );
  }

  async entradaInstantanea(obraId: string): Promise<EntradaInstantanea | undefined> {
    if (!UUID.test(obraId)) return undefined;
    const obra = await this.#cliente
      .from('obras')
      .select('id,cui,nombre,estado,municipalidad_id')
      .eq('id', obraId)
      .maybeSingle<{
        id: string;
        cui: string;
        nombre: string;
        estado: 'activa' | 'terminada' | 'inactiva';
        municipalidad_id: string;
      }>();
    if (obra.error) throw new ErrorDatos('la obra', obra.error.code);
    if (!obra.data || obra.data.estado === 'inactiva') return undefined;
    const muni = await this.#cliente
      .from('municipalidades')
      .select('nombre,es_demostracion')
      .eq('id', obra.data.municipalidad_id)
      .maybeSingle<{ nombre: string; es_demostracion: boolean }>();
    if (muni.error) throw new ErrorDatos('la municipalidad', muni.error.code);
    const ficha = await this.#cliente
      .from('fichas_obra')
      .select(COLUMNAS_FICHA_OBRA)
      .eq('obra_id', obraId)
      .maybeSingle<FilaFichaObra>();
    if (ficha.error) throw new ErrorDatos('la ficha de la obra', ficha.error.code);
    const puntos = await this.#cliente
      .from('puntos_foto')
      .select('id,codigo,nombre_publico,estado')
      .eq('obra_id', obraId)
      .order('codigo', { ascending: true });
    if (puntos.error) throw new ErrorDatos('los puntos', puntos.error.code);
    const filasPuntos = (puntos.data ?? []) as unknown as {
      id: string;
      codigo: string;
      nombre_publico: string;
      estado: 'activo' | 'inactivo';
    }[];
    const fotos: { puntoId: string; clave: string; capturadaEn: Date }[] = [];
    if (filasPuntos.length > 0) {
      const capturas = await this.#cliente
        .from('capturas')
        .select('id,punto_id,capturada_en')
        .in(
          'punto_id',
          filasPuntos.map((p) => p.id),
        )
        .eq('estado', 'aprobada');
      if (capturas.error) throw new ErrorDatos('las fotos aprobadas', capturas.error.code);
      const filasCapturas = (capturas.data ?? []) as unknown as {
        id: string;
        punto_id: string;
        capturada_en: string;
      }[];
      if (filasCapturas.length > 0) {
        const versiones = await this.#cliente
          .from('versiones_reducidas')
          .select('captura_id,clave')
          .in(
            'captura_id',
            filasCapturas.map((c) => c.id),
          );
        if (versiones.error) throw new ErrorDatos('las versiones livianas', versiones.error.code);
        const clavePorCaptura = new Map(
          ((versiones.data ?? []) as unknown as { captura_id: string; clave: string }[]).map(
            (v) => [v.captura_id, v.clave],
          ),
        );
        for (const c of filasCapturas) {
          const clave = clavePorCaptura.get(c.id);
          if (clave) {
            fotos.push({ puntoId: c.punto_id, clave, capturadaEn: new Date(c.capturada_en) });
          }
        }
      }
    }
    // Cifras ya con la regla de 10 (las vistas la aplican; `armarInstantanea` la repite).
    const resObra = await this.#cliente
      .from('v_resultado_obra')
      .select('obra_id,base,pocas_opiniones,promedio,distribucion,temas_top')
      .eq('obra_id', obraId)
      .maybeSingle<FilaResultado>();
    if (resObra.error) throw new ErrorDatos('el resultado de la obra', resObra.error.code);
    const resultadosPuntos: Record<string, CifrasPublicas> = {};
    if (filasPuntos.length > 0) {
      const resPuntos = await this.#cliente
        .from('v_resultado_punto')
        .select('punto_id,base,pocas_opiniones,promedio,distribucion,temas_top')
        .in(
          'punto_id',
          filasPuntos.map((p) => p.id),
        );
      if (resPuntos.error) throw new ErrorDatos('el resultado de los puntos', resPuntos.error.code);
      const porPunto = new Map(
        ((resPuntos.data ?? []) as unknown as FilaResultado[]).map((f) => [f.punto_id, f]),
      );
      for (const p of filasPuntos) resultadosPuntos[p.codigo] = aCifras(porPunto.get(p.id));
    }
    const temas = await this.#cliente
      .from('temas')
      .select('id,texto_es,texto_en')
      .eq('municipalidad_id', obra.data.municipalidad_id)
      .eq('estado', 'activo')
      .order('texto_es', { ascending: true });
    if (temas.error) throw new ErrorDatos('los temas', temas.error.code);
    const respuestas = await this.#cliente
      .from('respuestas')
      .select('id,publicada_en,texto_es,texto_en,texto_en_estado')
      .eq('obra_id', obraId)
      .eq('estado', 'publicada')
      .order('publicada_en', { ascending: false });
    if (respuestas.error) throw new ErrorDatos('las respuestas publicadas', respuestas.error.code);
    const frecuentes = await this.#cliente
      .from('preguntas_frecuentes')
      .select('id,pregunta_es,respuesta_es,pregunta_en,respuesta_en,texto_en_estado')
      .eq('obra_id', obraId)
      .eq('estado', 'publicada')
      .order('publicada_en', { ascending: false });
    if (frecuentes.error) throw new ErrorDatos('las preguntas frecuentes', frecuentes.error.code);
    const borrados = await this.#cliente
      .from('borrados_por_plazo')
      .select('cantidad,ejecutado_en')
      .eq('obra_id', obraId);
    if (borrados.error) throw new ErrorDatos('los borrados por plazo', borrados.error.code);
    return {
      obra: {
        cui: obra.data.cui,
        nombre: obra.data.nombre,
        estado: obra.data.estado,
        municipalidad: muni.data?.nombre ?? '',
        demostracion: muni.data?.es_demostracion === true,
      },
      ficha: ficha.data ? aFichaObra(ficha.data) : null,
      resultados: { obra: aCifras(resObra.data ?? undefined), puntos: resultadosPuntos },
      temas: (
        (temas.data ?? []) as unknown as { id: string; texto_es: string; texto_en: string }[]
      ).map((t) => ({ id: t.id, es: t.texto_es, en: t.texto_en })),
      puntos: filasPuntos.map((p) => ({
        id: p.id,
        codigo: p.codigo,
        nombre: p.nombre_publico,
        estado: p.estado,
      })),
      fotos,
      respuestas: (
        (respuestas.data ?? []) as unknown as {
          id: string;
          publicada_en: string;
          texto_es: string;
          texto_en: string | null;
          texto_en_estado: string;
        }[]
      ).map((r) => ({
        id: r.id,
        publicadaEn: new Date(r.publicada_en),
        textoEs: r.texto_es,
        textoEn: r.texto_en_estado === 'aprobada' ? r.texto_en : null,
        enAprobado: r.texto_en_estado === 'aprobada' && r.texto_en !== null,
      })),
      preguntasFrecuentes: (
        (frecuentes.data ?? []) as unknown as {
          id: string;
          pregunta_es: string;
          respuesta_es: string;
          pregunta_en: string | null;
          respuesta_en: string | null;
          texto_en_estado: string;
        }[]
      ).map((q) => {
        const en = q.texto_en_estado === 'aprobada' && q.pregunta_en && q.respuesta_en;
        return {
          id: q.id,
          preguntaEs: q.pregunta_es,
          respuestaEs: q.respuesta_es,
          preguntaEn: en ? q.pregunta_en : null,
          respuestaEn: en ? q.respuesta_en : null,
        };
      }),
      borrados: (
        (borrados.data ?? []) as unknown as { cantidad: number; ejecutado_en: string }[]
      ).map((b) => ({ cantidad: Number(b.cantidad), ejecutadoEn: new Date(b.ejecutado_en) })),
    };
  }

  async guardar(
    obraId: string,
    cui: string,
    datos: InstantaneaPublica,
    versionAnterior: number | null,
  ): Promise<boolean> {
    if (versionAnterior === null) {
      const { error } = await this.#cliente.from('instantaneas_publicas').insert({
        obra_id: obraId,
        cui,
        esquema: 1,
        version: 1,
        datos,
        generada_en: datos.generadaEn,
        sucia: false,
        sucia_desde: null,
      });
      if (!error) return true;
      if (error.code === UNICIDAD) return false;
      throw new ErrorDatos('la instantánea pública', error.code);
    }
    const { data, error } = await this.#cliente
      .from('instantaneas_publicas')
      .update({
        version: versionAnterior + 1,
        datos,
        generada_en: datos.generadaEn,
        sucia: false,
        sucia_desde: null,
      })
      .eq('obra_id', obraId)
      .eq('version', versionAnterior)
      .select('obra_id');
    if (error) throw new ErrorDatos('la instantánea pública', error.code);
    return Array.isArray(data) && data.length === 1;
  }

  async marcarSucia(obraId: string, ahora: Date): Promise<void> {
    const { error } = await this.#cliente
      .from('instantaneas_publicas')
      .update({ sucia: true, sucia_desde: ahora.toISOString() })
      .eq('obra_id', obraId)
      .eq('sucia', false);
    if (error) throw new ErrorDatos('la marca de instantánea sucia', error.code);
  }

  async porRegenerar(ahora: Date, maxEdadHoras: number): Promise<readonly string[]> {
    const limite = new Date(ahora.getTime() - maxEdadHoras * 3_600_000).toISOString();
    const { data, error } = await this.#cliente
      .from('instantaneas_publicas')
      .select('obra_id,obras!inner(estado)')
      .in('obras.estado', ['activa', 'terminada'])
      .or(`sucia.eq.true,generada_en.lt.${limite}`);
    if (error) throw new ErrorDatos('las instantáneas por regenerar', error.code);
    return ((data ?? []) as unknown as { obra_id: string }[]).map((x) => x.obra_id);
  }

  async obraDeCui(cui: string): Promise<string | undefined> {
    const { data, error } = await this.#cliente
      .from('obras')
      .select('id')
      .eq('cui', cui)
      .in('estado', ['activa', 'terminada'])
      .maybeSingle<{ id: string }>();
    if (error) throw new ErrorDatos('la obra por CUI', error.code);
    return data?.id;
  }

  async obraDeCaptura(capturaId: string): Promise<string | undefined> {
    if (!UUID.test(capturaId)) return undefined;
    const { data, error } = await this.#cliente
      .from('capturas')
      .select('puntos_foto(obra_id)')
      .eq('id', capturaId)
      .maybeSingle();
    if (error) throw new ErrorDatos('la obra de la captura', error.code);
    const f = data as unknown as { puntos_foto: { obra_id: string } | null } | null;
    return f?.puntos_foto?.obra_id;
  }

  async obraDePunto(puntoId: string): Promise<string | undefined> {
    if (!UUID.test(puntoId)) return undefined;
    const { data, error } = await this.#cliente
      .from('puntos_foto')
      .select('obra_id')
      .eq('id', puntoId)
      .maybeSingle<{ obra_id: string }>();
    if (error) throw new ErrorDatos('la obra del punto', error.code);
    return data?.obra_id;
  }
}

export class RepositorioReducidasAmplify implements RepositorioReducidas {
  readonly #cliente: ClienteServicio;
  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async guardar(capturaId: string, clave: string, anchos: readonly number[]): Promise<void> {
    const { error } = await this.#cliente
      .from('versiones_reducidas')
      .insert({ captura_id: capturaId, clave, anchos });
    if (error) throw new ErrorDatos('la versión liviana', error.code);
  }

  async porClave(clave: string): Promise<{ readonly capturaId: string } | undefined> {
    const { data, error } = await this.#cliente
      .from('versiones_reducidas')
      .select('captura_id')
      .eq('clave', clave)
      .maybeSingle<{ captura_id: string }>();
    if (error) throw new ErrorDatos('la versión liviana por clave', error.code);
    return data ? { capturaId: data.captura_id } : undefined;
  }

  async deCaptura(capturaId: string): Promise<VersionReducida | undefined> {
    const { data, error } = await this.#cliente
      .from('versiones_reducidas')
      .select('clave,anchos')
      .eq('captura_id', capturaId)
      .maybeSingle<{ clave: string; anchos: number[] }>();
    if (error) throw new ErrorDatos('la versión liviana de la captura', error.code);
    return data ? { clave: data.clave, anchos: data.anchos } : undefined;
  }

  async borrar(capturaId: string): Promise<void> {
    const { error } = await this.#cliente
      .from('versiones_reducidas')
      .delete()
      .eq('captura_id', capturaId);
    if (error) throw new ErrorDatos('el borrado de la versión liviana', error.code);
  }

  async aprobadasSinReducida(
    limite: number,
  ): Promise<readonly { readonly capturaId: string; readonly objeto: string }[]> {
    const { data, error } = await this.#cliente
      .from('capturas')
      .select('id,objeto,versiones_reducidas(captura_id)')
      .eq('estado', 'aprobada')
      .is('versiones_reducidas', null)
      .order('capturada_en', { ascending: true })
      .limit(limite);
    if (error) throw new ErrorDatos('las fotos sin versión liviana', error.code);
    return ((data ?? []) as unknown as { id: string; objeto: string }[]).map((x) => ({
      capturaId: x.id,
      objeto: x.objeto,
    }));
  }

  async clavesDeDemostracion(): Promise<readonly VersionReducida[]> {
    const ids = async (
      tabla: string,
      columna: string,
      valores: readonly string[],
      operacion: string,
    ): Promise<string[]> => {
      if (valores.length === 0) return [];
      const { data, error } = await this.#cliente
        .from(tabla)
        .select('id')
        .in(columna, [...valores]);
      if (error) throw new ErrorDatos(operacion, error.code);
      return ((data ?? []) as unknown as { id: string }[]).map((x) => x.id);
    };
    const m = await this.#cliente.from('municipalidades').select('id').eq('es_demostracion', true);
    if (m.error) throw new ErrorDatos('la municipalidad de demostración', m.error.code);
    const municipalidades = ((m.data ?? []) as unknown as { id: string }[]).map((x) => x.id);
    const obras = await ids(
      'obras',
      'municipalidad_id',
      municipalidades,
      'las obras de demostración',
    );
    const puntos = await ids('puntos_foto', 'obra_id', obras, 'los puntos de demostración');
    const capturas = await ids('capturas', 'punto_id', puntos, 'las capturas de demostración');
    if (capturas.length === 0) return [];
    const { data, error } = await this.#cliente
      .from('versiones_reducidas')
      .select('clave,anchos')
      .in('captura_id', capturas);
    if (error) throw new ErrorDatos('las versiones livianas de demostración', error.code);
    return ((data ?? []) as unknown as { clave: string; anchos: number[] }[]).map((x) => ({
      clave: x.clave,
      anchos: x.anchos,
    }));
  }
}

// ---------------------------------------------------------------------------------------------
// Configuración y operación de la instalación (009; research.md D-131 a D-146)
//
// Mismo reparto de credenciales que en Docker (D-136, D-143): la configuración y las lecturas del
// operador van con la credencial del actor, para que la RLS decida; las altas, la auditoría de la
// instalación y la conservación, como servicio. Sin credencial, el actor no escribe: se falla
// cerrado (401), nunca se cae al cliente de servicio.

const NIVELES_CONFIGURACION: readonly Puertos009.NivelConfiguracion[] = [
  'instalacion',
  'municipalidad',
  'obra',
  'punto',
];

/** Lo que reconoce de un error de la Data API: código, mensaje y detalle, nunca los datos. */
interface ErrorApi {
  readonly code?: string | undefined;
  readonly message?: string | undefined;
  readonly details?: string | undefined;
}

const textoDeError = (e: ErrorApi): string =>
  [e.message, e.details].filter((x): x is string => typeof x === 'string').join(' ');

/** El prefijo estable del mensaje del disparador `validar_valor_parametro` (D-140). */
const MOTIVOS_FIJAR: readonly Puertos009.MotivoFijar[] = [
  'fuera_de_rango',
  'menos_privado',
  'nivel_no_autorizado',
  'solo_codigo',
  'maximo_bajo_activos',
  'tipo',
  'valor_no_permitido',
  'clave_desconocida',
  'ambito_incoherente',
];

/** Traduce el mensaje del disparador a un motivo de `ResultadoFijar`. */
export function motivoDeDisparador(e: ErrorApi): Puertos009.MotivoFijar | undefined {
  const mensaje = textoDeError(e);
  return MOTIVOS_FIJAR.find((m) => mensaje.startsWith(`${m}:`));
}

interface Filtrable {
  eq(columna: string, valor: string): unknown;
}

/** Cliente con la credencial del actor; sin credencial, falla cerrado. */
function clienteDeOperacion(opciones: OpcionesBackendAmplify, actor: Puertos009.ActorOperacion) {
  const clave = opciones.clavePublicable;
  if (!clave || !actor.credencial) throw new ErrorDatos('credencial del actor', '401');
  const token = actor.credencial;
  return createClient(opciones.urlBackend, clave, {
    webTokenProvider: () => token,
    ...(opciones.fetch && { global: { fetch: opciones.fetch } }),
  });
}

interface FilaOperador {
  id: string;
  correo: string;
  nombre: string;
  estado: 'invitado' | 'activo' | 'de_baja';
  factor_confirmado_en: string | null;
  invitado_por: string | null;
  creado_en: string;
  baja_en: string | null;
}

const COLUMNAS_OPERADOR =
  'id,correo,nombre,estado,factor_confirmado_en,invitado_por,creado_en,baja_en';
const aFechaONula = (v: string | null): Date | null => (v === null ? null : new Date(v));

function aOperador(f: FilaOperador): Puertos009.OperadorPanel {
  return {
    id: f.id,
    correo: f.correo,
    nombre: f.nombre,
    estado: f.estado,
    factorConfirmadoEn: aFechaONula(f.factor_confirmado_en),
    invitadoPor: f.invitado_por,
    creadoEn: new Date(f.creado_en),
    bajaEn: aFechaONula(f.baja_en),
  };
}

interface FilaMunicipalidad {
  id: string;
  nombre: string;
  pais: string;
  es_demostracion: boolean;
}

const aMunicipalidad = (f: FilaMunicipalidad): Puertos009.MunicipalidadOperacion => ({
  id: f.id,
  nombre: f.nombre,
  pais: f.pais,
  esDemostracion: f.es_demostracion,
});

interface FilaAuditoriaInstalacion {
  id: string;
  operador_id: string | null;
  operador_nombre: string | null;
  accion: Puertos009.AccionAuditoriaInstalacion;
  municipalidad_id: string | null;
  objetivo_tipo: string | null;
  objetivo_id: string | null;
  motivo: string | null;
  canal_verificacion: Puertos009.CanalVerificacionReinicio | null;
  detalle: Record<string, unknown> | null;
  creada_en: string;
  anonimizar_en: string;
}

/** Operadores, municipalidades y auditoría de la instalación sobre la Data API (009). */
export class RepositorioOperacionAmplify implements Puertos009.RepositorioOperacion {
  readonly #cliente: ClienteServicio;
  readonly #opciones: OpcionesBackendAmplify;
  constructor(opciones: OpcionesBackendAmplify) {
    this.#opciones = opciones;
    this.#cliente = crearClienteServicio(opciones);
  }

  /** La credencial del actor para leer con RLS; sin `actor`, el servicio con el filtro explícito. */
  #lectura(actor?: Puertos009.ActorOperacion): ClienteServicio {
    return actor?.credencial
      ? (clienteDeOperacion(this.#opciones, actor) as unknown as ClienteServicio)
      : this.#cliente;
  }

  async listarOperadores() {
    const { data, error } = await this.#cliente
      .from('operadores')
      .select(COLUMNAS_OPERADOR)
      .order('creado_en', { ascending: true })
      .order('id', { ascending: true });
    if (error) throw new ErrorDatos('operadores', error.code);
    return ((data ?? []) as unknown as FilaOperador[]).map(aOperador);
  }

  async operador(id: string) {
    const { data, error } = await this.#cliente
      .from('operadores')
      .select(COLUMNAS_OPERADOR)
      .eq('id', id)
      .maybeSingle<FilaOperador>();
    if (error) throw new ErrorDatos('operador', error.code);
    return data ? aOperador(data) : undefined;
  }

  async crearOperador(nuevo: Puertos009.NuevoOperador): Promise<Puertos009.ResultadoAltaOperador> {
    const { error } = await this.#cliente.from('operadores').insert({
      id: nuevo.id,
      correo: nuevo.correo,
      nombre: nuevo.nombre,
      estado: 'invitado',
      invitado_por: nuevo.invitadoPor,
      creado_en: nuevo.creadoEn.toISOString(),
    });
    if (!error) return 'ok';
    const texto = textoDeError(error);
    if (error.code === UNICIDAD) {
      return texto.includes('operadores_correo_uq') ? 'correo_repetido' : 'id_repetido';
    }
    if (error.code === CHECK_VIOLATION && texto.includes('operador_disjunto')) {
      return 'es_funcionaria';
    }
    throw new ErrorDatos('alta de operador', error.code);
  }

  async activarOperador(id: string) {
    const { data, error } = await this.#cliente
      .from('operadores')
      .update({ estado: 'activo' })
      .eq('id', id)
      .eq('estado', 'invitado')
      .select('id');
    if (error) throw new ErrorDatos('activar operador', error.code);
    return (data ?? []).length > 0;
  }

  async confirmarFactor(id: string, en: Date | null) {
    const { data, error } = await this.#cliente
      .from('operadores')
      .update({ factor_confirmado_en: en === null ? null : en.toISOString() })
      .eq('id', id)
      .select('id');
    // `operadores_invitado_sin_factor`: un invitado no tiene el factor confirmado.
    if (error?.code === CHECK_VIOLATION) return false;
    if (error) throw new ErrorDatos('confirmar factor', error.code);
    return (data ?? []).length > 0;
  }

  async darDeBajaOperador(id: string, ahora: Date): Promise<Puertos009.ResultadoBajaOperador> {
    const { data, error } = await this.#cliente
      .from('operadores')
      .update({ estado: 'de_baja', baja_en: ahora.toISOString() })
      .eq('id', id)
      .neq('estado', 'de_baja')
      .select('id');
    if (error) {
      if (error.code === CHECK_VIOLATION && textoDeError(error).startsWith('ultimo_operador')) {
        return 'ultimo_operador';
      }
      throw new ErrorDatos('baja de operador', error.code);
    }
    if ((data ?? []).length > 0) return 'ok';
    return (await this.operador(id)) ? 'ya_de_baja' : 'no_encontrado';
  }

  async avisarAltaOperador(operadorNuevoId: string, ahora: Date) {
    const { data, error } = await this.#cliente
      .from('operadores')
      .select('id')
      .eq('estado', 'activo')
      .neq('id', operadorNuevoId);
    if (error) throw new ErrorDatos('operadores activos', error.code);
    const destinatarios = (data ?? []) as unknown as { id: string }[];
    if (destinatarios.length === 0) return 0;
    const w = await this.#cliente.from('avisos_operador').insert(
      destinatarios.map((d) => ({
        destinatario_id: d.id,
        operador_nuevo_id: operadorNuevoId,
        creado_en: ahora.toISOString(),
      })),
    );
    if (w.error) throw new ErrorDatos('avisos de alta', w.error.code);
    return destinatarios.length;
  }

  async avisosPendientes(operadorId: string, actor?: Puertos009.ActorOperacion) {
    const { data, error } = await this.#lectura(actor)
      .from('avisos_operador')
      .select('id,destinatario_id,operador_nuevo_id,creado_en,visto_en')
      .eq('destinatario_id', operadorId)
      .is('visto_en', null)
      .order('creado_en', { ascending: true })
      .order('id', { ascending: true });
    if (error) throw new ErrorDatos('avisos', error.code);
    const avisos = (data ?? []) as unknown as {
      id: string;
      destinatario_id: string;
      operador_nuevo_id: string;
      creado_en: string;
      visto_en: string | null;
    }[];
    if (avisos.length === 0) return [];
    // El operador solo lee su propia fila de `operadores`: los nombres los lee el servicio.
    const ids = [...new Set(avisos.map((a) => a.operador_nuevo_id))];
    const n = await this.#cliente.from('operadores').select('id,nombre').in('id', ids);
    if (n.error) throw new ErrorDatos('nombres de operadores', n.error.code);
    const nombres = new Map(
      ((n.data ?? []) as unknown as { id: string; nombre: string }[]).map((o) => [o.id, o.nombre]),
    );
    return avisos.map((a) => ({
      id: a.id,
      destinatarioId: a.destinatario_id,
      operadorNuevoId: a.operador_nuevo_id,
      operadorNuevoNombre: nombres.get(a.operador_nuevo_id) ?? '',
      creadoEn: new Date(a.creado_en),
      vistoEn: aFechaONula(a.visto_en),
    }));
  }

  async marcarAvisoVisto(
    operadorId: string,
    avisoId: string,
    ahora: Date,
    actor?: Puertos009.ActorOperacion,
  ) {
    const { data, error } = await this.#lectura(actor)
      .from('avisos_operador')
      .update({ visto_en: ahora.toISOString() })
      .eq('id', avisoId)
      .eq('destinatario_id', operadorId)
      .is('visto_en', null)
      .select('id');
    if (error) throw new ErrorDatos('marcar aviso visto', error.code);
    return (data ?? []).length > 0;
  }

  async crearMunicipalidad(
    datos: Puertos009.NuevaMunicipalidad,
    operador: { readonly id: string; readonly nombre: string },
  ): Promise<Puertos009.ResultadoCrearMunicipalidad> {
    const { data, error } = await this.#cliente.rpc('crear_municipalidad', {
      p_nombre: datos.nombre,
      p_pais: datos.pais,
      p_demostracion: datos.demostracion,
      p_operador: operador.id,
    });
    if (error) {
      if (error.code === UNICIDAD) return { tipo: 'demostracion_existente' };
      if (error.code === '23503') return { tipo: 'pais_desconocido' };
      throw new ErrorDatos('crear municipalidad', error.code);
    }
    const ficha = await this.#municipalidad(String(data));
    if (!ficha) throw new ErrorDatos('municipalidad creada', undefined);
    return { tipo: 'creada', municipalidad: ficha };
  }

  async #municipalidad(id: string): Promise<Puertos009.MunicipalidadOperacion | undefined> {
    if (!UUID.test(id)) return undefined;
    const { data, error } = await this.#cliente
      .from('municipalidades')
      .select('id,nombre,pais,es_demostracion')
      .eq('id', id)
      .maybeSingle<FilaMunicipalidad>();
    if (error) throw new ErrorDatos('municipalidad', error.code);
    return data ? aMunicipalidad(data) : undefined;
  }

  async areasDeObras(id: string) {
    if (!UUID.test(id)) return [];
    const areas: unknown[] = [];
    // Límite de filas por lectura de la API de datos.
    const limite = 1000;
    for (;;) {
      const { data, error } = await this.#cliente
        .from('obras')
        .select('area')
        .eq('municipalidad_id', id)
        .in('estado', ['activa', 'terminada'])
        .not('area', 'is', null)
        .order('id')
        .range(areas.length, areas.length + limite - 1);
      if (error) throw new ErrorDatos('áreas de obras', error.code);
      const pagina = (data ?? []) as { area: unknown }[];
      areas.push(...pagina.map((f) => f.area));
      if (pagina.length < limite) return areas;
    }
  }

  async mapaMunicipalidad(id: string) {
    if (!UUID.test(id)) return undefined;
    const { data: fila, error } = await this.#cliente
      .from('municipalidades')
      .select('pmtilesUrl:mapa_pmtiles_url,bbox:mapa_bbox,bytes:mapa_bytes,version:mapa_version')
      .eq('id', id)
      .maybeSingle<Puertos009.MapaVinculado | { pmtilesUrl: null; version: number }>();
    if (error) throw new ErrorDatos('mapa municipal', error.code);
    if (!fila) return undefined;
    const mapa =
      fila.pmtilesUrl === null
        ? null
        : { pmtilesUrl: fila.pmtilesUrl, bbox: fila.bbox, bytes: fila.bytes };
    return { mapa, version: fila.version };
  }

  // La condición de versión y el incremento se aplican en el mismo UPDATE.
  // Si otra escritura ganó, leemos la versión nueva antes de reintentar.
  async #actualizarMapa(id: string, datos: Puertos009.DatosMapa | null) {
    let ultimaVersion: number | undefined;
    for (;;) {
      const anterior = await this.mapaMunicipalidad(id);
      if (!anterior) return undefined;
      // Una escritura sin filas y sin cambio de versión no es una carrera.
      if (anterior.version === ultimaVersion) throw new ErrorDatos('cambio de mapa', undefined);
      ultimaVersion = anterior.version;
      const cambios = {
        mapa_pmtiles_url: datos?.pmtilesUrl ?? null,
        mapa_bbox: datos?.bbox ?? null,
        mapa_bytes: datos?.bytes ?? null,
        mapa_version: anterior.version + 1,
      };
      const { data, error } = await this.#cliente
        .from('municipalidades')
        .update(cambios)
        .eq('id', id)
        .eq('mapa_version', anterior.version)
        .select('mapa_version')
        .maybeSingle<{ mapa_version: number }>();
      if (error) throw new ErrorDatos('cambio de mapa', error.code);
      if (data) return data.mapa_version;
    }
  }

  async vincularMapa(id: string, datos: Puertos009.DatosMapa) {
    const version = await this.#actualizarMapa(id, datos);
    return version === undefined ? undefined : { ...datos, version };
  }

  async quitarMapa(id: string) {
    return (await this.#actualizarMapa(id, null)) !== undefined;
  }

  async listarMunicipalidades() {
    const { data, error } = await this.#cliente
      .from('municipalidades')
      .select('id,nombre,pais,es_demostracion')
      .order('nombre', { ascending: true })
      .order('id', { ascending: true });
    if (error) throw new ErrorDatos('municipalidades', error.code);
    return ((data ?? []) as unknown as FilaMunicipalidad[]).map(aMunicipalidad);
  }

  async fichaMunicipalidad(id: string, actor?: Puertos009.ActorOperacion) {
    const municipalidad = await this.#municipalidad(id);
    if (!municipalidad) return undefined;
    const { data, error } = await this.#lectura(actor)
      .from('v_operacion_administradoras')
      .select('id,nombre,correo,estado,municipalidad_id')
      .eq('municipalidad_id', id)
      .order('nombre', { ascending: true })
      .order('id', { ascending: true });
    if (error) throw new ErrorDatos('administradoras', error.code);
    return {
      ...municipalidad,
      administradoras: (
        (data ?? []) as unknown as {
          id: string;
          nombre: string;
          correo: string;
          estado: 'invitado' | 'activo' | 'de_baja';
          municipalidad_id: string;
        }[]
      ).map((f) => ({
        id: f.id,
        municipalidadId: f.municipalidad_id,
        nombre: f.nombre,
        correo: f.correo,
        estado: f.estado,
      })),
    };
  }

  async cambiarMarcaDemostracion(
    municipalidadId: string,
    esDemostracion: boolean,
  ): Promise<Puertos009.ResultadoMarcaDemostracion> {
    const actual = await this.#municipalidad(municipalidadId);
    if (!actual) return 'no_encontrada';
    if (actual.esDemostracion === esDemostracion) return 'sin_cambio';
    const { error } = await this.#cliente
      .from('municipalidades')
      .update({ es_demostracion: esDemostracion })
      .eq('id', municipalidadId);
    // `municipalidades_demostracion_fija` lo rechaza siempre, también con `service_role` (US2-5).
    if (error && error.code !== PERMISO_DENEGADO) {
      throw new ErrorDatos('marca de demostración', error.code);
    }
    return 'rechazada';
  }

  async crearPrimeraAdministradora(
    municipalidadId: string,
    datos: Puertos009.NuevaAdministradora,
    asignadoPor: string,
    ahora: Date,
  ): Promise<Puertos009.ResultadoPrimeraAdministradora> {
    if (!(await this.#municipalidad(municipalidadId))) return 'municipalidad_no_encontrada';
    const o = await this.#cliente.from('operadores').select('id,correo');
    if (o.error) throw new ErrorDatos('operadores', o.error.code);
    const correo = datos.correo.toLowerCase();
    if (
      ((o.data ?? []) as unknown as { id: string; correo: string }[]).some(
        (x) => x.id === datos.id || x.correo.toLowerCase() === correo,
      )
    ) {
      return 'correo_de_operador';
    }
    if ((await this.contarAdministradorasActivas(municipalidadId)) > 0) {
      return 'ya_tiene_administradora';
    }
    const f = await this.#cliente.from('funcionarios').insert({
      id: datos.id,
      municipalidad_id: municipalidadId,
      correo: datos.correo,
      nombre: datos.nombre,
      estado: 'invitado',
      creado_en: ahora.toISOString(),
    });
    if (f.error) {
      if (f.error.code === CHECK_VIOLATION && textoDeError(f.error).includes('operador_disjunto')) {
        return 'correo_de_operador';
      }
      throw new ErrorDatos('alta de administradora', f.error.code);
    }
    const rol = await this.#cliente.from('roles_funcionario').insert({
      funcionario_id: datos.id,
      municipalidad_id: municipalidadId,
      rol: 'administracion',
      asignado_por: asignadoPor,
      asignado_en: ahora.toISOString(),
    });
    if (rol.error) throw new ErrorDatos('rol de administradora', rol.error.code);
    return 'ok';
  }

  async contarAdministradorasActivas(municipalidadId: string) {
    const { data, error } = await this.#cliente.rpc('contar_administradoras_activas', {
      p_municipalidad: municipalidadId,
    });
    if (error) throw new ErrorDatos('contar administradoras', error.code);
    return Number(data);
  }

  async agregarAuditoriaInstalacion(entrada: Puertos009.EntradaAuditoriaInstalacionNueva) {
    const { error } = await this.#cliente.from('auditoria_instalacion').insert({
      operador_id: entrada.operadorId,
      operador_nombre: entrada.operadorNombre,
      accion: entrada.accion,
      municipalidad_id: entrada.municipalidadId ?? null,
      objetivo_tipo: entrada.objetivoTipo,
      objetivo_id: entrada.objetivoId,
      motivo: entrada.motivo ?? null,
      canal_verificacion: entrada.canalVerificacion ?? null,
      detalle: entrada.detalle ?? {},
      creada_en: entrada.creadaEn.toISOString(),
      anonimizar_en: entrada.anonimizarEn.toISOString(),
    });
    if (error) throw new ErrorDatos('auditoría de la instalación', error.code);
  }

  async paginaAuditoriaInstalacion(
    filtros: Puertos009.FiltrosAuditoriaInstalacion,
    cursor: string | null,
    limite: number,
    actor?: Puertos009.ActorOperacion,
  ) {
    const desde = cursor === null ? 0 : Number(cursor);
    let consulta = this.#lectura(actor)
      .from('auditoria_instalacion')
      .select(
        'id,operador_id,operador_nombre,accion,municipalidad_id,objetivo_tipo,objetivo_id,motivo,canal_verificacion,detalle,creada_en,anonimizar_en',
      );
    if (filtros.accion) consulta = consulta.eq('accion', filtros.accion);
    if (filtros.municipalidadId)
      consulta = consulta.eq('municipalidad_id', filtros.municipalidadId);
    const { data, error } = await consulta
      .order('creada_en', { ascending: false })
      .order('id', { ascending: false })
      .range(desde, desde + limite);
    if (error) throw new ErrorDatos('auditoría de la instalación', error.code);
    const todas = (data ?? []) as unknown as FilaAuditoriaInstalacion[];
    return {
      entradas: todas.slice(0, limite).map((f): Puertos009.EntradaAuditoriaInstalacion => ({
        id: f.id,
        operadorId: f.operador_id,
        operadorNombre: f.operador_nombre,
        accion: f.accion,
        municipalidadId: f.municipalidad_id,
        objetivoTipo: f.objetivo_tipo ?? '',
        objetivoId: f.objetivo_id ?? '',
        motivo: f.motivo,
        canalVerificacion: f.canal_verificacion,
        detalle: f.detalle ?? {},
        creadaEn: new Date(f.creada_en),
        anonimizarEn: new Date(f.anonimizar_en),
      })),
      siguiente: todas.length > limite ? String(desde + limite) : null,
    };
  }

  async auditoriaMunicipalPropia(
    operadorId: string,
    municipalidadId: string,
    actor?: Puertos009.ActorOperacion,
  ) {
    const { data, error } = await this.#lectura(actor)
      .from('auditoria')
      .select(
        'id,persona_id,persona_nombre,accion,elemento_tipo,elemento_id,motivo,nota_interna,creada_en',
      )
      .eq('persona_id', operadorId)
      .eq('municipalidad_id', municipalidadId)
      .order('creada_en', { ascending: false })
      .order('id', { ascending: false });
    if (error) throw new ErrorDatos('auditoría municipal propia', error.code);
    return (
      (data ?? []) as unknown as {
        id: string;
        persona_id: string | null;
        persona_nombre: string | null;
        accion: string;
        elemento_tipo: Puertos009.EntradaAuditoria['elementoTipo'];
        elemento_id: string | null;
        motivo: string | null;
        nota_interna: string | null;
        creada_en: string;
      }[]
    ).map((f): Puertos009.EntradaAuditoria => ({
      id: f.id,
      personaId: f.persona_id,
      personaNombre: f.persona_nombre,
      accion: f.accion,
      elementoTipo: f.elemento_tipo,
      elementoId: f.elemento_id,
      motivo: f.motivo,
      notaInterna: f.nota_interna,
      creadaEn: new Date(f.creada_en),
    }));
  }

  async auditarMunicipal(entrada: Puertos009.EntradaAuditoriaNueva) {
    const { error } = await this.#cliente.from('auditoria').insert(entrada);
    if (error) throw new ErrorDatos('auditoría municipal', error.code);
  }
}

interface FilaResuelta {
  clave: string;
  vigente: number | string;
  origen: Puertos009.ParametroResueltoPanel['origen'];
  rango_min: number | string | null;
  rango_max: number | string | null;
  valor_propio: number | string | null;
  ajustado: boolean;
}

/** Valores de configuración sobre la Data API: `parametros_resueltos` y `valores_parametro`. */
export class RepositorioConfiguracionAmplify implements Puertos009.RepositorioConfiguracion {
  readonly #cliente: ClienteServicio;
  readonly #opciones: OpcionesBackendAmplify;
  constructor(opciones: OpcionesBackendAmplify) {
    this.#opciones = opciones;
    this.#cliente = crearClienteServicio(opciones);
  }

  #delActor(actor: Puertos009.ActorOperacion): ClienteServicio {
    return clienteDeOperacion(this.#opciones, actor) as unknown as ClienteServicio;
  }

  /** Los ids que identifican al valor en su nivel (la forma por nivel de D-138). */
  #identidad(
    nivel: Puertos009.NivelConfiguracion,
    ambito: Puertos009.AmbitoConfiguracion,
  ): Record<string, string | null> {
    if (nivel === 'instalacion') return { municipalidad_id: null, obra_id: null, punto_id: null };
    if (nivel === 'municipalidad') {
      return { municipalidad_id: ambito.municipalidadId ?? null, obra_id: null, punto_id: null };
    }
    if (nivel === 'obra') {
      return {
        municipalidad_id: ambito.municipalidadId ?? null,
        obra_id: ambito.obraId ?? null,
        punto_id: null,
      };
    }
    return {
      municipalidad_id: ambito.municipalidadId ?? null,
      obra_id: null,
      punto_id: ambito.puntoId ?? null,
    };
  }

  /** Filtra por la fila que identifican nivel, ámbito y clave (D-138). */
  #filtrar<Q>(
    consulta: Q,
    nivel: Puertos009.NivelConfiguracion,
    ambito: Puertos009.AmbitoConfiguracion,
    clave: string,
  ): Q {
    const pares: [string, string][] = [
      ['nivel', nivel],
      ['clave', clave],
    ];
    if (nivel === 'municipalidad') pares.push(['municipalidad_id', ambito.municipalidadId ?? '']);
    if (nivel === 'obra') pares.push(['obra_id', ambito.obraId ?? '']);
    if (nivel === 'punto') pares.push(['punto_id', ambito.puntoId ?? '']);
    let q = consulta as unknown as Filtrable;
    for (const [columna, valor] of pares) q = q.eq(columna, valor) as Filtrable;
    return q as unknown as Q;
  }

  #argumentosRpc(nivel: Puertos009.NivelConfiguracion, ambito: Puertos009.AmbitoConfiguracion) {
    return {
      p_nivel: nivel,
      p_municipalidad: ambito.municipalidadId ?? null,
      p_obra: ambito.obraId ?? null,
      p_punto: ambito.puntoId ?? null,
    };
  }

  async resueltos(
    actor: Puertos009.ActorOperacion,
    nivel: Puertos009.NivelConfiguracion,
    ambito: Puertos009.AmbitoConfiguracion,
  ) {
    const cliente = this.#delActor(actor);
    const r = await cliente.rpc('parametros_resueltos', this.#argumentosRpc(nivel, ambito));
    if (r.error) throw new ErrorDatos('parámetros resueltos', r.error.code);
    // La versión y el rango estrechado de cada valor propio salen de su fila.
    const base = cliente
      .from('valores_parametro')
      .select('clave,cambiado_en,rango_min,rango_max')
      .eq('nivel', nivel);
    const filtrada =
      nivel === 'municipalidad'
        ? base.eq('municipalidad_id', ambito.municipalidadId ?? '')
        : nivel === 'obra'
          ? base.eq('obra_id', ambito.obraId ?? '')
          : nivel === 'punto'
            ? base.eq('punto_id', ambito.puntoId ?? '')
            : base;
    const propias = await filtrada;
    if (propias.error) throw new ErrorDatos('valores propios', propias.error.code);
    const porClave = new Map(
      (
        (propias.data ?? []) as unknown as {
          clave: string;
          cambiado_en: string;
          rango_min: number | string | null;
          rango_max: number | string | null;
        }[]
      ).map((f) => [f.clave, f]),
    );
    const resueltas = new Map(
      ((r.data ?? []) as unknown as FilaResuelta[]).map((f) => [f.clave, f]),
    );
    return catalogo.map((p): Puertos009.ParametroResueltoPanel => {
      const f = resueltas.get(p.clave);
      const propia = porClave.get(p.clave);
      const tope = indiceMasBajoPermitido(p.cambiaDesde);
      const indice = NIVELES_RESOLUCION.indexOf(nivel);
      const rango =
        p.tipo === 'texto'
          ? { permitidos: p.permitidos }
          : { min: Number(f?.rango_min ?? p.min), max: Number(f?.rango_max ?? p.max) };
      return {
        clave: p.clave,
        tipo: p.tipo,
        unidad: p.unidad,
        vigente: f?.vigente ?? p.defecto,
        origen: f?.origen ?? 'codigo',
        valorPropio: f?.valor_propio ?? null,
        rango,
        rangoAbajo:
          propia && propia.rango_min !== null && propia.rango_max !== null
            ? { min: Number(propia.rango_min), max: Number(propia.rango_max) }
            : null,
        privacidad: p.privacidad ?? null,
        cambiaDesde: p.cambiaDesde,
        puedeCambiar: tope >= indice,
        ajustado: f?.ajustado ?? false,
        version: propia?.cambiado_en ?? null,
      };
    });
  }

  async #rangoQueLlega(
    nivel: Puertos009.NivelConfiguracion,
    ambito: Puertos009.AmbitoConfiguracion,
    clave: string,
  ): Promise<{ min: number; max: number } | undefined> {
    const { data, error } = await this.#cliente.rpc('parametro_resuelto', {
      p_clave: clave,
      ...this.#argumentosRpc(nivel, ambito),
    });
    if (error) return undefined;
    const f = ((data ?? []) as unknown as FilaResuelta[])[0];
    if (!f || f.rango_min === null || f.rango_max === null) return undefined;
    return { min: Number(f.rango_min), max: Number(f.rango_max) };
  }

  async #versionActual(
    cliente: ClienteServicio,
    nivel: Puertos009.NivelConfiguracion,
    ambito: Puertos009.AmbitoConfiguracion,
    clave: string,
  ): Promise<string | null> {
    const { data, error } = await this.#filtrar(
      cliente.from('valores_parametro').select('cambiado_en'),
      nivel,
      ambito,
      clave,
    ).limit(1);
    if (error) throw new ErrorDatos('valor propio', error.code);
    return ((data ?? []) as unknown as { cambiado_en: string }[])[0]?.cambiado_en ?? null;
  }

  async #falla(
    error: ErrorApi,
    nivel: Puertos009.NivelConfiguracion,
    ambito: Puertos009.AmbitoConfiguracion,
    clave: string,
  ): Promise<Puertos009.ResultadoFijar> {
    if (error.code === PERMISO_DENEGADO) return { ok: false, motivo: 'sin_permiso' };
    const motivo = motivoDeDisparador(error);
    if (motivo) {
      const rango =
        motivo === 'fuera_de_rango' ? await this.#rangoQueLlega(nivel, ambito, clave) : undefined;
      return { ok: false, motivo, ...(rango && { rango }) };
    }
    throw new ErrorDatos('fijar parámetro', error.code);
  }

  async fijar(
    actor: Puertos009.ActorOperacion,
    nivel: Puertos009.NivelConfiguracion,
    ambito: Puertos009.AmbitoConfiguracion,
    clave: string,
    valor: number | string,
    rangoAbajo?: { readonly min: number; readonly max: number },
    version?: string | null,
  ): Promise<Puertos009.ResultadoFijar> {
    const cliente = this.#delActor(actor);
    const actual = await this.#versionActual(cliente, nivel, ambito, clave);
    if (version !== undefined && actual !== version)
      return { ok: false, motivo: 'version_cambiada' };
    // La versión es `cambiado_en`: siempre crece, aunque dos cambios caigan en el mismo milisegundo.
    const previoMs = actual === null ? 0 : new Date(actual).getTime();
    const cambiadoEn = new Date(Math.max(Date.now(), previoMs + 1)).toISOString();
    const fila = {
      valor,
      rango_min: rangoAbajo?.min ?? null,
      rango_max: rangoAbajo?.max ?? null,
      cambiado_por: actor.id,
      cambiado_en: cambiadoEn,
    };

    if (actual !== null) {
      const { data, error } = await this.#filtrar(
        cliente.from('valores_parametro').update(fila),
        nivel,
        ambito,
        clave,
      )
        .eq('cambiado_en', actual)
        .select('cambiado_en');
      if (error) return this.#falla(error, nivel, ambito, clave);
      const f = ((data ?? []) as unknown as { cambiado_en: string }[])[0];
      if (f) return { ok: true, version: f.cambiado_en };
      // Ninguna fila: otro cambio llegó antes, o el actor lee el valor pero no lo puede cambiar.
      const ahora = await this.#versionActual(cliente, nivel, ambito, clave);
      return { ok: false, motivo: ahora === actual ? 'sin_permiso' : 'version_cambiada' };
    }

    const { data, error } = await cliente
      .from('valores_parametro')
      .insert({ nivel, ...this.#identidad(nivel, ambito), clave, ...fila })
      .select('cambiado_en');
    if (error) {
      // La Data API junta «ya existe» y «la RLS no lo permite» en `WRITE_CONFLICT`: si ahora hay
      // una fila, otro cambio llegó antes; si no, el actor no tiene permiso.
      if (error.code === UNICIDAD || error.code === 'WRITE_CONFLICT') {
        const ahora = await this.#versionActual(cliente, nivel, ambito, clave);
        return { ok: false, motivo: ahora === null ? 'sin_permiso' : 'version_cambiada' };
      }
      return this.#falla(error, nivel, ambito, clave);
    }
    return {
      ok: true,
      version: ((data ?? []) as unknown as { cambiado_en: string }[])[0]?.cambiado_en ?? cambiadoEn,
    };
  }

  async volverAlHeredado(
    actor: Puertos009.ActorOperacion,
    nivel: Puertos009.NivelConfiguracion,
    ambito: Puertos009.AmbitoConfiguracion,
    clave: string,
    version?: string | null,
  ): Promise<Puertos009.ResultadoFijar> {
    const cliente = this.#delActor(actor);
    const actual = await this.#versionActual(cliente, nivel, ambito, clave);
    if (version !== undefined && actual !== version)
      return { ok: false, motivo: 'version_cambiada' };
    if (actual === null) return { ok: true, version: null };
    const { data, error } = await this.#filtrar(
      cliente.from('valores_parametro').delete(),
      nivel,
      ambito,
      clave,
    )
      .eq('cambiado_en', actual)
      .select('clave');
    if (error) return this.#falla(error, nivel, ambito, clave);
    if ((data ?? []).length > 0) return { ok: true, version: null };
    const ahora = await this.#versionActual(cliente, nivel, ambito, clave);
    if (ahora === null) return { ok: true, version: null };
    return { ok: false, motivo: ahora === actual ? 'sin_permiso' : 'version_cambiada' };
  }

  async afectadasPorEstrechamiento(clave: string, nivel: Puertos009.NivelConfiguracion) {
    const debajo = NIVELES_CONFIGURACION.slice(NIVELES_CONFIGURACION.indexOf(nivel) + 1);
    if (debajo.length === 0) return [];
    const { data, error } = await this.#cliente
      .from('valores_parametro')
      .select('nivel,municipalidad_id,obra_id,punto_id,valor')
      .eq('clave', clave)
      .in('nivel', debajo);
    if (error) throw new ErrorDatos('valores de abajo', error.code);
    const afectadas: Puertos009.AfectadaPorEstrechamiento[] = [];
    for (const f of (data ?? []) as unknown as {
      nivel: Puertos009.NivelConfiguracion;
      municipalidad_id: string | null;
      obra_id: string | null;
      punto_id: string | null;
      valor: number | string;
    }[]) {
      const res = await this.#cliente.rpc('parametro_resuelto', {
        p_clave: clave,
        p_nivel: f.nivel,
        p_municipalidad: f.municipalidad_id,
        p_obra: f.obra_id,
        p_punto: f.punto_id,
      });
      if (res.error) throw new ErrorDatos('parámetro resuelto', res.error.code);
      const x = ((res.data ?? []) as unknown as FilaResuelta[])[0];
      if (x && x.ajustado && x.origen === f.nivel) {
        afectadas.push({
          municipalidadId: f.municipalidad_id ?? '',
          nivel: f.nivel,
          obraId: f.obra_id,
          puntoId: f.punto_id,
          valorPropio: f.valor,
          vigente: x.vigente,
        });
      }
    }
    return afectadas;
  }
}

export interface OpcionesConservacionAmplify extends OpcionesBackendAmplify {
  readonly almacen: Puertos009.AlmacenFotos;
  readonly reducidas: Puertos009.RepositorioReducidas;
}

/** Conservación de fotos (D-143) sobre la Data API. Siempre como servicio. */
export class RepositorioConservacionAmplify implements Puertos009.RepositorioConservacion {
  readonly #cliente: ClienteServicio;
  readonly #almacen: Puertos009.AlmacenFotos;
  readonly #reducidas: Puertos009.RepositorioReducidas;
  constructor(opciones: OpcionesConservacionAmplify) {
    this.#cliente = crearClienteServicio(opciones);
    this.#almacen = opciones.almacen;
    this.#reducidas = opciones.reducidas;
  }

  async vencidas(ahora: Date, limite: number) {
    const { data, error } = await this.#cliente.rpc('capturas_vencidas_por_plazo', {
      p_ahora: ahora.toISOString(),
      p_limite: limite,
    });
    if (error) throw new ErrorDatos('capturas vencidas', error.code);
    return (
      (data ?? []) as unknown as {
        captura_id: string;
        obra_id: string;
        municipalidad_id: string;
        plazo: Puertos009.PlazoConservacion;
        objeto: string;
      }[]
    ).map((f) => ({
      capturaId: f.captura_id,
      obraId: f.obra_id,
      municipalidadId: f.municipalidad_id,
      plazo: f.plazo,
      objeto: f.objeto,
    }));
  }

  async borrarCaptura(capturaId: string) {
    // 1. Las versiones reducidas: objetos y filas. Cada paso es idempotente.
    const version = await this.#reducidas.deCaptura(capturaId);
    if (version) {
      for (const ancho of version.anchos) {
        await this.#almacen.borrar(objetoReducido(version.clave, ancho));
      }
      await this.#reducidas.borrar(capturaId);
    }
    // 2. El objeto original (y el que pudo quedar en la etapa vecina), 3. la fila.
    const { data, error } = await this.#cliente
      .from('capturas')
      .select('objeto')
      .eq('id', capturaId)
      .maybeSingle<{ objeto: string }>();
    if (error) throw new ErrorDatos('captura', error.code);
    if (!data) return false;
    for (const objeto of objetosDeCaptura(data.objeto)) await this.#almacen.borrar(objeto);
    const borrada = await this.#cliente.from('capturas').delete().eq('id', capturaId).select('id');
    if (borrada.error) throw new ErrorDatos('borrar captura', borrada.error.code);
    return (borrada.data ?? []).length > 0;
  }

  async registrarBorrado(
    obraId: string,
    plazo: Puertos009.PlazoConservacion,
    cantidad: number,
    ahora: Date,
  ) {
    const { error } = await this.#cliente.rpc('registrar_borrado_por_plazo', {
      p_obra: obraId,
      p_plazo: plazo,
      p_cantidad: cantidad,
      p_ahora: ahora.toISOString(),
    });
    if (error) throw new ErrorDatos('registrar borrado', error.code);
  }
}

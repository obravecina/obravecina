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
  ActorPanel as ActorPanelPropuestas,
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
import { createHmac } from 'node:crypto';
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
  AlcanceClaveApi,
  AvanceCargaCsv,
  CargaCsvDatos,
  ClaveApiDatos,
  ContadorLimites,
  ContextoClaveApi,
  DatosObraApi,
  EnvioFallidoDatos,
  EnvioParaEnviar,
  EstadoEnvio,
  EventoHecho,
  EventoProgramado,
  ObraVisibleParaEvento,
  PuntoActivoParaAviso,
  RepositorioEventosProgramados,
  FilaLoteObras,
  NuevaCargaCsv,
  NuevaClaveApi,
  NuevaSuscripcionWebhook,
  RepositorioCargasCsv,
  RepositorioClavesApi,
  RepositorioEventosHechos,
  RepositorioObrasApi,
  RepositorioWebhooks,
  ResultadoFilaLote,
  ResultadoGuardarObra,
  ResultadoIntento,
  SuscripcionWebhookDatos,
  TipoEventoSalida,
} from '@obravecina/ports';
import type {
  EntradaInstantanea,
  FilaInstantanea,
  InstantaneaPublica,
  RepositorioPaginaPublica,
  RepositorioReducidas,
  VersionReducida,
} from '@obravecina/ports';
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
 * Repositorios y claves sobre el PostgREST de Docker (001/research.md D-05 y D-18; T077).
 * El servidor escribe como `service_role` con un JWT firmado con `PGRST_JWT_SECRET`. Ese token
 * vive solo aquí, nunca en el navegador ni en variables `VITE_*`.
 *
 * PostgREST habla el mismo estilo REST que la Data API de Amplify (`/rest/<tabla>`), así que este
 * adaptador sigue el de AWS: mismas columnas, mismos filtros y el mismo trato a la unicidad.
 */

export interface OpcionesPostgrest {
  /** `OBRAVECINA_POSTGREST_URL`, sin ruta. */
  readonly url: string;
  /** `PGRST_JWT_SECRET`: firma el JWT de `service_role`. */
  readonly secretoJwt: string;
  /** Para las pruebas: reemplaza el `fetch`. */
  readonly fetch?: typeof fetch;
}

/** Lee las opciones del entorno. Si falta una variable, el error la nombra sin mostrar valores. */
export function opcionesPostgrestDesdeEntorno(
  entorno: Readonly<Record<string, string | undefined>> = process.env,
): OpcionesPostgrest {
  const url = entorno['OBRAVECINA_POSTGREST_URL'];
  if (!url) throw new Error('Falta la variable OBRAVECINA_POSTGREST_URL');
  const secretoJwt = entorno['PGRST_JWT_SECRET'];
  if (!secretoJwt) throw new Error('Falta la variable PGRST_JWT_SECRET');
  return { url, secretoJwt };
}

/** Falla de PostgREST. Solo lleva el código y el estado, nunca los datos de la fila. */
export class ErrorDatos extends Error {
  override readonly name = 'ErrorDatos';
  readonly codigo: string;
  constructor(operacion: string, codigo: string | undefined) {
    super(`PostgREST rechazó ${operacion} (${codigo ?? 'sin código'})`);
    this.codigo = codigo ?? '';
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNICIDAD = '23505';
const VIGENCIA_JWT_S = 60 * 60;

function base64url(datos: Buffer | string): string {
  return Buffer.from(datos).toString('base64url');
}

/** JWT HS256 con `role: service_role`, el que PostgREST cambia de rol (D-18). */
export function jwtServicio(secreto: string, ahoraS = Math.floor(Date.now() / 1000)): string {
  const cabecera = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const carga = base64url(JSON.stringify({ role: 'service_role', exp: ahoraS + VIGENCIA_JWT_S }));
  const firma = createHmac('sha256', secreto).update(`${cabecera}.${carga}`).digest('base64url');
  return `${cabecera}.${carga}.${firma}`;
}

/** JWT HS256 con `role: authenticated` y `sub` del funcionario (sin `rol`, D-55 / FR-017). */
function jwtFuncionario(
  secreto: string,
  funcionarioId: string,
  ahoraS = Math.floor(Date.now() / 1000),
): string {
  const cabecera = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const carga = base64url(
    JSON.stringify({ role: 'authenticated', sub: funcionarioId, exp: ahoraS + 60 }),
  );
  const firma = createHmac('sha256', secreto).update(`${cabecera}.${carga}`).digest('base64url');
  return `${cabecera}.${carga}.${firma}`;
}

/**
 * JWT HS256 con `role: anon`: el de las llamadas con clave de cliente (D-113 revisada). PostgREST
 * lo trata igual que una petición sin token; así la ruta es la misma que la de la Data API de
 * Amplify con la clave publicable.
 */
function jwtAnon(secreto: string, ahoraS = Math.floor(Date.now() / 1000)): string {
  const cabecera = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const carga = base64url(JSON.stringify({ role: 'anon', exp: ahoraS + 60 }));
  const firma = createHmac('sha256', secreto).update(`${cabecera}.${carga}`).digest('base64url');
  return `${cabecera}.${carga}.${firma}`;
}

interface RespuestaPostgrest {
  readonly ok: boolean;
  readonly estado: number;
  readonly cuerpo: unknown;
  readonly cabeceras: Headers;
}

class ClientePostgrest {
  readonly #url: string;
  readonly #secreto: string;
  readonly #fetch: typeof fetch;
  #token: { valor: string; venceS: number } | undefined;

  constructor(opciones: OpcionesPostgrest) {
    this.#url = opciones.url.replace(/\/$/, '');
    this.#secreto = opciones.secretoJwt;
    this.#fetch = opciones.fetch ?? fetch;
  }

  #autorizacion(): string {
    const ahoraS = Math.floor(Date.now() / 1000);
    if (!this.#token || this.#token.venceS - ahoraS < 60) {
      this.#token = { valor: jwtServicio(this.#secreto, ahoraS), venceS: ahoraS + VIGENCIA_JWT_S };
    }
    return `Bearer ${this.#token.valor}`;
  }

  async pedir(
    metodo: string,
    tabla: string,
    consulta: URLSearchParams,
    cuerpo?: unknown,
    prefer?: string,
    actorId?: string,
    comoAnon = false,
  ): Promise<RespuestaPostgrest> {
    const url = new URL(`${this.#url}/${tabla}`);
    url.search = consulta.toString();
    const cabeceras: Record<string, string> = {
      Accept: 'application/json',
      Authorization: comoAnon
        ? `Bearer ${jwtAnon(this.#secreto)}`
        : actorId
          ? `Bearer ${jwtFuncionario(this.#secreto, actorId)}`
          : this.#autorizacion(),
    };
    if (cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json';
    if (prefer) cabeceras['Prefer'] = prefer;
    const r = await this.#fetch(url, {
      method: metodo,
      headers: cabeceras,
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
    });
    const texto = await r.text();
    let json: unknown;
    if (texto) {
      try {
        json = JSON.parse(texto) as unknown;
      } catch {
        json = undefined;
      }
    }
    return { ok: r.ok, estado: r.status, cuerpo: json, cabeceras: r.headers };
  }
}

function codigoError(cuerpo: unknown): string | undefined {
  if (cuerpo && typeof cuerpo === 'object' && 'code' in cuerpo) {
    const codigo = (cuerpo as { code?: unknown }).code;
    return typeof codigo === 'string' ? codigo : undefined;
  }
  return undefined;
}

function filas<T>(cuerpo: unknown): T[] {
  if (Array.isArray(cuerpo)) return cuerpo as T[];
  if (cuerpo && typeof cuerpo === 'object') return [cuerpo as T];
  return [];
}

function conteo(cabeceras: Headers, cuerpo: unknown): number {
  const rango = cabeceras.get('content-range');
  if (rango) {
    const n = Number(rango.split('/')[1]);
    if (Number.isFinite(n)) return n;
  }
  return filas(cuerpo).length;
}

function consulta(pares: Record<string, string>): URLSearchParams {
  return new URLSearchParams(pares);
}

// ---------------------------------------------------------------------------------------------

const COLUMNAS_PUNTO =
  'id,obra_id,codigo,nombre_publico,lat,lng,radio_m,rumbo_ref,inclinacion_ref,estado,foto_referencia_id';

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
  'codigo,nombre_publico,lat,lng,radio_m,rumbo_ref,inclinacion_ref,estado,obra_nombre,obra_estado,silueta_objeto,municipalidad_id,obra_cui';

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

export class RepositorioPuntosPostgrest implements RepositorioPuntos {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async zonasMapa() {
    const r = await this.#cliente.pedir(
      'GET',
      'municipalidades',
      consulta({
        select:
          'municipalidadId:id,nombre,pmtilesUrl:mapa_pmtiles_url,bbox:mapa_bbox,bytes:mapa_bytes,version:mapa_version',
        mapa_pmtiles_url: 'not.is.null',
        order: 'id.asc',
      }),
    );
    if (!r.ok) throw new ErrorDatos('zonas de mapa', codigoError(r.cuerpo));
    return filas<Puertos009.ZonaMapa>(r.cuerpo);
  }

  async areaDeObra(cui: string): Promise<AreaObra | undefined> {
    const r = await this.#cliente.pedir(
      'GET',
      'obras',
      consulta({
        select: 'cui,estado,area',
        cui: `eq.${cui}`,
        estado: 'in.(activa,terminada)',
        limit: '1',
      }),
    );
    if (!r.ok) throw new ErrorDatos('el área de la obra', codigoError(r.cuerpo));
    const [obra] = filas<AreaObra>(r.cuerpo);

    return obra?.estado === 'activa' || obra?.estado === 'terminada' ? obra : undefined;
  }

  async porCodigo(codigo: string): Promise<PuntoFoto | undefined> {
    const r = await this.#cliente.pedir(
      'GET',
      'puntos_foto',
      consulta({ select: COLUMNAS_PUNTO, codigo: `eq.${codigo}`, limit: '1' }),
    );
    if (!r.ok) throw new ErrorDatos('la lectura del punto', codigoError(r.cuerpo));
    const [fila] = filas<FilaPunto>(r.cuerpo);
    if (!fila) return undefined;
    const punto = aPunto(fila);
    if (punto.municipalidadId) return punto;
    const obra = await this.#cliente.pedir(
      'GET',
      'obras',
      consulta({ select: 'municipalidad_id', id: `eq.${fila.obra_id}`, limit: '1' }),
    );
    if (!obra.ok) throw new ErrorDatos('la municipalidad de la obra', codigoError(obra.cuerpo));
    const [filaObra] = filas<{ municipalidad_id?: string }>(obra.cuerpo);
    return filaObra?.municipalidad_id
      ? { ...punto, municipalidadId: filaObra.municipalidad_id }
      : punto;
  }

  async porId(id: string): Promise<PuntoFoto | undefined> {
    if (!UUID.test(id)) return undefined;
    const r = await this.#cliente.pedir(
      'GET',
      'puntos_foto',
      consulta({ select: COLUMNAS_PUNTO, id: `eq.${id}`, limit: '1' }),
    );
    if (!r.ok) throw new ErrorDatos('la lectura del punto', codigoError(r.cuerpo));
    const [fila] = filas<FilaPunto>(r.cuerpo);
    if (!fila) return undefined;
    const punto = aPunto(fila);
    if (punto.municipalidadId) return punto;
    const obra = await this.#cliente.pedir(
      'GET',
      'obras',
      consulta({ select: 'municipalidad_id', id: `eq.${fila.obra_id}`, limit: '1' }),
    );
    if (!obra.ok) throw new ErrorDatos('la municipalidad de la obra', codigoError(obra.cuerpo));
    const [filaObra] = filas<{ municipalidad_id?: string }>(obra.cuerpo);
    return filaObra?.municipalidad_id
      ? { ...punto, municipalidadId: filaObra.municipalidad_id }
      : punto;
  }

  async fichaPublica(codigo: string): Promise<FichaPunto | undefined> {
    const r = await this.#cliente.pedir(
      'GET',
      'v_puntos_publicos',
      consulta({ select: COLUMNAS_FICHA, codigo: `eq.${codigo}`, limit: '1' }),
    );
    if (!r.ok) throw new ErrorDatos('la lectura de la ficha del punto', codigoError(r.cuerpo));
    const [fila] = filas<FilaFicha>(r.cuerpo);
    return fila ? aFicha(fila) : undefined;
  }

  async listarFichasEnBbox(
    rectangulo: RectanguloMapa,
    limite: number,
  ): Promise<readonly FichaPunto[]> {
    const q = consulta({
      select: COLUMNAS_FICHA,
      estado: 'eq.activo',
      order: 'codigo.asc',
      limit: String(limite),
    });
    q.append('lng', `gte.${rectangulo.oeste}`);
    q.append('lng', `lte.${rectangulo.este}`);
    q.append('lat', `gte.${rectangulo.sur}`);
    q.append('lat', `lte.${rectangulo.norte}`);
    const r = await this.#cliente.pedir('GET', 'v_puntos_publicos', q);
    if (!r.ok) throw new ErrorDatos('la lista de puntos del mapa', codigoError(r.cuerpo));
    return filas<FilaFicha>(r.cuerpo).map(aFicha);
  }
}

// ---------------------------------------------------------------------------------------------

const COLUMNAS_CAPTURA =
  'id,punto_id,capturada_en,enviada_en,modo_guia,captura_manual,ubicacion_imprecisa,enviada_desde_cola,id_anonimo_dia,estado,objeto,zonas_auto,zonas_vecino,version_detectores_tel,placas_bajo_meta,zonas_servidor,corregida_en_servidor,version_detectores_srv,revisada_en';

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

export class RepositorioCapturasPostgrest implements RepositorioCapturas {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async reservar(c: NuevaCaptura): Promise<ResultadoReserva> {
    const r = await this.#cliente.pedir(
      'POST',
      'capturas',
      consulta({ select: COLUMNAS_CAPTURA }),
      {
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
      },
      'return=representation',
    );
    if (r.estado === 409 || codigoError(r.cuerpo) === UNICIDAD) {
      return { ok: false, motivo: 'ya_capturado_hoy' };
    }
    const [fila] = filas<FilaCaptura>(r.cuerpo);
    if (!r.ok || !fila) throw new ErrorDatos('la reserva de la captura', codigoError(r.cuerpo));
    return { ok: true, captura: aCaptura(fila) };
  }

  async obtener(id: string): Promise<Captura | undefined> {
    if (!UUID.test(id)) return undefined;
    const r = await this.#cliente.pedir(
      'GET',
      'capturas',
      consulta({ select: COLUMNAS_CAPTURA, id: `eq.${id}`, limit: '1' }),
    );
    if (!r.ok) throw new ErrorDatos('la lectura de la captura', codigoError(r.cuerpo));
    const [fila] = filas<FilaCaptura>(r.cuerpo);
    return fila ? aCaptura(fila) : undefined;
  }

  async delIdAnonimo(puntoId: string, idAnonimoDia: string): Promise<Captura | undefined> {
    if (!UUID.test(puntoId)) return undefined;
    const r = await this.#cliente.pedir(
      'GET',
      'capturas',
      consulta({
        select: COLUMNAS_CAPTURA,
        punto_id: `eq.${puntoId}`,
        id_anonimo_dia: `eq.${idAnonimoDia}`,
        limit: '1',
      }),
    );
    if (!r.ok) throw new ErrorDatos('la búsqueda de la captura del día', codigoError(r.cuerpo));
    const [fila] = filas<FilaCaptura>(r.cuerpo);
    return fila ? aCaptura(fila) : undefined;
  }

  async vencerReservas(antesDe: Date): Promise<number> {
    const r = await this.#cliente.pedir(
      'PATCH',
      'capturas',
      consulta({
        estado: 'eq.reservada',
        enviada_en: `lt.${antesDe.toISOString()}`,
        select: 'id',
      }),
      { estado: 'vencida' },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el vencimiento de reservas', codigoError(r.cuerpo));
    return filas(r.cuerpo).length;
  }

  async cambiarEstado(id: string, de: EstadoCaptura, a: EstadoCaptura): Promise<boolean> {
    if (!UUID.test(id)) return false;
    const r = await this.#cliente.pedir(
      'PATCH',
      'capturas',
      consulta({ id: `eq.${id}`, estado: `eq.${de}`, select: 'id' }),
      { estado: a },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el cambio de estado de la captura', codigoError(r.cuerpo));
    return filas(r.cuerpo).length === 1;
  }

  async pendientesRevision(): Promise<readonly Captura[]> {
    const r = await this.#cliente.pedir(
      'GET',
      'capturas',
      consulta({
        select: COLUMNAS_CAPTURA,
        estado: 'eq.en_cuarentena',
        revisada_en: 'is.null',
        order: 'enviada_en.asc',
      }),
    );
    if (!r.ok) throw new ErrorDatos('la lista de revisiones pendientes', codigoError(r.cuerpo));
    return filas<FilaCaptura>(r.cuerpo).map(aCaptura);
  }

  async guardarRevision(id: string, revision: RevisionCaptura): Promise<boolean> {
    if (!UUID.test(id)) return false;
    const r = await this.#cliente.pedir(
      'PATCH',
      'capturas',
      consulta({
        id: `eq.${id}`,
        estado: 'eq.en_cuarentena',
        revisada_en: 'is.null',
        select: 'id',
      }),
      {
        estado: 'revisada',
        objeto: revision.objeto,
        zonas_servidor: revision.zonasServidor,
        corregida_en_servidor: revision.corregidaEnServidor,
        version_detectores_srv: revision.versionDetectoresSrv,
        revisada_en: revision.revisadaEn.toISOString(),
        ...(revision.placasBajoMeta !== undefined && { placas_bajo_meta: revision.placasBajoMeta }),
      },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el guardado de la revisión', codigoError(r.cuerpo));
    return filas(r.cuerpo).length === 1;
  }
}

// ---------------------------------------------------------------------------------------------

function aHexBytea(b: Uint8Array): string {
  return `\\x${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`;
}

function deHexBytea(texto: string): Uint8Array {
  const hex = texto.startsWith('\\x') ? texto.slice(2) : texto;
  if (/^(?:[0-9a-f]{2})*$/i.test(hex) && hex.length === 64) {
    const b = new Uint8Array(32);
    for (let i = 0; i < 32; i++) b[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return b;
  }
  const bruto = Buffer.from(texto, 'base64');
  if (bruto.length === 32) return new Uint8Array(bruto);
  throw new ErrorDatos('la lectura de la clave', 'bytea');
}

/** Tabla `claves_rotativas` (D-07): solo `service_role` la lee. */
export class ProveedorClavesPostgrest implements ProveedorClaves {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async claveDelPeriodo(
    ambito: AmbitoClave,
    periodo: string,
    borrarDespuesDe: Date,
  ): Promise<Uint8Array> {
    const nueva = crypto.getRandomValues(new Uint8Array(32));
    const alta = await this.#cliente.pedir(
      'POST',
      'claves_rotativas',
      consulta({ on_conflict: 'ambito,periodo' }),
      {
        ambito,
        periodo,
        clave: aHexBytea(nueva),
        borrar_despues_de: borrarDespuesDe.toISOString(),
      },
      'resolution=ignore-duplicates,return=minimal',
    );
    if (!alta.ok && alta.estado !== 409) {
      throw new ErrorDatos('el alta de la clave', codigoError(alta.cuerpo));
    }

    const r = await this.#cliente.pedir(
      'GET',
      'claves_rotativas',
      consulta({
        select: 'clave',
        ambito: `eq.${ambito}`,
        periodo: `eq.${periodo}`,
        limit: '1',
      }),
    );
    const [fila] = filas<{ clave: string }>(r.cuerpo);
    if (!r.ok || !fila) throw new ErrorDatos('la lectura de la clave', codigoError(r.cuerpo));
    return deHexBytea(fila.clave);
  }

  async borrarVencidas(ahora: Date): Promise<number> {
    const r = await this.#cliente.pedir(
      'DELETE',
      'claves_rotativas',
      consulta({ borrar_despues_de: `lt.${ahora.toISOString()}` }),
      undefined,
      'count=exact',
    );
    if (!r.ok) throw new ErrorDatos('el borrado de claves vencidas', codigoError(r.cuerpo));
    return conteo(r.cabeceras, r.cuerpo);
  }
}

/** Detectores vigentes (002/data-model.md). La lectura pública la usa el servidor. */
export class RepositorioDetectoresPostgrest implements RepositorioDetectores {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async vigentes(): Promise<readonly DetectorPublicado[]> {
    const r = await this.#cliente.pedir(
      'GET',
      'detectores',
      consulta({ select: 'nombre,version,bajo_meta', estado: 'eq.vigente' }),
    );
    if (!r.ok) throw new ErrorDatos('la lectura de los detectores', codigoError(r.cuerpo));
    return filas<{ nombre: DetectorPublicado['nombre']; version: string; bajo_meta: boolean }>(
      r.cuerpo,
    ).map((fila) => ({
      nombre: fila.nombre,
      version: fila.version,
      bajoMeta: fila.bajo_meta,
    }));
  }
}

/** Tablas `cron_llamadas` y `cron_tareas` (ADR 0009; T027): solo `service_role` las lee. */
export class RegistroCronPostgrest implements RegistroCron {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async registrarLlamada(ventana: Date): Promise<number> {
    const alta = await this.#cliente.pedir(
      'POST',
      'cron_llamadas',
      new URLSearchParams(),
      { ventana: ventana.toISOString() },
      'return=minimal',
    );
    if (!alta.ok)
      throw new ErrorDatos('el registro de la llamada al cron', codigoError(alta.cuerpo));

    const r = await this.#cliente.pedir(
      'GET',
      'cron_llamadas',
      consulta({ select: 'id', ventana: `eq.${ventana.toISOString()}` }),
      undefined,
      'count=exact',
    );
    if (!r.ok) throw new ErrorDatos('el conteo de llamadas al cron', codigoError(r.cuerpo));
    return conteo(r.cabeceras, r.cuerpo);
  }

  async reservarTarea(tarea: string, ventana: Date): Promise<boolean> {
    const r = await this.#cliente.pedir(
      'POST',
      'cron_tareas',
      consulta({ on_conflict: 'tarea,ventana', select: 'tarea' }),
      { tarea, ventana: ventana.toISOString() },
      'resolution=ignore-duplicates,return=representation',
    );
    if (!r.ok) throw new ErrorDatos('la reserva de la tarea del cron', codigoError(r.cuerpo));
    return filas(r.cuerpo).length > 0;
  }

  async liberarTarea(tarea: string, ventana: Date): Promise<void> {
    const r = await this.#cliente.pedir(
      'DELETE',
      'cron_tareas',
      consulta({ tarea: `eq.${tarea}`, ventana: `eq.${ventana.toISOString()}` }),
    );
    if (!r.ok) throw new ErrorDatos('la liberación de la tarea del cron', codigoError(r.cuerpo));
  }

  async borrarAnteriores(ventana: Date): Promise<void> {
    for (const tabla of ['cron_llamadas', 'cron_tareas'] as const) {
      const r = await this.#cliente.pedir(
        'DELETE',
        tabla,
        consulta({ ventana: `lt.${ventana.toISOString()}` }),
      );
      if (!r.ok) throw new ErrorDatos(`el borrado de ${tabla} anteriores`, codigoError(r.cuerpo));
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

export class RepositorioTemasPostgrest implements RepositorioTemas {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async activosDe(municipalidadId: string): Promise<readonly Tema[]> {
    if (!UUID.test(municipalidadId)) return [];
    const r = await this.#cliente.pedir(
      'GET',
      'temas',
      consulta({
        select: 'id,municipalidad_id,texto_es,texto_en,orden,estado',
        municipalidad_id: `eq.${municipalidadId}`,
        estado: 'eq.activo',
        order: 'orden.asc',
      }),
    );
    if (!r.ok) throw new ErrorDatos('la lectura de temas', codigoError(r.cuerpo));
    return filas<FilaTema>(r.cuerpo).map((f) => ({
      id: f.id,
      municipalidadId: f.municipalidad_id,
      textoEs: f.texto_es,
      textoEn: f.texto_en,
      orden: f.orden,
      estado: f.estado,
    }));
  }

  async guardar(tema: Tema): Promise<void> {
    const r = await this.#cliente.pedir(
      'POST',
      'temas',
      consulta({ on_conflict: 'id' }),
      {
        id: tema.id,
        municipalidad_id: tema.municipalidadId,
        texto_es: tema.textoEs,
        texto_en: tema.textoEn,
        orden: tema.orden,
        estado: tema.estado,
      },
      'resolution=merge-duplicates,return=minimal',
    );
    if (!r.ok) throw new ErrorDatos('el guardado del tema', codigoError(r.cuerpo));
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
  'id,punto_id,obra_id,semana,calificacion,temas,comentario,comentario_tuvo_ocultamiento,estado_comentario,id_anonimo_semana,estado,grupo_id,creada_en';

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

export class RepositorioOpinionesPostgrest implements RepositorioOpiniones {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async registrar(datos: NuevaOpinion): Promise<ResultadoOpinion> {
    const r = await this.#cliente.pedir(
      'POST',
      'opiniones',
      consulta({ select: COLUMNAS_OPINION }),
      {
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
      },
      'return=representation',
    );
    if (r.estado === 409 || codigoError(r.cuerpo) === UNICIDAD) {
      return { ok: false, motivo: 'ya_opino_esta_semana' };
    }
    const [fila] = filas<FilaOpinion>(r.cuerpo);
    if (!r.ok || !fila) throw new ErrorDatos('el registro de la opinión', codigoError(r.cuerpo));
    return { ok: true, opinion: aOpinion(fila) };
  }

  async obtener(id: string): Promise<Opinion | undefined> {
    if (!UUID.test(id)) return undefined;
    const r = await this.#cliente.pedir(
      'GET',
      'opiniones',
      consulta({ select: COLUMNAS_OPINION, id: `eq.${id}`, limit: '1' }),
    );
    if (!r.ok) throw new ErrorDatos('la lectura de la opinión', codigoError(r.cuerpo));
    const [fila] = filas<FilaOpinion>(r.cuerpo);
    return fila ? aOpinion(fila) : undefined;
  }

  async contarPorPunto(puntoId: string): Promise<number> {
    if (!UUID.test(puntoId)) return 0;
    const r = await this.#cliente.pedir(
      'GET',
      'opiniones',
      consulta({ select: 'id', punto_id: `eq.${puntoId}` }),
      undefined,
      'count=exact',
    );
    if (!r.ok) throw new ErrorDatos('el conteo de opiniones', codigoError(r.cuerpo));
    return conteo(r.cabeceras, r.cuerpo);
  }

  async porIdAnonimoSemana(idAnonimoSemana: string): Promise<Opinion | undefined> {
    const r = await this.#cliente.pedir(
      'GET',
      'opiniones',
      consulta({
        select: COLUMNAS_OPINION,
        id_anonimo_semana: `eq.${idAnonimoSemana}`,
        limit: '1',
      }),
    );
    if (!r.ok) throw new ErrorDatos('la búsqueda de la opinión semanal', codigoError(r.cuerpo));
    const [fila] = filas<FilaOpinion>(r.cuerpo);
    return fila ? aOpinion(fila) : undefined;
  }

  async listarDelPunto(puntoId: string): Promise<readonly Opinion[]> {
    if (!UUID.test(puntoId)) return [];
    const r = await this.#cliente.pedir(
      'GET',
      'opiniones',
      consulta({ select: COLUMNAS_OPINION, punto_id: `eq.${puntoId}` }),
    );
    if (!r.ok) throw new ErrorDatos('el listado de opiniones del punto', codigoError(r.cuerpo));
    return filas<FilaOpinion>(r.cuerpo).map(aOpinion);
  }

  async asignarGrupo(
    ids: readonly string[],
    grupoId: string | null,
    estado: EstadoOpinion,
  ): Promise<void> {
    const validos = ids.filter((id) => UUID.test(id));
    if (validos.length === 0) return;
    const r = await this.#cliente.pedir(
      'PATCH',
      'opiniones',
      consulta({ id: `in.(${validos.join(',')})` }),
      { grupo_id: grupoId, estado },
      'return=minimal',
    );
    if (!r.ok) throw new ErrorDatos('la marca del grupo de opiniones', codigoError(r.cuerpo));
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

/** Lee las vistas públicas de resultados. El servidor usa `service_role`; las vistas ya aplican el mínimo. */
export class RepositorioResultadosPostgrest implements RepositorioResultados {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async #ventana(): Promise<string> {
    const r = await this.#cliente.pedir(
      'GET',
      'parametros_defecto',
      consulta({ select: 'valor', clave: 'eq.opinion.ventana_semanas', limit: '1' }),
    );
    const [fila] = filas<{ valor: unknown }>(r.cuerpo);
    const semanas = typeof fila?.valor === 'number' ? fila.valor : 4;
    return `ultimas_${semanas}_semanas`;
  }

  async porPunto(puntoId: string): Promise<ResultadoPublico | undefined> {
    if (!UUID.test(puntoId)) return undefined;
    const r = await this.#cliente.pedir(
      'GET',
      'v_resultado_punto',
      consulta({
        select: 'punto_id,base,pocas_opiniones,promedio,distribucion,temas_top',
        punto_id: `eq.${puntoId}`,
        limit: '1',
      }),
    );
    if (!r.ok) throw new ErrorDatos('el resultado del punto', codigoError(r.cuerpo));
    const [fila] = filas<FilaResultado>(r.cuerpo);
    return fila ? aResultado(fila, await this.#ventana()) : undefined;
  }

  async porObra(obraId: string): Promise<ResultadoObra | undefined> {
    if (!UUID.test(obraId)) return undefined;
    const r = await this.#cliente.pedir(
      'GET',
      'v_resultado_obra',
      consulta({
        select: 'obra_id,base,pocas_opiniones,promedio,distribucion,temas_top',
        obra_id: `eq.${obraId}`,
        limit: '1',
      }),
    );
    if (!r.ok) throw new ErrorDatos('el resultado de la obra', codigoError(r.cuerpo));
    const [fila] = filas<FilaResultado>(r.cuerpo);
    if (!fila) return undefined;
    const t = await this.#cliente.pedir(
      'GET',
      'v_tendencia_semanal',
      consulta({
        select: 'semana,base,pocas_opiniones,promedio',
        obra_id: `eq.${obraId}`,
        punto_id: 'is.null',
        order: 'semana.asc',
      }),
    );
    if (!t.ok) throw new ErrorDatos('la tendencia de la obra', codigoError(t.cuerpo));
    const tendencia: SemanaResultado[] = filas<FilaTendencia>(t.cuerpo).map((s) => ({
      semana: s.semana,
      base: s.base,
      pocasOpiniones: s.pocas_opiniones,
      promedio: numeroONulo(s.promedio),
    }));
    return { ...aResultado(fila, await this.#ventana()), tendencia };
  }

  async obraPorCui(cui: string): Promise<string | undefined> {
    if (!PATRON_CUI.test(cui)) return undefined;
    const r = await this.#cliente.pedir(
      'GET',
      'obras',
      consulta({ select: 'id', cui: `eq.${cui}`, limit: '1' }),
    );
    if (!r.ok) throw new ErrorDatos('la obra por CUI', codigoError(r.cuerpo));
    const [fila] = filas<{ id: string }>(r.cuerpo);
    return fila?.id;
  }
}

interface FilaHuella {
  opinion_id: string;
  huella_red: string;
  id_anonimo_semana: string;
  borrar_despues_de: string;
}

/** Tabla `huellas_opinion`: solo `service_role` (FR-019). */
export class RepositorioHuellasPostgrest implements RepositorioHuellas {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async guardar(huella: HuellaOpinion): Promise<void> {
    const r = await this.#cliente.pedir(
      'POST',
      'huellas_opinion',
      consulta({ on_conflict: 'opinion_id' }),
      {
        opinion_id: huella.opinionId,
        huella_red: huella.huellaRed,
        id_anonimo_semana: huella.idAnonimoSemana,
        borrar_despues_de: huella.borrarDespuesDe.toISOString(),
      },
      'resolution=merge-duplicates,return=minimal',
    );
    if (!r.ok) throw new ErrorDatos('el guardado de la huella', codigoError(r.cuerpo));
  }

  async obtener(opinionId: string): Promise<HuellaOpinion | undefined> {
    if (!UUID.test(opinionId)) return undefined;
    const r = await this.#cliente.pedir(
      'GET',
      'huellas_opinion',
      consulta({
        select: 'opinion_id,huella_red,id_anonimo_semana,borrar_despues_de',
        opinion_id: `eq.${opinionId}`,
        limit: '1',
      }),
    );
    if (!r.ok) throw new ErrorDatos('la lectura de la huella', codigoError(r.cuerpo));
    const [fila] = filas<FilaHuella>(r.cuerpo);
    if (!fila) return undefined;
    return {
      opinionId: fila.opinion_id,
      huellaRed: fila.huella_red,
      idAnonimoSemana: fila.id_anonimo_semana,
      borrarDespuesDe: new Date(fila.borrar_despues_de),
    };
  }

  async borrarVencidas(ahora: Date): Promise<number> {
    const r = await this.#cliente.pedir(
      'DELETE',
      'huellas_opinion',
      consulta({ borrar_despues_de: `lte.${ahora.toISOString()}`, select: 'opinion_id' }),
      undefined,
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el borrado de huellas vencidas', codigoError(r.cuerpo));
    return filas(r.cuerpo).length;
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
  'id,punto_id,dia,calificacion,temas,cantidad,redes,telefonos,estado,decidido_por,decidido_en';

/** Tabla `grupos_sospechosos` (FR-011, FR-012). */
export class RepositorioGruposPostgrest implements RepositorioGrupos {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async guardar(grupo: GrupoSospechoso): Promise<GrupoSospechoso> {
    const r = await this.#cliente.pedir(
      'POST',
      'grupos_sospechosos',
      consulta({ on_conflict: 'id', select: COLUMNAS_GRUPO }),
      {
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
      },
      'resolution=merge-duplicates,return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el guardado del grupo', codigoError(r.cuerpo));
    const [fila] = filas<FilaGrupo>(r.cuerpo);
    if (!fila) throw new ErrorDatos('el guardado del grupo', codigoError(r.cuerpo));
    return aGrupo(fila);
  }

  async delPunto(puntoId: string): Promise<readonly GrupoSospechoso[]> {
    if (!UUID.test(puntoId)) return [];
    const r = await this.#cliente.pedir(
      'GET',
      'grupos_sospechosos',
      consulta({ select: COLUMNAS_GRUPO, punto_id: `eq.${puntoId}` }),
    );
    if (!r.ok) throw new ErrorDatos('el listado de grupos', codigoError(r.cuerpo));
    return filas<FilaGrupo>(r.cuerpo).map(aGrupo);
  }

  async decidir(
    id: string,
    estado: Exclude<EstadoGrupo, 'separado'>,
    decididoPor: string,
    decididoEn: Date,
  ): Promise<boolean> {
    if (!UUID.test(id)) return false;
    const r = await this.#cliente.pedir(
      'PATCH',
      'grupos_sospechosos',
      consulta({ id: `eq.${id}`, select: 'id' }),
      {
        estado,
        decidido_por: decididoPor,
        decidido_en: decididoEn.toISOString(),
      },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('la decisión del grupo', codigoError(r.cuerpo));
    return filas(r.cuerpo).length === 1;
  }
}

export class RepositorioPanelPostgrest implements RepositorioPanel {
  readonly #cliente: ClientePostgrest;
  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }
  async #pedir(
    metodo: string,
    tabla: string,
    filtros: Record<string, string>,
    cuerpo?: unknown,
    prefer?: string,
    actorId?: string,
  ) {
    const r = await this.#cliente.pedir(
      metodo,
      tabla,
      new URLSearchParams(filtros),
      cuerpo,
      prefer,
      actorId,
    );
    if (!r.ok) throw new ErrorDatos(tabla, codigoError(r.cuerpo));
    return r.cuerpo;
  }
  async perfil(id: string) {
    const cuerpo = await this.#pedir('GET', 'perfil_sesion_panel', { id: 'eq.' + id });
    return filas<PerfilPanel>(cuerpo)[0] ?? null;
  }
  async actividad(id: string) {
    const cuerpo = await this.#pedir('GET', 'actividad_panel', {
      funcionario_id: 'eq.' + id,
      select: 'inicio,ultimo_uso',
    });
    const fila = filas<{ inicio: string; ultimo_uso: string }>(cuerpo)[0];
    return fila ? { inicio: new Date(fila.inicio), ultimoUso: new Date(fila.ultimo_uso) } : null;
  }
  async registrar(id: string, a: ActividadPanel) {
    await this.#pedir(
      'POST',
      'actividad_panel',
      { on_conflict: 'funcionario_id' },
      { funcionario_id: id, inicio: a.inicio.toISOString(), ultimo_uso: a.ultimoUso.toISOString() },
      'resolution=merge-duplicates',
    );
  }
  async activar(id: string) {
    await this.#pedir(
      'PATCH',
      'funcionarios',
      { id: 'eq.' + id, estado: 'eq.invitado' },
      { estado: 'activo' },
    );
  }
  async auditar(entrada: EntradaAuditoriaNueva) {
    await this.#pedir('POST', 'auditoria', {}, entrada);
  }
  async reiniciarDemostracion(): Promise<number> {
    const cuerpo = await this.#pedir('POST', 'rpc/reiniciar_demostracion', {}, {});
    return typeof cuerpo === 'number' ? cuerpo : 0;
  }
  async obras(municipalidadId: string): Promise<readonly ObraPanel[]> {
    const cuerpo = await this.#pedir('GET', 'v_panel_obras', {
      municipalidad_id: 'eq.' + municipalidadId,
      select: 'id,nombre',
      order: 'nombre.asc',
    });
    return filas<ObraPanel>(cuerpo);
  }
  async obra(
    municipalidadId: string,
    obraId: string,
    sensibles = false,
  ): Promise<DatosObraPanel | null> {
    const cuerpo = await this.#pedir('GET', 'v_panel_obras', {
      municipalidad_id: 'eq.' + municipalidadId,
      id: 'eq.' + obraId,
      select: 'id,nombre,dias_sin_fotos,fotos_pendientes,comentarios_pendientes',
    });
    const fila = filas<{
      id: string;
      nombre: string;
      dias_sin_fotos: number;
      fotos_pendientes: number;
      comentarios_pendientes: number;
    }>(cuerpo)[0];
    if (!fila) return null;
    const puntosCuerpo = await this.#pedir('GET', 'v_panel_puntos_obra', {
      municipalidad_id: 'eq.' + municipalidadId,
      obra_id: 'eq.' + obraId,
      select: 'id,nombre,ultima_foto',
      order: 'nombre.asc',
    });
    const puntos = filas<{ id: string; nombre: string; ultima_foto: string | null }>(
      puntosCuerpo,
    ).map((p) => ({
      id: p.id,
      nombre: p.nombre,
      ultimaFoto: p.ultima_foto ? new Date(p.ultima_foto) : null,
    }));
    const gruposCuerpo = await this.#pedir('GET', 'v_panel_grupos_obra', {
      municipalidad_id: 'eq.' + municipalidadId,
      obra_id: 'eq.' + obraId,
      select: 'id,cantidad,dia',
      order: 'dia.desc',
      limit: '1',
    });
    const grupo = filas<{ id: string; cantidad: number; dia: string }>(gruposCuerpo)[0] ?? null;
    // 006 T056: casos sin respuesta aprobada; sin los sensibles si quien mira no los puede ver.
    const casosCuerpo = await this.#pedir('GET', 'v_panel_casos', {
      municipalidad_id: 'eq.' + municipalidadId,
      obra_id: 'eq.' + obraId,
      estado: 'in.(abierto,en_revision,atencion_personal)',
      ...(!sensibles && { via: 'eq.consulta', marca: 'is.null' }),
      select: 'id',
    });
    const preguntas = filas<{ id: string }>(casosCuerpo).length;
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
    const cuerpo = await this.#pedir('GET', 'v_panel_cola_fotos', {
      municipalidad_id: 'eq.' + municipalidadId,
      obra_id: 'eq.' + obraId,
      select:
        'id,punto_id,punto_nombre,capturada_en,captura_manual,ubicacion_imprecisa,corregida_en_servidor,objeto,cuarentena_max_dias,aviso_por_vencer_dias,vence_en,por_vencer',
    });
    return filas<{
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
    }>(cuerpo).map((f) => ({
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
    const cuerpo = await this.#pedir('GET', 'v_panel_captura', {
      municipalidad_id: 'eq.' + municipalidadId,
      id: 'eq.' + capturaId,
      select: 'id,obra_id,municipalidad_id,punto_id,estado,objeto,revisada_en,nota_rechazo_max',
    });
    const f = filas<{
      id: string;
      obra_id: string;
      municipalidad_id: string;
      punto_id: string;
      estado: CapturaParaModerar['estado'];
      objeto: string;
      revisada_en: string | null;
      nota_rechazo_max: number;
    }>(cuerpo)[0];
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
    const cuerpo = await this.#pedir(
      'PATCH',
      'capturas',
      { id: 'eq.' + capturaId, estado: 'eq.revisada', select: 'id' },
      {
        estado: 'aprobada',
        objeto: datos.objeto,
        moderada_por: actor.funcionarioId,
        moderada_en: datos.moderadaEn.toISOString(),
      },
      'return=representation',
      actor.funcionarioId,
    );
    return filas(cuerpo).length === 1;
  }
  async retirarCaptura(
    _actor: ActorPanel,
    capturaId: string,
    datos: { readonly motivo: string; readonly municipalidadId: string },
  ): Promise<boolean> {
    // Como service_role: la política de la moderación solo deja actualizar capturas `revisada`.
    const propia = await this.#pedir('GET', 'v_panel_capturas_aprobadas', {
      id: 'eq.' + capturaId,
      municipalidad_id: 'eq.' + datos.municipalidadId,
      select: 'id',
    });
    if (filas(propia).length !== 1) return false;
    const cuerpo = await this.#pedir(
      'PATCH',
      'capturas',
      { id: 'eq.' + capturaId, estado: 'eq.aprobada', select: 'id' },
      { estado: 'retirada', nota_interna: datos.motivo },
      'return=representation',
    );
    return filas(cuerpo).length === 1;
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
    const cuerpo = await this.#pedir(
      'PATCH',
      'capturas',
      { id: 'eq.' + capturaId, estado: 'eq.revisada', select: 'id' },
      {
        estado: 'rechazada',
        motivo_rechazo: datos.motivo,
        nota_interna: datos.notaInterna,
        moderada_por: actor.funcionarioId,
        moderada_en: datos.moderadaEn.toISOString(),
      },
      'return=representation',
      actor.funcionarioId,
    );
    return filas(cuerpo).length === 1;
  }
  async comentariosPendientes(
    municipalidadId: string,
    obraId: string,
  ): Promise<readonly ComentarioPendiente[]> {
    const obraCuerpo = await this.#pedir('GET', 'v_panel_obras', {
      municipalidad_id: 'eq.' + municipalidadId,
      id: 'eq.' + obraId,
      select: 'id',
    });
    if (filas(obraCuerpo).length === 0) return [];
    const cuerpo = await this.#pedir('GET', 'opiniones', {
      obra_id: 'eq.' + obraId,
      estado_comentario: 'eq.pendiente',
      comentario: 'not.is.null',
      select: 'id,punto_id,semana,calificacion,comentario,comentario_tuvo_ocultamiento,creada_en',
      order: 'creada_en.asc',
    });
    const lista = filas<{
      id: string;
      punto_id: string;
      semana: string;
      calificacion: Calificacion;
      comentario: string;
      comentario_tuvo_ocultamiento: boolean;
      creada_en: string;
    }>(cuerpo);
    if (lista.length === 0) return [];
    const puntosCuerpo = await this.#pedir('GET', 'v_panel_puntos_obra', {
      municipalidad_id: 'eq.' + municipalidadId,
      obra_id: 'eq.' + obraId,
      select: 'id,nombre',
    });
    const nombres = new Map(
      filas<{ id: string; nombre: string }>(puntosCuerpo).map((p) => [p.id, p.nombre]),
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
    const cuerpo = await this.#pedir('GET', 'opiniones', {
      id: 'eq.' + opinionId,
      comentario: 'not.is.null',
      select: 'id,obra_id,estado_comentario',
    });
    const f = filas<{
      id: string;
      obra_id: string;
      estado_comentario: EstadoComentario | null;
    }>(cuerpo)[0];
    if (!f) return null;
    const obraCuerpo = await this.#pedir('GET', 'v_panel_obras', {
      municipalidad_id: 'eq.' + municipalidadId,
      id: 'eq.' + f.obra_id,
      select: 'id',
    });
    if (filas(obraCuerpo).length === 0) return null;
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
    const cuerpo = await this.#pedir(
      'PATCH',
      'opiniones',
      { id: 'eq.' + opinionId, estado_comentario: 'eq.pendiente', select: 'id' },
      { estado_comentario: decision },
      'return=representation',
      actor.funcionarioId,
    );
    return filas(cuerpo).length === 1;
  }
  async grupoParaDecidir(
    municipalidadId: string,
    grupoId: string,
  ): Promise<GrupoParaDecidir | null> {
    const cuerpo = await this.#pedir('GET', 'v_panel_grupo', {
      municipalidad_id: 'eq.' + municipalidadId,
      id: 'eq.' + grupoId,
      select: 'id,obra_id,municipalidad_id,estado',
    });
    const f = filas<{
      id: string;
      obra_id: string;
      municipalidad_id: string;
      estado: EstadoGrupo;
    }>(cuerpo)[0];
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
    const cuerpo = await this.#pedir(
      'PATCH',
      'grupos_sospechosos',
      { id: 'eq.' + grupoId, estado: 'eq.separado', select: 'id' },
      {
        estado: datos.decision,
        decidido_por: actor.funcionarioId,
        decidido_en: datos.decididoEn.toISOString(),
      },
      'return=representation',
      actor.funcionarioId,
    );
    return filas(cuerpo).length === 1;
  }
  async anonimizarAuditoria(ahora: Date): Promise<number> {
    const cuerpo = await this.#pedir(
      'POST',
      'rpc/anonimizar_auditoria',
      {},
      {
        p_ahora: ahora.toISOString(),
      },
    );
    return typeof cuerpo === 'number' ? cuerpo : 0;
  }
  async auditoria(
    municipalidadId: string,
    filtros: FiltrosAuditoria,
  ): Promise<readonly EntradaAuditoria[]> {
    const params: Record<string, string> = {
      municipalidad_id: 'eq.' + municipalidadId,
      select:
        'id,persona_id,persona_nombre,accion,elemento_tipo,elemento_id,motivo,nota_interna,creada_en',
      order: 'creada_en.desc',
      limit: '200',
    };
    if (filtros.obraId) params['obra_id'] = 'eq.' + filtros.obraId;
    if (filtros.personaId) params['persona_id'] = 'eq.' + filtros.personaId;
    if (filtros.accion) params['accion'] = 'eq.' + filtros.accion;
    const cuerpo = await this.#pedir('GET', 'v_panel_auditoria', params);
    return filas<{
      id: string;
      persona_id: string | null;
      persona_nombre: string | null;
      accion: string;
      elemento_tipo: EntradaAuditoria['elementoTipo'];
      elemento_id: string | null;
      motivo: string | null;
      nota_interna: string | null;
      creada_en: string;
    }>(cuerpo).map((f) => ({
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
    const cuerpo = await this.#pedir('GET', 'v_panel_funcionarios', {
      municipalidad_id: 'eq.' + municipalidadId,
      select:
        'id,correo,nombre,estado,es_cuenta_demostracion,es_funcionario_prueba,creado_en,rol,asignado_en',
      order: 'creado_en.asc',
    });
    return filas<{
      id: string;
      correo: string;
      nombre: string;
      estado: FuncionarioPanel['estado'];
      es_cuenta_demostracion: boolean;
      es_funcionario_prueba: boolean;
      creado_en: string;
      rol: FuncionarioPanel['rol'];
      asignado_en: string | null;
    }>(cuerpo).map((f) => ({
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
    await this.#pedir(
      'POST',
      'funcionarios',
      {},
      {
        id: datos.id,
        municipalidad_id: datos.municipalidadId,
        correo: datos.correo,
        nombre: datos.nombre,
        estado: 'invitado',
        creado_en: datos.asignadoEn.toISOString(),
      },
    );
    await this.#pedir(
      'POST',
      'roles_funcionario',
      {},
      {
        funcionario_id: datos.id,
        municipalidad_id: datos.municipalidadId,
        rol: datos.rol,
        asignado_por: datos.asignadoPor,
        asignado_en: datos.asignadoEn.toISOString(),
      },
    );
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
    const cuerpo = await this.#pedir(
      'PATCH',
      'roles_funcionario',
      {
        municipalidad_id: 'eq.' + municipalidadId,
        funcionario_id: 'eq.' + funcionarioId,
        select: 'funcionario_id',
      },
      {
        rol: datos.rol,
        asignado_por: datos.asignadoPor,
        asignado_en: datos.asignadoEn.toISOString(),
      },
      'return=representation',
    );
    return filas(cuerpo).length === 1;
  }
  async darDeBajaFuncionario(municipalidadId: string, funcionarioId: string): Promise<boolean> {
    const cuerpo = await this.#pedir(
      'PATCH',
      'funcionarios',
      {
        municipalidad_id: 'eq.' + municipalidadId,
        id: 'eq.' + funcionarioId,
        estado: 'neq.de_baja',
        select: 'id',
      },
      { estado: 'de_baja' },
      'return=representation',
    );
    return filas(cuerpo).length === 1;
  }
  async respuestas(
    municipalidadId: string,
    obraId: string,
    soloPublicadas: boolean,
  ): Promise<readonly RespuestaPanelDatos[]> {
    const filtros: Record<string, string> = {
      municipalidad_id: 'eq.' + municipalidadId,
      obra_id: 'eq.' + obraId,
      select: COLUMNAS_RESPUESTA,
      order: 'creada_en.desc',
    };
    if (soloPublicadas) filtros['estado'] = 'eq.publicada';
    const cuerpo = await this.#pedir('GET', 'v_panel_respuestas', filtros);
    return filas<FilaRespuesta>(cuerpo).map(respuestaDesdeFila);
  }
  async respuesta(municipalidadId: string, respuestaId: string) {
    const cuerpo = await this.#pedir('GET', 'v_panel_respuestas', {
      municipalidad_id: 'eq.' + municipalidadId,
      id: 'eq.' + respuestaId,
      select: COLUMNAS_RESPUESTA,
    });
    const fila = filas<FilaRespuesta>(cuerpo)[0];
    return fila ? respuestaDesdeFila(fila) : null;
  }
  async crearRespuesta(actor: ActorPanel, nueva: NuevaRespuestaPanel) {
    await this.#pedir(
      'POST',
      'respuestas',
      {},
      {
        id: nueva.id,
        obra_id: nueva.obraId,
        texto_es: nueva.textoEs,
        cita_opinion_id: nueva.citaOpinionId,
        cita_fragmento: nueva.citaFragmento,
        captura_id: nueva.capturaId,
        creada_por: nueva.creadaPor,
        creada_en: nueva.creadaEn.toISOString(),
      },
      'return=minimal',
      actor.funcionarioId,
    );
    const cuerpo = await this.#pedir('GET', 'v_panel_respuestas', {
      id: 'eq.' + nueva.id,
      select: COLUMNAS_RESPUESTA,
    });
    const fila = filas<FilaRespuesta>(cuerpo)[0];
    if (!fila) throw new ErrorDatos('respuestas', 'PGRST116');
    return respuestaDesdeFila(fila);
  }
  async actualizarRespuesta(
    actor: ActorPanel,
    respuestaId: string,
    cambios: CambiosRespuestaPanel,
    estadosEsperados: readonly EstadoRespuestaPanel[],
  ): Promise<boolean> {
    const cuerpo = await this.#pedir(
      'PATCH',
      'respuestas',
      {
        id: 'eq.' + respuestaId,
        estado: `in.(${estadosEsperados.join(',')})`,
        select: 'id',
      },
      columnasDeCambios(cambios),
      'return=representation',
      actor.funcionarioId,
    );
    return filas(cuerpo).length === 1;
  }
  async publicarRespuesta(
    actor: ActorPanel,
    respuestaId: string,
    datos: PublicacionRespuesta,
  ): Promise<boolean> {
    const cuerpo = await this.#pedir(
      'POST',
      'rpc/publicar_respuesta',
      {},
      {
        p_id: respuestaId,
        p_publicada_en: datos.publicadaEn.toISOString(),
        p_aprobar_ingles_por: datos.aprobarInglesPor ?? null,
        p_municipalidad_id: datos.municipalidadId,
        p_clave: datos.claveIdempotencia,
        p_cuerpo: datos.cuerpoEvento,
      },
      undefined,
      actor.funcionarioId,
    );
    return cuerpo === true;
  }
  async retirarRespuesta(
    actor: ActorPanel,
    respuestaId: string,
    datos: { readonly motivo: string; readonly retiradaEn: Date },
  ): Promise<boolean> {
    const cuerpo = await this.#pedir(
      'PATCH',
      'respuestas',
      { id: 'eq.' + respuestaId, estado: 'eq.publicada', select: 'id' },
      {
        estado: 'retirada',
        retirada_en: datos.retiradaEn.toISOString(),
        motivo_retiro: datos.motivo,
      },
      'return=representation',
      actor.funcionarioId,
    );
    return filas(cuerpo).length === 1;
  }
  async comentariosAprobados(
    municipalidadId: string,
    obraId: string,
  ): Promise<readonly ComentarioAprobadoPanel[]> {
    const obra = await this.#pedir('GET', 'v_panel_obras', {
      municipalidad_id: 'eq.' + municipalidadId,
      id: 'eq.' + obraId,
      select: 'id',
    });
    if (filas(obra).length === 0) return [];
    const cuerpo = await this.#pedir('GET', 'opiniones', {
      obra_id: 'eq.' + obraId,
      estado_comentario: 'eq.aprobado',
      comentario: 'not.is.null',
      select: 'id,comentario',
      order: 'creada_en.desc',
    });
    return filas<{ id: string; comentario: string }>(cuerpo).map((f) => ({
      id: f.id,
      comentario: f.comentario,
    }));
  }
  async capturasAprobadas(
    municipalidadId: string,
    obraId: string,
  ): Promise<readonly CapturaAprobadaPanel[]> {
    const cuerpo = await this.#pedir('GET', 'v_panel_capturas_aprobadas', {
      municipalidad_id: 'eq.' + municipalidadId,
      obra_id: 'eq.' + obraId,
      select: 'id,punto_nombre',
    });
    return filas<{ id: string; punto_nombre: string | null }>(cuerpo).map((f) => ({
      id: f.id,
      ...(f.punto_nombre && { puntoNombre: f.punto_nombre }),
    }));
  }
  async publicarEnIngles(municipalidadId: string): Promise<boolean> {
    const cuerpo = await this.#pedir('GET', 'municipalidades', {
      id: 'eq.' + municipalidadId,
      select: 'publicar_en_ingles',
    });
    return filas<{ publicar_en_ingles: boolean }>(cuerpo)[0]?.publicar_en_ingles === true;
  }
  async fijarPublicarEnIngles(municipalidadId: string, valor: boolean): Promise<void> {
    await this.#pedir(
      'PATCH',
      'municipalidades',
      { id: 'eq.' + municipalidadId },
      { publicar_en_ingles: valor },
    );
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
 * Propuestas, puntos y máximo sobre PostgREST (005). Las decisiones, los puntos y el máximo van
 * con la credencial del funcionario (D-64); la cola, el cupo y la consulta por código, como
 * servicio. Los disparadores de la base hacen cumplir el máximo y las transiciones.
 */
export class RepositorioPropuestasPostgrest implements RepositorioPropuestasPanel {
  readonly #cliente: ClientePostgrest;
  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }
  async #pedir(
    metodo: string,
    tabla: string,
    filtros: Record<string, string>,
    cuerpo?: unknown,
    prefer?: string,
    actorId?: string,
  ) {
    return this.#cliente.pedir(
      metodo,
      tabla,
      new URLSearchParams(filtros),
      cuerpo,
      prefer,
      actorId,
    );
  }
  async colaPropuestas(municipalidadId: string, obraId: string) {
    const r = await this.#pedir('GET', 'v_panel_propuestas', {
      municipalidad_id: 'eq.' + municipalidadId,
      obra_id: 'eq.' + obraId,
      estado: 'eq.en_revision',
      select: COLUMNAS_PROPUESTA,
      order: 'creada_en.asc',
    });
    if (!r.ok) throw new ErrorDatos('cola de propuestas', codigoError(r.cuerpo));
    return filas<FilaPropuesta>(r.cuerpo).map(aPropuesta);
  }
  async propuestaParaDecidir(municipalidadId: string, propuestaId: string) {
    const r = await this.#pedir('GET', 'v_panel_propuestas', {
      municipalidad_id: 'eq.' + municipalidadId,
      id: 'eq.' + propuestaId,
      select: COLUMNAS_PROPUESTA,
    });
    if (!r.ok) throw new ErrorDatos('propuesta', codigoError(r.cuerpo));
    const f = filas<FilaPropuesta>(r.cuerpo)[0];
    return f ? aPropuesta(f) : null;
  }
  async contextoObra(municipalidadId: string, obraId: string) {
    const obra = await this.#pedir('GET', 'obras', {
      id: 'eq.' + obraId,
      municipalidad_id: 'eq.' + municipalidadId,
      select: 'area',
      limit: '1',
    });
    if (!obra.ok) throw new ErrorDatos('obra', codigoError(obra.cuerpo));
    const [fila] = filas<{ area: unknown }>(obra.cuerpo);
    if (!fila) return null;
    const v = await this.#cliente.pedir('POST', 'rpc/parametro_vigente', new URLSearchParams(), {
      p_clave: 'propuesta.distancia_max_m',
      p_municipalidad: municipalidadId,
      p_obra: obraId,
    });
    if (!v.ok) throw new ErrorDatos('distancia máxima', codigoError(v.cuerpo));
    const puntos = await this.#pedir('GET', 'puntos_foto', {
      obra_id: 'eq.' + obraId,
      select: 'id,codigo,nombre_publico,lat,lng,rumbo_ref,estado',
      order: 'codigo.asc',
    });
    if (!puntos.ok) throw new ErrorDatos('puntos de la obra', codigoError(puntos.cuerpo));
    return {
      area: fila.area ?? null,
      distanciaMaxM: Number(v.cuerpo),
      puntos: filas<{
        id: string;
        codigo: string;
        nombre_publico: string;
        lat: string | number;
        lng: string | number;
        rumbo_ref: number;
        estado: 'activo' | 'inactivo';
      }>(puntos.cuerpo).map((f) => ({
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
  async crearCapturaDePropuesta(actor: ActorPanelPropuestas, c: CapturaDePropuesta) {
    const r = await this.#pedir(
      'POST',
      'capturas',
      {},
      {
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
      },
      'return=minimal',
      actor.funcionarioId,
    );
    if (!r.ok) throw new ErrorDatos('captura de la propuesta', codigoError(r.cuerpo));
  }
  async fijarAreaNoCumple(propuestaId: string, valor: 'dentro' | 'lejos' | null) {
    const r = await this.#pedir(
      'PATCH',
      'propuestas_punto',
      { id: 'eq.' + propuestaId },
      { area_no_cumple: valor, area_revisar: false },
      'return=minimal',
    );
    if (!r.ok) throw new ErrorDatos('el área de la propuesta', codigoError(r.cuerpo));
  }
  async crearPunto(
    actor: ActorPanelPropuestas,
    punto: NuevoPuntoDePropuesta,
  ): Promise<ResultadoAltaPunto> {
    const r = await this.#pedir(
      'POST',
      'puntos_foto',
      {},
      {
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
      },
      'return=minimal',
      actor.funcionarioId,
    );
    if (r.ok) return 'creado';
    if (codigoError(r.cuerpo) === CHECK_VIOLATION) return 'obra_en_maximo';
    throw new ErrorDatos('alta de punto', codigoError(r.cuerpo));
  }
  async decidirPropuesta(actor: ActorPanelPropuestas, propuestaId: string, d: DecisionPropuesta) {
    const r = await this.#pedir(
      'PATCH',
      'propuestas_punto',
      { id: 'eq.' + propuestaId, estado: 'eq.en_revision', select: 'id' },
      {
        estado: d.estado,
        punto_id: d.puntoId ?? null,
        ajustada: d.estado === 'ajustada',
        ...(d.ajuste && { lat: d.ajuste.lat, lng: d.ajuste.lng, rumbo: d.ajuste.rumbo }),
        motivo_rechazo: d.motivoRechazo ?? null,
        nota_interna: d.notaInterna ?? null,
        decidida_por: actor.funcionarioId,
        decidida_en: d.decididaEn.toISOString(),
      },
      'return=representation',
      actor.funcionarioId,
    );
    if (!r.ok) throw new ErrorDatos('decisión de propuesta', codigoError(r.cuerpo));
    return filas(r.cuerpo).length === 1;
  }
  async cambiarEstadoPunto(
    actor: ActorPanelPropuestas,
    puntoId: string,
    estado: 'activo' | 'inactivo',
  ): Promise<ResultadoEstadoPunto> {
    const r = await this.#pedir(
      'PATCH',
      'puntos_foto',
      { id: 'eq.' + puntoId, select: 'id' },
      { estado },
      'return=representation',
      actor.funcionarioId,
    );
    if (!r.ok) {
      if (codigoError(r.cuerpo) === CHECK_VIOLATION) return 'obra_en_maximo';
      throw new ErrorDatos('estado del punto', codigoError(r.cuerpo));
    }
    return filas(r.cuerpo).length === 1 ? 'ok' : 'no_encontrado';
  }
  async maximoPuntos(municipalidadId: string, obraId: string): Promise<MaximoPuntos | null> {
    const obra = await this.#pedir('GET', 'v_panel_obras', {
      municipalidad_id: 'eq.' + municipalidadId,
      id: 'eq.' + obraId,
      select: 'id',
    });
    if (!obra.ok) throw new ErrorDatos('obra', codigoError(obra.cuerpo));
    if (filas(obra.cuerpo).length === 0) return null;
    return this.#maximoYActivos(municipalidadId, obraId);
  }
  async #maximoYActivos(municipalidadId: string, obraId: string): Promise<MaximoPuntos> {
    const v = await this.#cliente.pedir('POST', 'rpc/parametro_vigente', new URLSearchParams(), {
      p_clave: 'obra.puntos_max_activos',
      p_municipalidad: municipalidadId,
      p_obra: obraId,
    });
    if (!v.ok) throw new ErrorDatos('máximo de puntos', codigoError(v.cuerpo));
    const activos = await this.#pedir('GET', 'puntos_foto', {
      obra_id: 'eq.' + obraId,
      estado: 'eq.activo',
      select: 'id',
    });
    if (!activos.ok) throw new ErrorDatos('puntos activos', codigoError(activos.cuerpo));
    return { maximo: Number(v.cuerpo), activos: filas(activos.cuerpo).length };
  }
  async cambiarMaximoPuntos(
    actor: ActorPanelPropuestas,
    municipalidadId: string,
    obraId: string,
    valor: number,
  ): Promise<ResultadoCambioMaximo> {
    const r = await this.#pedir(
      'POST',
      'valores_parametro',
      { on_conflict: 'nivel,obra_id,clave' },
      {
        nivel: 'obra',
        municipalidad_id: municipalidadId,
        obra_id: obraId,
        clave: 'obra.puntos_max_activos',
        valor,
        cambiado_por: actor.funcionarioId,
        cambiado_en: new Date().toISOString(),
      },
      'resolution=merge-duplicates,return=minimal',
      actor.funcionarioId,
    );
    if (r.ok) return 'ok';
    if (codigoError(r.cuerpo) !== CHECK_VIOLATION)
      throw new ErrorDatos('máximo de puntos', codigoError(r.cuerpo));
    const mensaje =
      r.cuerpo && typeof r.cuerpo === 'object' && 'message' in r.cuerpo
        ? String((r.cuerpo as { message?: unknown }).message)
        : '';
    return mensaje.includes('menor que los puntos activos')
      ? 'maximo_bajo_activos'
      : 'fuera_de_rango';
  }
  async cupoPropuestaUsado(idAnonimoSemana: string): Promise<boolean> {
    const r = await this.#pedir('GET', 'cupos_propuesta', {
      id_anonimo_semana: 'eq.' + idAnonimoSemana,
      select: 'id_anonimo_semana',
    });
    if (!r.ok) throw new ErrorDatos('cupo de propuesta', codigoError(r.cuerpo));
    return filas(r.cuerpo).length > 0;
  }
  async estadoPropuestasPorCodigo(
    codigosHash: readonly string[],
  ): Promise<readonly EstadoPropuestaPorCodigo[]> {
    const pedidos = codigosHash.slice(0, 20);
    if (pedidos.length === 0) return [];
    const r = await this.#pedir('GET', 'propuestas_punto', {
      codigo_hash: `in.(${pedidos.join(',')})`,
      select: 'codigo_hash,estado,motivo_rechazo,punto_id,archivada_en',
    });
    if (!r.ok) throw new ErrorDatos('estado por código', codigoError(r.cuerpo));
    return filas<{
      codigo_hash: string;
      estado: EstadoPropuestaPorCodigo['estado'];
      motivo_rechazo: string | null;
      punto_id: string | null;
      archivada_en: string | null;
    }>(r.cuerpo).map((f) => ({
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
 * Lado público de las propuestas sobre PostgREST (005 historias 1 y 2). Todo corre como servicio
 * (001 D-04); la confirmación es la función `confirmar_propuesta`, una sola transacción (D-67).
 */
export class RepositorioPropuestasPublicoPostgrest implements RepositorioPropuestas {
  readonly #cliente: ClientePostgrest;
  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async #vigente(clave: string, municipalidadId: string, obraId: string): Promise<number> {
    const r = await this.#cliente.pedir('POST', 'rpc/parametro_vigente', new URLSearchParams(), {
      p_clave: clave,
      p_municipalidad: municipalidadId,
      p_obra: obraId,
    });
    if (!r.ok) throw new ErrorDatos('valor vigente', codigoError(r.cuerpo));
    return Number(r.cuerpo);
  }

  obraParaProponer(cui: string): Promise<ObraParaProponer | undefined> {
    return this.#obra({ cui: `eq.${cui}` });
  }

  obraParaProponerPorId(id: string): Promise<ObraParaProponer | undefined> {
    return UUID.test(id) ? this.#obra({ id: `eq.${id}` }) : Promise.resolve(undefined);
  }

  async descartarReserva(id: string): Promise<void> {
    if (!UUID.test(id)) return;
    const r = await this.#cliente.pedir(
      'DELETE',
      'propuestas_punto',
      consulta({ id: `eq.${id}`, estado: 'eq.reservada' }),
    );
    if (!r.ok) throw new ErrorDatos('el descarte de la reserva', codigoError(r.cuerpo));
  }

  async #obra(filtro: Record<string, string>): Promise<ObraParaProponer | undefined> {
    const r = await this.#cliente.pedir(
      'GET',
      'obras',
      consulta({ select: 'id,municipalidad_id,estado,area', ...filtro, limit: '1' }),
    );
    if (!r.ok) throw new ErrorDatos('la obra por CUI', codigoError(r.cuerpo));
    const [obra] = filas<{
      id: string;
      municipalidad_id: string;
      estado: ObraParaProponer['estado'];
      area: unknown;
    }>(r.cuerpo);
    if (!obra) return undefined;
    const activos = await this.#cliente.pedir(
      'GET',
      'puntos_foto',
      consulta({ obra_id: `eq.${obra.id}`, estado: 'eq.activo', select: 'id' }),
    );
    if (!activos.ok) throw new ErrorDatos('puntos activos', codigoError(activos.cuerpo));
    return {
      id: obra.id,
      municipalidadId: obra.municipalidad_id,
      estado: obra.estado,
      area: obra.area ?? null,
      distanciaMaxM: await this.#vigente(
        'propuesta.distancia_max_m',
        obra.municipalidad_id,
        obra.id,
      ),
      puntosActivos: filas(activos.cuerpo).length,
      maximo: await this.#vigente('obra.puntos_max_activos', obra.municipalidad_id, obra.id),
    };
  }

  async cupoUsado(idAnonimoSemana: string): Promise<boolean> {
    const r = await this.#cliente.pedir(
      'GET',
      'cupos_propuesta',
      consulta({ id_anonimo_semana: `eq.${idAnonimoSemana}`, select: 'id_anonimo_semana' }),
    );
    if (!r.ok) throw new ErrorDatos('cupo de propuesta', codigoError(r.cuerpo));
    return filas(r.cuerpo).length > 0;
  }

  async reservar(p: NuevaPropuesta): Promise<PropuestaReservada> {
    const r = await this.#cliente.pedir(
      'POST',
      'propuestas_punto',
      consulta({ select: COLUMNAS_RESERVA }),
      {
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
      },
      'return=representation',
    );
    const [fila] = filas<FilaReserva>(r.cuerpo);
    if (!r.ok || !fila) throw new ErrorDatos('la reserva de la propuesta', codigoError(r.cuerpo));
    return aReserva(fila);
  }

  async obtener(id: string): Promise<PropuestaReservada | undefined> {
    if (!UUID.test(id)) return undefined;
    const r = await this.#cliente.pedir(
      'GET',
      'propuestas_punto',
      consulta({ select: COLUMNAS_RESERVA, id: `eq.${id}`, limit: '1' }),
    );
    if (!r.ok) throw new ErrorDatos('la lectura de la propuesta', codigoError(r.cuerpo));
    const [fila] = filas<FilaReserva>(r.cuerpo);
    return fila ? aReserva(fila) : undefined;
  }

  async candidatosDuplicado(obraId: string) {
    const puntos = await this.#cliente.pedir(
      'GET',
      'puntos_foto',
      consulta({ obra_id: `eq.${obraId}`, estado: 'eq.activo', select: 'id,lat,lng,rumbo_ref' }),
    );
    if (!puntos.ok) throw new ErrorDatos('puntos activos', codigoError(puntos.cuerpo));
    const propuestas = await this.#cliente.pedir(
      'GET',
      'propuestas_punto',
      consulta({ obra_id: `eq.${obraId}`, estado: 'eq.en_revision', select: 'id,lat,lng,rumbo' }),
    );
    if (!propuestas.ok) throw new ErrorDatos('propuestas', codigoError(propuestas.cuerpo));
    const conCoordenadas = (f: {
      id: string;
      lat: number | string | null;
      lng: number | string | null;
      rumbo: number | null;
    }): CandidatoDuplicado[] =>
      f.lat === null || f.lng === null || f.rumbo === null
        ? []
        : [{ id: f.id, lat: Number(f.lat), lng: Number(f.lng), rumbo: f.rumbo }];
    return {
      puntos: filas<{ id: string; lat: number; lng: number; rumbo_ref: number }>(
        puntos.cuerpo,
      ).flatMap((f) => conCoordenadas({ ...f, rumbo: f.rumbo_ref })),
      propuestas: filas<{ id: string; lat: number; lng: number; rumbo: number | null }>(
        propuestas.cuerpo,
      ).flatMap(conCoordenadas),
    };
  }

  async confirmar(
    id: string,
    cupo: { idAnonimoSemana: string; obraId: string; semana: string },
    marcas: readonly MarcaDePropuesta[],
  ): Promise<ResultadoConfirmacionPropuesta> {
    const r = await this.#cliente.pedir('POST', 'rpc/confirmar_propuesta', new URLSearchParams(), {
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
    if (!r.ok) throw new ErrorDatos('la confirmación de la propuesta', codigoError(r.cuerpo));
    if (r.cuerpo === 'ok' || r.cuerpo === 'cupo_usado' || r.cuerpo === 'no_vigente')
      return r.cuerpo;
    throw new ErrorDatos('la confirmación de la propuesta', 'respuesta');
  }

  async pendientesRevision() {
    const r = await this.#cliente.pedir(
      'GET',
      'propuestas_punto',
      consulta({
        estado: 'eq.en_revision',
        foto_estado: 'eq.en_cuarentena',
        select: 'id,objeto',
        order: 'creada_en.asc',
      }),
    );
    if (!r.ok) throw new ErrorDatos('revisiones pendientes', codigoError(r.cuerpo));
    return filas<{ id: string; objeto: string | null }>(r.cuerpo).flatMap((f) =>
      f.objeto ? [{ id: f.id, objeto: f.objeto }] : [],
    );
  }

  async guardarRevision(id: string, objeto: string): Promise<boolean> {
    if (!UUID.test(id)) return false;
    const r = await this.#cliente.pedir(
      'PATCH',
      'propuestas_punto',
      consulta({ id: `eq.${id}`, foto_estado: 'eq.en_cuarentena', select: 'id' }),
      { foto_estado: 'revisada', objeto },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el guardado de la revisión', codigoError(r.cuerpo));
    return filas(r.cuerpo).length === 1;
  }

  async vencerReservas(antesDe: Date): Promise<readonly string[]> {
    const r = await this.#cliente.pedir(
      'DELETE',
      'propuestas_punto',
      consulta({
        estado: 'eq.reservada',
        creada_en: `lt.${antesDe.toISOString()}`,
        select: 'objeto',
      }),
      undefined,
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el vencimiento de reservas', codigoError(r.cuerpo));
    return filas<{ objeto: string | null }>(r.cuerpo).flatMap((f) => (f.objeto ? [f.objeto] : []));
  }

  async borrarCuposAnteriores(semana: string): Promise<number> {
    const r = await this.#cliente.pedir(
      'DELETE',
      'cupos_propuesta',
      consulta({ semana: `lt.${semana}`, select: 'id_anonimo_semana' }),
      undefined,
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el borrado de cupos', codigoError(r.cuerpo));
    return filas(r.cuerpo).length;
  }

  async estadoPorCodigos(
    codigosHash: readonly string[],
  ): Promise<readonly EstadoPropuestaPorCodigo[]> {
    const pedidos = codigosHash.slice(0, 20);
    if (pedidos.length === 0) return [];
    const r = await this.#cliente.pedir(
      'GET',
      'propuestas_punto',
      consulta({
        codigo_hash: `in.(${pedidos.join(',')})`,
        select: 'codigo_hash,estado,motivo_rechazo,punto_id,archivada_en',
      }),
    );
    if (!r.ok) throw new ErrorDatos('estado por código', codigoError(r.cuerpo));
    return filas<{
      codigo_hash: string;
      estado: EstadoPropuestaPorCodigo['estado'];
      motivo_rechazo: string | null;
      punto_id: string | null;
      archivada_en: string | null;
    }>(r.cuerpo).map((f) => ({
      codigoHash: f.codigo_hash,
      estado: f.estado,
      motivoRechazo: f.motivo_rechazo,
      puntoId: f.punto_id,
      archivada: f.archivada_en !== null,
    }));
  }

  async archivarDecididas(antesDe: Date, ahora: Date): Promise<number> {
    const r = await this.#cliente.pedir(
      'PATCH',
      'propuestas_punto',
      consulta({
        estado: 'in.(aprobada,ajustada,fusionada,rechazada)',
        archivada_en: 'is.null',
        decidida_en: `lt.${antesDe.toISOString()}`,
        select: 'id',
      }),
      {
        archivada_en: ahora.toISOString(),
        lat: null,
        lng: null,
        rumbo: null,
        inclinacion: null,
        motivo_vecino: null,
      },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el archivo de propuestas', codigoError(r.cuerpo));
    return filas(r.cuerpo).length;
  }

  async fotosPorVencer(antesDe: Date): Promise<readonly FotoPropuestaVencida[]> {
    const r = await this.#cliente.pedir(
      'GET',
      'propuestas_punto',
      consulta({
        estado: 'eq.en_revision',
        foto_estado: 'in.(en_cuarentena,revisada)',
        objeto: 'not.is.null',
        capturada_en: `lt.${antesDe.toISOString()}`,
        select: 'id,obra_id,objeto',
      }),
    );
    if (!r.ok) throw new ErrorDatos('fotos de propuestas vencidas', codigoError(r.cuerpo));
    const pendientes = filas<{ id: string; obra_id: string; objeto: string }>(r.cuerpo);
    const municipalidades = new Map<string, string>();
    const salida: FotoPropuestaVencida[] = [];
    for (const f of pendientes) {
      let muni = municipalidades.get(f.obra_id);
      if (!muni) {
        const o = await this.#cliente.pedir(
          'GET',
          'obras',
          consulta({ select: 'municipalidad_id', id: `eq.${f.obra_id}`, limit: '1' }),
        );
        if (!o.ok) throw new ErrorDatos('la obra', codigoError(o.cuerpo));
        const [fila] = filas<{ municipalidad_id: string }>(o.cuerpo);
        if (!fila) continue;
        muni = fila.municipalidad_id;
        municipalidades.set(f.obra_id, muni);
      }
      salida.push({ id: f.id, obraId: f.obra_id, municipalidadId: muni, objeto: f.objeto });
    }
    return salida;
  }

  async marcarFotoVencida(id: string): Promise<void> {
    const r = await this.#cliente.pedir(
      'PATCH',
      'propuestas_punto',
      consulta({ id: `eq.${id}`, estado: 'eq.en_revision' }),
      { foto_estado: 'vencida', objeto: null },
      'return=minimal',
    );
    if (!r.ok) throw new ErrorDatos('la foto vencida', codigoError(r.cuerpo));
  }

  async areaPorRevisar(): Promise<readonly AreaPorRevisar[]> {
    const r = await this.#cliente.pedir(
      'GET',
      'propuestas_punto',
      consulta({
        estado: 'eq.en_revision',
        area_revisar: 'eq.true',
        select: 'id,obra_id,lat,lng',
      }),
    );
    if (!r.ok) throw new ErrorDatos('propuestas por revisar', codigoError(r.cuerpo));
    const pendientes = filas<{
      id: string;
      obra_id: string;
      lat: number | string;
      lng: number | string;
    }>(r.cuerpo);
    const obras = new Map<string, { area: unknown; distanciaMaxM: number }>();
    const resultado: AreaPorRevisar[] = [];
    for (const f of pendientes) {
      let obra = obras.get(f.obra_id);
      if (!obra) {
        const o = await this.#cliente.pedir(
          'GET',
          'obras',
          consulta({ select: 'municipalidad_id,area', id: `eq.${f.obra_id}`, limit: '1' }),
        );
        if (!o.ok) throw new ErrorDatos('la obra', codigoError(o.cuerpo));
        const [fila] = filas<{ municipalidad_id: string; area: unknown }>(o.cuerpo);
        if (!fila) continue;
        obra = {
          area: fila.area ?? null,
          distanciaMaxM: await this.#vigente(
            'propuesta.distancia_max_m',
            fila.municipalidad_id,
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
    const r = await this.#cliente.pedir(
      'PATCH',
      'propuestas_punto',
      consulta({ id: `eq.${id}` }),
      { area_no_cumple: valor, area_revisar: false },
      'return=minimal',
    );
    if (!r.ok) throw new ErrorDatos('el área de la propuesta', codigoError(r.cuerpo));
  }
}

// ---------------------------------------------------------------------------------------------
// Preguntas con código de caso (006). Mismo SQL que `adapters-aws/src/backend.ts`.
// ---------------------------------------------------------------------------------------------

const CASO_VIGENTE = '23514';
const PERMISO_DENEGADO = '42501';
const ESTADOS_ABIERTOS = '(abierto,en_revision,atencion_personal)';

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

interface FilaCanal {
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
const COLUMNAS_CANAL = 'id,tipo,tema,nombre_es,nombre_en,telefono,enlace,orden,activo';
const aCanal = (f: FilaCanal): CanalOficialCaso => ({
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

interface FilaPalabra {
  id: string;
  termino: string;
  idioma: PalabraClaveCaso['idioma'];
  tipo: PalabraClaveCaso['tipo'];
}
const aPalabra = (f: FilaPalabra): PalabraClaveCaso => ({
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

/** Lado público de los casos (006), como servicio: el vecino no tiene cuenta. */
export class RepositorioCasosPostgrest implements RepositorioCasos {
  readonly #cliente: ClientePostgrest;
  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async #vigente(clave: string, municipalidadId: string, obraId: string): Promise<number> {
    const r = await this.#cliente.pedir('POST', 'rpc/parametro_vigente', new URLSearchParams(), {
      p_clave: clave,
      p_municipalidad: municipalidadId,
      p_obra: obraId,
    });
    if (!r.ok) throw new ErrorDatos('valor vigente', codigoError(r.cuerpo));
    return Number(r.cuerpo);
  }

  async #leer<T>(tabla: string, filtros: Record<string, string>, operacion: string): Promise<T[]> {
    const r = await this.#cliente.pedir('GET', tabla, consulta(filtros));
    if (!r.ok) throw new ErrorDatos(operacion, codigoError(r.cuerpo));
    return filas<T>(r.cuerpo);
  }

  async canalesActivos(municipalidadId: string): Promise<readonly CanalOficialCaso[]> {
    const f = await this.#leer<FilaCanal>(
      'canales_oficiales',
      {
        municipalidad_id: `eq.${municipalidadId}`,
        activo: 'eq.true',
        select: COLUMNAS_CANAL,
        order: 'orden.asc',
      },
      'los canales',
    );
    return f.map(aCanal);
  }

  async obraParaCaso(cui: string): Promise<ObraParaCaso | undefined> {
    const [obra] = await this.#leer<{
      id: string;
      municipalidad_id: string;
      cui: string;
      nombre: string;
    }>(
      'obras',
      { cui: `eq.${cui}`, select: 'id,municipalidad_id,cui,nombre', limit: '1' },
      'la obra por CUI',
    );
    if (!obra) return undefined;
    const [ficha] = await this.#leer<FilaFichaObra>(
      'fichas_obra',
      { obra_id: `eq.${obra.id}`, select: COLUMNAS_FICHA_OBRA },
      'la ficha de la obra',
    );
    const canales = await this.#leer<FilaCanal>(
      'canales_oficiales',
      {
        municipalidad_id: `eq.${obra.municipalidad_id}`,
        activo: 'eq.true',
        select: COLUMNAS_CANAL,
        order: 'orden.asc',
      },
      'los canales',
    );
    const palabras = await this.#leer<FilaPalabra>(
      'palabras_clave',
      {
        municipalidad_id: `eq.${obra.municipalidad_id}`,
        retirado_en: 'is.null',
        select: 'id,termino,idioma,tipo',
      },
      'las palabras clave',
    );
    return {
      id: obra.id,
      municipalidadId: obra.municipalidad_id,
      cui: obra.cui,
      nombre: obra.nombre,
      ficha: ficha ? aFichaObra(ficha) : null,
      canales: canales.map(aCanal),
      palabrasClave: palabras.map(aPalabra),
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
    const r = await this.#cliente.pedir('POST', 'rpc/tomar_cupo_caso', new URLSearchParams(), {
      p_id: cupo.idAnonimoDia,
      p_dia: cupo.dia,
      p_maximo: cupo.maximo,
    });
    if (!r.ok) throw new ErrorDatos('el cupo de casos', codigoError(r.cuerpo));
    return r.cuerpo === true;
  }

  async crear(n: NuevoCaso): Promise<ResultadoCreacionCaso> {
    let anterior: string | null = null;
    if (n.casoAnteriorHash) {
      const [a] = await this.#leer<{ id: string }>(
        'casos',
        {
          codigo_hash: `eq.${n.casoAnteriorHash}`,
          estado: 'in.(cerrado,archivado)',
          select: 'id',
        },
        'el caso anterior',
      );
      anterior = a?.id ?? null;
    }
    const r = await this.#cliente.pedir(
      'POST',
      'casos',
      consulta({ select: 'id' }),
      {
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
      },
      'return=representation',
    );
    const [fila] = filas<{ id: string }>(r.cuerpo);
    if (!r.ok || !fila) throw new ErrorDatos('el alta del caso', codigoError(r.cuerpo));
    return { resultado: 'ok', id: fila.id };
  }

  async estadoPorCodigos(codigosHash: readonly string[]): Promise<readonly CasoPublico[]> {
    const hashes = codigosHash.slice(0, 20).filter((h) => /^[A-Za-z0-9_-]{43}$/.test(h));
    if (hashes.length === 0) return [];
    const f = await this.#leer<{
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
    }>(
      'v_caso_publico',
      { codigo_hash: `in.(${hashes.join(',')})`, select: '*' },
      'el estado de los casos',
    );
    return f.map((x) => ({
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
    if (!UUID.test(respuestaId)) return 'no_encontrado';
    const r = await this.#cliente.pedir('POST', 'rpc/reaccionar_caso', new URLSearchParams(), {
      p_hash: codigoHash,
      p_respuesta: respuestaId,
      p_reaccion: reaccion,
    });
    if (!r.ok) throw new ErrorDatos('la reacción', codigoError(r.cuerpo));
    return r.cuerpo as ResultadoReaccionCaso;
  }

  async sumarConsumoIa(municipalidadId: string, mes: string, usd: number): Promise<number> {
    const r = await this.#cliente.pedir('POST', 'rpc/sumar_consumo_ia', new URLSearchParams(), {
      p_municipalidad: municipalidadId,
      p_mes: mes,
      p_usd: usd,
    });
    if (!r.ok) throw new ErrorDatos('el consumo de IA', codigoError(r.cuerpo));
    return Number(r.cuerpo);
  }

  async consumoIaMes(municipalidadId: string, mes: string): Promise<number> {
    const [f] = await this.#leer<{ usd_estimado: number | string }>(
      'consumo_ia',
      { municipalidad_id: `eq.${municipalidadId}`, mes: `eq.${mes}`, select: 'usd_estimado' },
      'el consumo de IA',
    );
    return f ? Number(f.usd_estimado) : 0;
  }

  async cerrarSinReaccion(antesDe: Date): Promise<number> {
    const r = await this.#cliente.pedir(
      'PATCH',
      'casos',
      consulta({
        estado: 'eq.respondido',
        ultima_respuesta_en: `lt.${antesDe.toISOString()}`,
        select: 'id',
      }),
      { estado: 'cerrado' },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el cierre sin reacción', codigoError(r.cuerpo));
    return filas(r.cuerpo).length;
  }

  async borrarVencidos(ahora: Date): Promise<number> {
    const r = await this.#cliente.pedir(
      'DELETE',
      'casos',
      consulta({ borrar_en: `lt.${ahora.toISOString()}`, select: 'id' }),
      undefined,
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el borrado de casos', codigoError(r.cuerpo));
    return filas(r.cuerpo).length;
  }

  async borrarCuposAnteriores(dia: string): Promise<number> {
    const r = await this.#cliente.pedir(
      'DELETE',
      'cupos_caso',
      consulta({ dia: `lt.${dia}`, select: 'id_anonimo_dia' }),
      undefined,
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el borrado de cupos', codigoError(r.cuerpo));
    return filas(r.cuerpo).length;
  }
}

/** Casos en el panel (006). Lecturas por vistas como servicio; escrituras con la credencial. */
export class RepositorioCasosPanelPostgrest implements RepositorioCasosPanel {
  readonly #cliente: ClientePostgrest;
  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  #pedir(
    metodo: string,
    tabla: string,
    filtros: Record<string, string>,
    cuerpo?: unknown,
    actor?: ActorCasos,
  ) {
    return this.#cliente.pedir(
      metodo,
      tabla,
      consulta(filtros),
      cuerpo,
      cuerpo !== undefined || metodo !== 'GET' ? 'return=representation' : undefined,
      actor?.funcionarioId,
    );
  }

  async #leer<T>(tabla: string, filtros: Record<string, string>, operacion: string): Promise<T[]> {
    const r = await this.#pedir('GET', tabla, filtros);
    if (!r.ok) throw new ErrorDatos(operacion, codigoError(r.cuerpo));
    return filas<T>(r.cuerpo);
  }

  #sinSensibles(filtros: Record<string, string>, sensibles: boolean): Record<string, string> {
    return sensibles ? filtros : { ...filtros, via: 'eq.consulta', marca: 'is.null' };
  }

  async cola(municipalidadId: string, obraId: string, sensibles: boolean) {
    const f = await this.#leer<FilaCasoPanel>(
      'v_panel_casos',
      this.#sinSensibles(
        {
          municipalidad_id: `eq.${municipalidadId}`,
          obra_id: `eq.${obraId}`,
          select: COLUMNAS_CASO_PANEL,
          order: 'prioridad.asc,creado_en.asc',
        },
        sensibles,
      ),
      'la cola de casos',
    );
    return f.map(aCasoPanel);
  }

  async totales(municipalidadId: string, obraId: string): Promise<readonly TotalCasos[]> {
    const f = await this.#leer<{
      obra_id: string;
      via: TotalCasos['via'];
      barrera: TotalCasos['barrera'];
      marca: TotalCasos['marca'];
      estado: TotalCasos['estado'];
      total: number;
    }>(
      'v_panel_casos_totales',
      { municipalidad_id: `eq.${municipalidadId}`, obra_id: `eq.${obraId}`, select: '*' },
      'los totales de casos',
    );
    return f.map((x) => ({
      obraId: x.obra_id,
      via: x.via,
      barrera: x.barrera,
      marca: x.marca,
      estado: x.estado,
      total: Number(x.total),
    }));
  }

  async detalle(municipalidadId: string, casoId: string, sensibles: boolean) {
    if (!UUID.test(casoId)) return null;
    const [f] = await this.#leer<FilaCasoPanel>(
      'v_panel_casos',
      this.#sinSensibles(
        {
          municipalidad_id: `eq.${municipalidadId}`,
          id: `eq.${casoId}`,
          select: COLUMNAS_CASO_PANEL,
        },
        sensibles,
      ),
      'el caso',
    );
    return f ? aCasoPanel(f) : null;
  }

  async fichaDeObra(obraId: string): Promise<FichaObraCaso | null> {
    const [f] = await this.#leer<FilaFichaObra>(
      'fichas_obra',
      { obra_id: `eq.${obraId}`, select: COLUMNAS_FICHA_OBRA },
      'la ficha de la obra',
    );
    return f ? aFichaObra(f) : null;
  }

  async frecuentesDeObra(obraId: string): Promise<readonly PreguntaFrecuentePanel[]> {
    const f = await this.#leer<FilaFrecuente>(
      'preguntas_frecuentes',
      { obra_id: `eq.${obraId}`, estado: 'eq.publicada', select: COLUMNAS_FRECUENTE },
      'las preguntas frecuentes',
    );
    return f.map(aFrecuente);
  }

  async borradorVigente(casoId: string): Promise<BorradorCaso | null> {
    if (!UUID.test(casoId)) return null;
    const [f] = await this.#leer<{
      id: string;
      texto: string;
      idioma: 'es' | 'en';
      fuera_de_tema: boolean;
      modelo: string;
      prompt_version: string;
      fuentes: string[];
      creado_en: string;
    }>(
      'borradores_caso',
      {
        caso_id: `eq.${casoId}`,
        select: 'id,texto,idioma,fuera_de_tema,modelo,prompt_version,fuentes,creado_en',
        order: 'creado_en.desc',
        limit: '1',
      },
      'el borrador',
    );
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
    if (!UUID.test(casoId)) return [];
    const f = await this.#leer<{
      id: string;
      texto: string;
      idioma: 'es' | 'en';
      origen: RespuestaDeCasoPanel['origen'];
      aprobada_por: string;
      aprobada_en: string;
      reaccion: RespuestaDeCasoPanel['reaccion'];
    }>(
      'respuestas_caso',
      {
        caso_id: `eq.${casoId}`,
        select: 'id,texto,idioma,origen,aprobada_por,aprobada_en,reaccion',
        order: 'aprobada_en.asc',
      },
      'las respuestas del caso',
    );
    return f.map((r) => ({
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
    const r = await this.#pedir(
      'POST',
      'borradores_caso',
      { select: 'id' },
      {
        caso_id: casoId,
        texto: b.texto,
        idioma: b.idioma,
        fuera_de_tema: b.fueraDeTema,
        modelo: b.modelo,
        prompt_version: b.promptVersion,
        fuentes: b.fuentes,
      },
    );
    if (!r.ok) {
      if (codigoError(r.cuerpo) === CASO_VIGENTE) return 'no_permitido';
      throw new ErrorDatos('el borrador', codigoError(r.cuerpo));
    }
    const [fila] = filas<{ id: string }>(r.cuerpo);
    const p = await this.#pedir(
      'PATCH',
      'casos',
      { id: `eq.${casoId}`, estado: 'eq.abierto', select: 'id' },
      { estado: 'en_revision' },
    );
    if (!p.ok || !fila) throw new ErrorDatos('el estado del caso', codigoError(p.cuerpo));
    return { ...b, id: fila.id, casoId, creadoEn: new Date() };
  }

  async responder(
    actor: ActorCasos,
    casoId: string,
    r: NuevaRespuestaCaso,
  ): Promise<ResultadoRespuestaCaso> {
    if (!UUID.test(casoId)) return 'no_encontrado';
    const res = await this.#cliente.pedir(
      'POST',
      'rpc/responder_caso',
      new URLSearchParams(),
      {
        p_caso: casoId,
        p_texto: r.texto,
        p_idioma: r.idioma,
        p_origen: r.origen,
        p_borrador: r.borradorId,
      },
      undefined,
      actor.funcionarioId,
    );
    if (!res.ok) {
      const c = codigoError(res.cuerpo);
      if (c === PERMISO_DENEGADO || c === CASO_VIGENTE) return 'no_permitido';
      throw new ErrorDatos('la respuesta', c);
    }
    return res.cuerpo as ResultadoRespuestaCaso;
  }

  async archivar(
    actor: ActorCasos,
    casoId: string,
    motivo: MotivoArchivoCaso,
    notaInterna: string | null,
  ): Promise<ResultadoArchivoCaso> {
    if (!UUID.test(casoId)) return 'no_encontrado';
    const r = await this.#pedir(
      'PATCH',
      'casos',
      { id: `eq.${casoId}`, estado: `in.${ESTADOS_ABIERTOS}`, select: 'id' },
      { estado: 'archivado', motivo_archivo: motivo, nota_interna: notaInterna },
      actor,
    );
    if (!r.ok) throw new ErrorDatos('el archivo del caso', codigoError(r.cuerpo));
    if (filas(r.cuerpo).length === 1) return 'ok';
    const [existe] = await this.#leer<{ id: string }>(
      'v_panel_casos',
      { id: `eq.${casoId}`, select: 'id' },
      'el caso',
    );
    return existe ? 'estado_invalido' : 'no_encontrado';
  }

  async canales(municipalidadId: string): Promise<readonly CanalOficialCaso[]> {
    const f = await this.#leer<FilaCanal>(
      'canales_oficiales',
      { municipalidad_id: `eq.${municipalidadId}`, select: COLUMNAS_CANAL, order: 'orden.asc' },
      'los canales',
    );
    return f.map(aCanal);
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
    const r =
      id === undefined
        ? await this.#pedir(
            'POST',
            'canales_oficiales',
            { select: COLUMNAS_CANAL },
            { ...cuerpo, municipalidad_id: municipalidadId },
            actor,
          )
        : await this.#pedir(
            'PATCH',
            'canales_oficiales',
            { id: `eq.${id}`, municipalidad_id: `eq.${municipalidadId}`, select: COLUMNAS_CANAL },
            cuerpo,
            actor,
          );
    if (!r.ok) throw new ErrorDatos('el canal', codigoError(r.cuerpo));
    const [f] = filas<FilaCanal>(r.cuerpo);
    return f ? aCanal(f) : null;
  }

  async palabrasClave(municipalidadId: string): Promise<readonly PalabraClaveCaso[]> {
    const f = await this.#leer<FilaPalabra>(
      'palabras_clave',
      {
        municipalidad_id: `eq.${municipalidadId}`,
        retirado_en: 'is.null',
        select: 'id,termino,idioma,tipo',
        order: 'creado_en.asc',
      },
      'las palabras clave',
    );
    return f.map(aPalabra);
  }

  async agregarPalabraClave(
    actor: ActorCasos,
    municipalidadId: string,
    p: Omit<PalabraClaveCaso, 'id'>,
  ): Promise<PalabraClaveCaso> {
    const r = await this.#pedir(
      'POST',
      'palabras_clave',
      { select: 'id,termino,idioma,tipo' },
      {
        municipalidad_id: municipalidadId,
        termino: p.termino,
        idioma: p.idioma,
        tipo: p.tipo,
        creado_por: actor.funcionarioId,
      },
      actor,
    );
    const [f] = filas<FilaPalabra>(r.cuerpo);
    if (!r.ok || !f) throw new ErrorDatos('la palabra clave', codigoError(r.cuerpo));
    return aPalabra(f);
  }

  async retirarPalabraClave(
    actor: ActorCasos,
    municipalidadId: string,
    id: string,
  ): Promise<boolean> {
    if (!UUID.test(id)) return false;
    const r = await this.#pedir(
      'PATCH',
      'palabras_clave',
      {
        id: `eq.${id}`,
        municipalidad_id: `eq.${municipalidadId}`,
        retirado_en: 'is.null',
        select: 'id',
      },
      { retirado_en: new Date().toISOString() },
      actor,
    );
    if (!r.ok) throw new ErrorDatos('el retiro de la palabra clave', codigoError(r.cuerpo));
    return filas(r.cuerpo).length === 1;
  }
}

/** Preguntas frecuentes (006): un registro aparte, sin vínculo con el caso (FR-024). */
export class RepositorioPreguntasFrecuentesPostgrest implements RepositorioPreguntasFrecuentes {
  readonly #cliente: ClientePostgrest;
  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  #pedir(
    metodo: string,
    tabla: string,
    filtros: Record<string, string>,
    cuerpo?: unknown,
    actor?: ActorCasos,
  ) {
    return this.#cliente.pedir(
      metodo,
      tabla,
      consulta(filtros),
      cuerpo,
      metodo !== 'GET' ? 'return=representation' : undefined,
      actor?.funcionarioId,
    );
  }

  async #leer<T>(tabla: string, filtros: Record<string, string>, operacion: string): Promise<T[]> {
    const r = await this.#pedir('GET', tabla, filtros);
    if (!r.ok) throw new ErrorDatos(operacion, codigoError(r.cuerpo));
    return filas<T>(r.cuerpo);
  }

  /** `true` si la pregunta frecuente es de una obra de la municipalidad. */
  async #esDe(municipalidadId: string, id: string): Promise<boolean> {
    if (!UUID.test(id)) return false;
    const [f] = await this.#leer<{ obra_id: string }>(
      'preguntas_frecuentes',
      { id: `eq.${id}`, select: 'obra_id' },
      'la pregunta frecuente',
    );
    if (!f) return false;
    const [o] = await this.#leer<{ id: string }>(
      'obras',
      { id: `eq.${f.obra_id}`, municipalidad_id: `eq.${municipalidadId}`, select: 'id' },
      'la obra',
    );
    return o !== undefined;
  }

  async publicadas(obraCui: string): Promise<readonly PreguntaFrecuentePublica[]> {
    const [obra] = await this.#leer<{ id: string }>(
      'obras',
      { cui: `eq.${obraCui}`, select: 'id', limit: '1' },
      'la obra por CUI',
    );
    if (!obra) return [];
    const f = await this.#leer<FilaFrecuente>(
      'preguntas_frecuentes',
      {
        obra_id: `eq.${obra.id}`,
        estado: 'eq.publicada',
        select: COLUMNAS_FRECUENTE,
        order: 'publicada_en.asc',
      },
      'las preguntas frecuentes',
    );
    return f.map((x) => ({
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
    const [o] = await this.#leer<{ id: string }>(
      'obras',
      { id: `eq.${obraId}`, municipalidad_id: `eq.${municipalidadId}`, select: 'id' },
      'la obra',
    );
    if (!o) return [];
    const f = await this.#leer<FilaFrecuente>(
      'preguntas_frecuentes',
      { obra_id: `eq.${obraId}`, select: COLUMNAS_FRECUENTE, order: 'publicada_en.desc' },
      'las preguntas frecuentes',
    );
    return f.map(aFrecuente);
  }

  async porId(municipalidadId: string, id: string): Promise<PreguntaFrecuentePanel | null> {
    if (!(await this.#esDe(municipalidadId, id))) return null;
    const [f] = await this.#leer<FilaFrecuente>(
      'preguntas_frecuentes',
      { id: `eq.${id}`, select: COLUMNAS_FRECUENTE },
      'la pregunta frecuente',
    );
    return f ? aFrecuente(f) : null;
  }

  async publicarDesdeCaso(
    actor: ActorCasos,
    casoId: string,
    preguntaEs: string,
    respuestaEs: string,
  ): Promise<ResultadoPublicacionFrecuente> {
    if (!UUID.test(casoId)) return 'no_encontrado';
    const [caso] = await this.#leer<{ id: string }>(
      'casos',
      { id: `eq.${casoId}`, select: 'id' },
      'el caso',
    );
    if (!caso) return 'no_encontrado';
    const r = await this.#cliente.pedir(
      'POST',
      'rpc/publicar_pregunta_frecuente',
      new URLSearchParams(),
      {
        p_caso: casoId,
        p_pregunta_es: preguntaEs,
        p_respuesta_es: respuestaEs,
        p_por: actor.funcionarioId,
      },
    );
    if (!r.ok) {
      if (codigoError(r.cuerpo) === CASO_VIGENTE) return 'no_permitido';
      throw new ErrorDatos('la pregunta frecuente', codigoError(r.cuerpo));
    }
    const [f] = await this.#leer<FilaFrecuente>(
      'preguntas_frecuentes',
      { id: `eq.${String(r.cuerpo)}`, select: COLUMNAS_FRECUENTE },
      'la pregunta frecuente',
    );
    if (!f) throw new ErrorDatos('la pregunta frecuente', undefined);
    return aFrecuente(f);
  }

  async guardarTextoEn(
    actor: ActorCasos,
    municipalidadId: string,
    id: string,
    texto: { readonly preguntaEn: string; readonly respuestaEn: string },
    estado: 'propuesta' | 'aprobada',
  ): Promise<PreguntaFrecuentePanel | null> {
    if (!(await this.#esDe(municipalidadId, id))) return null;
    const r = await this.#pedir(
      'PATCH',
      'preguntas_frecuentes',
      { id: `eq.${id}`, select: COLUMNAS_FRECUENTE },
      {
        pregunta_en: texto.preguntaEn,
        respuesta_en: texto.respuestaEn,
        texto_en_estado: estado,
        texto_en_aprobado_por: estado === 'aprobada' ? actor.funcionarioId : null,
      },
      actor,
    );
    if (!r.ok) throw new ErrorDatos('el texto en inglés', codigoError(r.cuerpo));
    const [f] = filas<FilaFrecuente>(r.cuerpo);
    return f ? aFrecuente(f) : null;
  }

  async retirar(actor: ActorCasos, municipalidadId: string, id: string): Promise<boolean> {
    if (!(await this.#esDe(municipalidadId, id))) return false;
    const r = await this.#pedir(
      'PATCH',
      'preguntas_frecuentes',
      { id: `eq.${id}`, estado: 'eq.publicada', select: 'id' },
      { estado: 'retirada', retirada_en: new Date().toISOString() },
      actor,
    );
    if (!r.ok) throw new ErrorDatos('el retiro de la pregunta frecuente', codigoError(r.cuerpo));
    return filas(r.cuerpo).length === 1;
  }
}

// ---------------------------------------------------------------------------------------------
// Página pública y versiones livianas (007; research.md D-93 a D-96)

interface FilaInstantaneaPg {
  datos: InstantaneaPublica;
  version: number | string;
  generada_en: string;
  sucia: boolean;
  sucia_desde: string | null;
}

type CifrasPublicas = EntradaInstantanea['resultados']['obra'];

const SIN_CIFRAS: CifrasPublicas = {
  base: 0,
  pocasOpiniones: true,
  promedio: null,
  distribucion: null,
  temasTop: null,
};

/** De una fila de `v_resultado_*` a las cifras de la instantánea (sin `ventana`). */
function aCifras(f: FilaResultado | undefined): CifrasPublicas {
  if (!f) return SIN_CIFRAS;
  return {
    base: f.base,
    pocasOpiniones: f.pocas_opiniones,
    promedio: f.pocas_opiniones ? null : numeroONulo(f.promedio),
    distribucion: f.pocas_opiniones ? null : f.distribucion,
    temasTop: f.pocas_opiniones ? null : temasTop(f.temas_top),
  };
}

/** `in.(a,b,c)` de PostgREST para una lista de ids ya validados. */
function enLista(ids: readonly string[]): string {
  return `in.(${ids.join(',')})`;
}

/**
 * La instantánea de la página pública. Habla como `service_role`: la ruta pública solo usa
 * `leer`; el resto lo usan la regeneración y las tareas programadas (D-93, D-94).
 */
export class RepositorioPaginaPublicaPostgrest implements RepositorioPaginaPublica {
  readonly #cliente: ClientePostgrest;
  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async #leer<T>(tabla: string, filtros: Record<string, string>, operacion: string): Promise<T[]> {
    const r = await this.#cliente.pedir('GET', tabla, consulta(filtros));
    if (!r.ok) throw new ErrorDatos(operacion, codigoError(r.cuerpo));
    return filas<T>(r.cuerpo);
  }

  async leer(cui: string): Promise<FilaInstantanea | undefined> {
    const [f] = await this.#leer<FilaInstantaneaPg & { obras: { estado: string } | null }>(
      'instantaneas_publicas',
      {
        cui: `eq.${cui}`,
        select: 'datos,version,generada_en,sucia,sucia_desde,obras!inner(estado)',
        'obras.estado': 'in.(activa,terminada)',
        limit: '1',
      },
      'la instantánea pública',
    );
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
    const filasPg = await this.#leer<Omit<FilaInstantaneaPg, 'sucia' | 'sucia_desde'>>(
      'instantaneas_publicas',
      {
        select: 'datos,version,generada_en,obras!inner(estado)',
        'obras.estado': 'in.(activa,terminada)',
        ...(desde !== undefined && { cui: `gt.${desde}` }),
        order: 'cui.asc',
        limit: String(limite),
      },
      'la lista de instantáneas públicas',
    );
    return filasPg.map((f) => ({
      datos: f.datos,
      version: Number(f.version),
      generadaEn: new Date(f.generada_en),
      sucia: false,
      suciaDesde: null,
    }));
  }

  async entradaInstantanea(obraId: string): Promise<EntradaInstantanea | undefined> {
    if (!UUID.test(obraId)) return undefined;
    const [obra] = await this.#leer<{
      id: string;
      cui: string;
      nombre: string;
      estado: 'activa' | 'terminada' | 'inactiva';
      municipalidad_id: string;
    }>('obras', { id: `eq.${obraId}`, select: 'id,cui,nombre,estado,municipalidad_id' }, 'la obra');
    if (!obra || obra.estado === 'inactiva') return undefined;
    const [muni] = await this.#leer<{ nombre: string; es_demostracion: boolean }>(
      'municipalidades',
      { id: `eq.${obra.municipalidad_id}`, select: 'nombre,es_demostracion' },
      'la municipalidad',
    );
    const [ficha] = await this.#leer<FilaFichaObra>(
      'fichas_obra',
      { obra_id: `eq.${obraId}`, select: COLUMNAS_FICHA_OBRA },
      'la ficha de la obra',
    );
    const puntos = await this.#leer<{
      id: string;
      codigo: string;
      nombre_publico: string;
      estado: 'activo' | 'inactivo';
    }>(
      'puntos_foto',
      { obra_id: `eq.${obraId}`, select: 'id,codigo,nombre_publico,estado', order: 'codigo.asc' },
      'los puntos',
    );
    const fotos: { puntoId: string; clave: string; capturadaEn: Date }[] = [];
    if (puntos.length > 0) {
      const capturas = await this.#leer<{ id: string; punto_id: string; capturada_en: string }>(
        'capturas',
        {
          punto_id: enLista(puntos.map((p) => p.id)),
          estado: 'eq.aprobada',
          select: 'id,punto_id,capturada_en',
        },
        'las fotos aprobadas',
      );
      if (capturas.length > 0) {
        const versiones = await this.#leer<{ captura_id: string; clave: string }>(
          'versiones_reducidas',
          { captura_id: enLista(capturas.map((c) => c.id)), select: 'captura_id,clave' },
          'las versiones livianas',
        );
        const clavePorCaptura = new Map(versiones.map((v) => [v.captura_id, v.clave]));
        for (const c of capturas) {
          const clave = clavePorCaptura.get(c.id);
          if (clave) {
            fotos.push({ puntoId: c.punto_id, clave, capturadaEn: new Date(c.capturada_en) });
          }
        }
      }
    }
    // Cifras ya con la regla de 10 (las vistas la aplican; `armarInstantanea` la repite).
    const [filaObra] = await this.#leer<FilaResultado>(
      'v_resultado_obra',
      {
        select: 'obra_id,base,pocas_opiniones,promedio,distribucion,temas_top',
        obra_id: `eq.${obraId}`,
        limit: '1',
      },
      'el resultado de la obra',
    );
    const resultadosPuntos: Record<string, CifrasPublicas> = {};
    if (puntos.length > 0) {
      const filasPuntos = await this.#leer<FilaResultado>(
        'v_resultado_punto',
        {
          select: 'punto_id,base,pocas_opiniones,promedio,distribucion,temas_top',
          punto_id: enLista(puntos.map((p) => p.id)),
        },
        'el resultado de los puntos',
      );
      const porPunto = new Map(filasPuntos.map((f) => [f.punto_id, f]));
      for (const p of puntos) resultadosPuntos[p.codigo] = aCifras(porPunto.get(p.id));
    }
    const temas = await this.#leer<{ id: string; texto_es: string; texto_en: string }>(
      'temas',
      {
        municipalidad_id: `eq.${obra.municipalidad_id}`,
        estado: 'eq.activo',
        select: 'id,texto_es,texto_en',
        order: 'texto_es.asc',
      },
      'los temas',
    );
    const respuestas = await this.#leer<{
      id: string;
      publicada_en: string;
      texto_es: string;
      texto_en: string | null;
      texto_en_estado: string;
    }>(
      'respuestas',
      {
        obra_id: `eq.${obraId}`,
        estado: 'eq.publicada',
        select: 'id,publicada_en,texto_es,texto_en,texto_en_estado',
        order: 'publicada_en.desc',
      },
      'las respuestas publicadas',
    );
    const frecuentes = await this.#leer<{
      id: string;
      pregunta_es: string;
      respuesta_es: string;
      pregunta_en: string | null;
      respuesta_en: string | null;
      texto_en_estado: string;
    }>(
      'preguntas_frecuentes',
      {
        obra_id: `eq.${obraId}`,
        estado: 'eq.publicada',
        select: 'id,pregunta_es,respuesta_es,pregunta_en,respuesta_en,texto_en_estado',
        order: 'publicada_en.desc',
      },
      'las preguntas frecuentes',
    );
    const borrados = await this.#leer<{ cantidad: number; ejecutado_en: string }>(
      'borrados_por_plazo',
      { obra_id: `eq.${obraId}`, select: 'cantidad,ejecutado_en' },
      'los borrados por plazo',
    );
    return {
      obra: {
        cui: obra.cui,
        nombre: obra.nombre,
        estado: obra.estado,
        municipalidad: muni?.nombre ?? '',
        demostracion: muni?.es_demostracion === true,
      },
      ficha: ficha ? aFichaObra(ficha) : null,
      resultados: { obra: aCifras(filaObra), puntos: resultadosPuntos },
      temas: temas.map((t) => ({ id: t.id, es: t.texto_es, en: t.texto_en })),
      puntos: puntos.map((p) => ({
        id: p.id,
        codigo: p.codigo,
        nombre: p.nombre_publico,
        estado: p.estado,
      })),
      fotos,
      respuestas: respuestas.map((r) => ({
        id: r.id,
        publicadaEn: new Date(r.publicada_en),
        textoEs: r.texto_es,
        textoEn: r.texto_en_estado === 'aprobada' ? r.texto_en : null,
        enAprobado: r.texto_en_estado === 'aprobada' && r.texto_en !== null,
      })),
      preguntasFrecuentes: frecuentes.map((q) => {
        const en = q.texto_en_estado === 'aprobada' && q.pregunta_en && q.respuesta_en;
        return {
          id: q.id,
          preguntaEs: q.pregunta_es,
          respuestaEs: q.respuesta_es,
          preguntaEn: en ? q.pregunta_en : null,
          respuestaEn: en ? q.respuesta_en : null,
        };
      }),
      borrados: borrados.map((b) => ({
        cantidad: Number(b.cantidad),
        ejecutadoEn: new Date(b.ejecutado_en),
      })),
    };
  }

  async guardar(
    obraId: string,
    cui: string,
    datos: InstantaneaPublica,
    versionAnterior: number | null,
  ): Promise<boolean> {
    if (versionAnterior === null) {
      const r = await this.#cliente.pedir(
        'POST',
        'instantaneas_publicas',
        consulta({}),
        {
          obra_id: obraId,
          cui,
          esquema: 1,
          version: 1,
          datos,
          generada_en: datos.generadaEn,
          sucia: false,
          sucia_desde: null,
        },
        'return=representation',
      );
      if (r.ok) return true;
      if (codigoError(r.cuerpo) === UNICIDAD) return false;
      throw new ErrorDatos('la instantánea pública', codigoError(r.cuerpo));
    }
    const r = await this.#cliente.pedir(
      'PATCH',
      'instantaneas_publicas',
      consulta({ obra_id: `eq.${obraId}`, version: `eq.${versionAnterior}`, select: 'obra_id' }),
      {
        version: versionAnterior + 1,
        datos,
        generada_en: datos.generadaEn,
        sucia: false,
        sucia_desde: null,
      },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('la instantánea pública', codigoError(r.cuerpo));
    return filas(r.cuerpo).length === 1;
  }

  async marcarSucia(obraId: string, ahora: Date): Promise<void> {
    const r = await this.#cliente.pedir(
      'PATCH',
      'instantaneas_publicas',
      consulta({ obra_id: `eq.${obraId}`, sucia: 'eq.false' }),
      { sucia: true, sucia_desde: ahora.toISOString() },
    );
    if (!r.ok) throw new ErrorDatos('la marca de instantánea sucia', codigoError(r.cuerpo));
  }

  async porRegenerar(ahora: Date, maxEdadHoras: number): Promise<readonly string[]> {
    const limite = new Date(ahora.getTime() - maxEdadHoras * 3_600_000).toISOString();
    const f = await this.#leer<{ obra_id: string }>(
      'instantaneas_publicas',
      {
        select: 'obra_id,obras!inner(estado)',
        'obras.estado': 'in.(activa,terminada)',
        or: `(sucia.eq.true,generada_en.lt.${limite})`,
      },
      'las instantáneas por regenerar',
    );
    return f.map((x) => x.obra_id);
  }

  async obraDeCui(cui: string): Promise<string | undefined> {
    const [f] = await this.#leer<{ id: string }>(
      'obras',
      { cui: `eq.${cui}`, estado: 'in.(activa,terminada)', select: 'id', limit: '1' },
      'la obra por CUI',
    );
    return f?.id;
  }

  async obraDeCaptura(capturaId: string): Promise<string | undefined> {
    if (!UUID.test(capturaId)) return undefined;
    const [f] = await this.#leer<{ puntos_foto: { obra_id: string } | null }>(
      'capturas',
      { id: `eq.${capturaId}`, select: 'puntos_foto(obra_id)' },
      'la obra de la captura',
    );
    return f?.puntos_foto?.obra_id;
  }

  async obraDePunto(puntoId: string): Promise<string | undefined> {
    if (!UUID.test(puntoId)) return undefined;
    const [f] = await this.#leer<{ obra_id: string }>(
      'puntos_foto',
      { id: `eq.${puntoId}`, select: 'obra_id' },
      'la obra del punto',
    );
    return f?.obra_id;
  }
}

/** Versiones livianas de las fotos aprobadas (D-95, D-96). Solo `service_role`. */
export class RepositorioReducidasPostgrest implements RepositorioReducidas {
  readonly #cliente: ClientePostgrest;
  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async #leer<T>(tabla: string, filtros: Record<string, string>, operacion: string): Promise<T[]> {
    const r = await this.#cliente.pedir('GET', tabla, consulta(filtros));
    if (!r.ok) throw new ErrorDatos(operacion, codigoError(r.cuerpo));
    return filas<T>(r.cuerpo);
  }

  async guardar(capturaId: string, clave: string, anchos: readonly number[]): Promise<void> {
    const r = await this.#cliente.pedir(
      'POST',
      'versiones_reducidas',
      consulta({}),
      { captura_id: capturaId, clave, anchos },
      'return=minimal',
    );
    if (!r.ok) throw new ErrorDatos('la versión liviana', codigoError(r.cuerpo));
  }

  async porClave(clave: string): Promise<{ readonly capturaId: string } | undefined> {
    const [f] = await this.#leer<{ captura_id: string }>(
      'versiones_reducidas',
      { clave: `eq.${clave}`, select: 'captura_id', limit: '1' },
      'la versión liviana por clave',
    );
    return f && { capturaId: f.captura_id };
  }

  async deCaptura(capturaId: string): Promise<VersionReducida | undefined> {
    const [f] = await this.#leer<{ clave: string; anchos: number[] }>(
      'versiones_reducidas',
      { captura_id: `eq.${capturaId}`, select: 'clave,anchos' },
      'la versión liviana de la captura',
    );
    return f && { clave: f.clave, anchos: f.anchos };
  }

  async borrar(capturaId: string): Promise<void> {
    const r = await this.#cliente.pedir(
      'DELETE',
      'versiones_reducidas',
      consulta({ captura_id: `eq.${capturaId}` }),
    );
    if (!r.ok) throw new ErrorDatos('el borrado de la versión liviana', codigoError(r.cuerpo));
  }

  async aprobadasSinReducida(
    limite: number,
  ): Promise<readonly { readonly capturaId: string; readonly objeto: string }[]> {
    const f = await this.#leer<{ id: string; objeto: string }>(
      'capturas',
      {
        estado: 'eq.aprobada',
        select: 'id,objeto,versiones_reducidas(captura_id)',
        versiones_reducidas: 'is.null',
        order: 'capturada_en.asc',
        limit: String(limite),
      },
      'las fotos sin versión liviana',
    );
    return f.map((x) => ({ capturaId: x.id, objeto: x.objeto }));
  }

  async clavesDeDemostracion(): Promise<readonly VersionReducida[]> {
    const municipalidades = await this.#leer<{ id: string }>(
      'municipalidades',
      { es_demostracion: 'eq.true', select: 'id' },
      'la municipalidad de demostración',
    );
    if (municipalidades.length === 0) return [];
    const obras = await this.#leer<{ id: string }>(
      'obras',
      { municipalidad_id: enLista(municipalidades.map((m) => m.id)), select: 'id' },
      'las obras de demostración',
    );
    if (obras.length === 0) return [];
    const puntos = await this.#leer<{ id: string }>(
      'puntos_foto',
      { obra_id: enLista(obras.map((o) => o.id)), select: 'id' },
      'los puntos de demostración',
    );
    if (puntos.length === 0) return [];
    const capturas = await this.#leer<{ id: string }>(
      'capturas',
      { punto_id: enLista(puntos.map((p) => p.id)), select: 'id' },
      'las capturas de demostración',
    );
    if (capturas.length === 0) return [];
    const f = await this.#leer<{ clave: string; anchos: number[] }>(
      'versiones_reducidas',
      { captura_id: enLista(capturas.map((c) => c.id)), select: 'clave,anchos' },
      'las versiones livianas de demostración',
    );
    return f.map((x) => ({ clave: x.clave, anchos: x.anchos }));
  }
}

// ---------------------------------------------------------------------------------------------
// API y webhooks (008; T047). Las claves de cliente llaman a `guardar_obra_api` como `anon`
// (D-113 revisada: sin rol propio ni `set role`); el resto, como `service_role` o con el JWT de la
// funcionaria cuando la RLS debe decidir por ella.

const aBytea = (texto: string): string => `\\x${Buffer.from(texto, 'utf8').toString('hex')}`;
const deBytea = (valor: string | null): string | null => {
  if (valor === null) return null;
  const hex = valor.startsWith('\\x') ? valor.slice(2) : valor;
  return Buffer.from(hex, 'hex').toString('utf8');
};
const hexABytea = (hex: string): string => `\\x${hex}`;
const deHexAHex = (valor: string): string => (valor.startsWith('\\x') ? valor.slice(2) : valor);
const aFecha = (valor: string | null): Date | null => (valor === null ? null : new Date(valor));

interface FilaClaveApi {
  id: string;
  municipalidad_id: string;
  nombre: string;
  prefijo: string;
  hash: string;
  alcances: AlcanceClaveApi[];
  estado: 'activa' | 'revocada';
  creada_por: string;
  creada_en: string;
  revocada_en: string | null;
  reemplazada_por: string | null;
  ultimo_uso_en: string | null;
}

const COLUMNAS_CLAVE =
  'id,municipalidad_id,nombre,prefijo,hash,alcances,estado,creada_por,creada_en,revocada_en,reemplazada_por,ultimo_uso_en';

function aClave(f: FilaClaveApi): ClaveApiDatos {
  return {
    id: f.id,
    municipalidadId: f.municipalidad_id,
    nombre: f.nombre,
    prefijo: f.prefijo,
    hashHex: deHexAHex(f.hash),
    alcances: f.alcances,
    estado: f.estado,
    creadaPor: f.creada_por,
    creadaEn: new Date(f.creada_en),
    revocadaEn: aFecha(f.revocada_en),
    reemplazadaPor: f.reemplazada_por,
    ultimoUsoEn: aFecha(f.ultimo_uso_en),
  };
}

export class RepositorioClavesApiPostgrest implements RepositorioClavesApi {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async #insertar(n: NuevaClaveApi): Promise<ClaveApiDatos> {
    const r = await this.#cliente.pedir(
      'POST',
      'claves_api',
      consulta({ select: COLUMNAS_CLAVE }),
      {
        ...(n.id && { id: n.id }),
        municipalidad_id: n.municipalidadId,
        nombre: n.nombre,
        prefijo: n.prefijo,
        hash: hexABytea(n.hashHex),
        alcances: n.alcances,
        creada_por: n.creadaPor,
        creada_en: n.creadaEn.toISOString(),
      },
      'return=representation',
    );
    const [fila] = filas<FilaClaveApi>(r.cuerpo);
    if (!r.ok || !fila) throw new ErrorDatos('el alta de la clave de API', codigoError(r.cuerpo));
    return aClave(fila);
  }

  crear(nueva: NuevaClaveApi): Promise<ClaveApiDatos> {
    return this.#insertar(nueva);
  }

  async buscarPorHash(hashHex: string): Promise<ClaveApiDatos | null> {
    const r = await this.#cliente.pedir(
      'GET',
      'claves_api',
      consulta({ select: COLUMNAS_CLAVE, hash: `eq.${hexABytea(hashHex)}`, limit: '1' }),
    );
    if (!r.ok) throw new ErrorDatos('la lectura de la clave de API', codigoError(r.cuerpo));
    const [fila] = filas<FilaClaveApi>(r.cuerpo);
    return fila ? aClave(fila) : null;
  }

  async #revocar(
    municipalidadId: string,
    id: string,
    en: Date,
    reemplazadaPor: string | null,
  ): Promise<boolean> {
    const r = await this.#cliente.pedir(
      'PATCH',
      'claves_api',
      consulta({
        id: `eq.${id}`,
        municipalidad_id: `eq.${municipalidadId}`,
        estado: 'eq.activa',
        select: 'id',
      }),
      {
        estado: 'revocada',
        revocada_en: en.toISOString(),
        ...(reemplazadaPor && { reemplazada_por: reemplazadaPor }),
      },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('la revocación de la clave de API', codigoError(r.cuerpo));
    return filas(r.cuerpo).length === 1;
  }

  revocar(municipalidadId: string, id: string, en: Date): Promise<boolean> {
    return this.#revocar(municipalidadId, id, en, null);
  }

  /**
   * PostgREST no tiene transacciones de varias sentencias: se inserta la nueva y se revoca la
   * anterior con su condición (`estado = activa`). Si otra llamada ganó la carrera, la nueva se
   * revoca y se devuelve `null`, así que nunca quedan dos claves activas por una rotación.
   */
  async rotar(
    municipalidadId: string,
    id: string,
    nueva: Omit<NuevaClaveApi, 'municipalidadId' | 'alcances'>,
  ): Promise<ClaveApiDatos | null> {
    const r = await this.#cliente.pedir(
      'GET',
      'claves_api',
      consulta({
        select: COLUMNAS_CLAVE,
        id: `eq.${id}`,
        municipalidad_id: `eq.${municipalidadId}`,
        estado: 'eq.activa',
        limit: '1',
      }),
    );
    if (!r.ok) throw new ErrorDatos('la lectura de la clave de API', codigoError(r.cuerpo));
    const [vieja] = filas<FilaClaveApi>(r.cuerpo);
    if (!vieja) return null;
    const creada = await this.#insertar({ ...nueva, municipalidadId, alcances: vieja.alcances });
    if (await this.#revocar(municipalidadId, id, nueva.creadaEn, creada.id)) return creada;
    await this.#revocar(municipalidadId, creada.id, nueva.creadaEn, null);
    return null;
  }

  async listar(municipalidadId: string): Promise<readonly ClaveApiDatos[]> {
    const r = await this.#cliente.pedir(
      'GET',
      'claves_api',
      consulta({
        select: COLUMNAS_CLAVE,
        municipalidad_id: `eq.${municipalidadId}`,
        order: 'creada_en.asc',
      }),
    );
    if (!r.ok) throw new ErrorDatos('el listado de claves de API', codigoError(r.cuerpo));
    return filas<FilaClaveApi>(r.cuerpo).map(aClave);
  }

  async marcarUso(id: string, ahora: Date): Promise<void> {
    const haceUnaHora = new Date(ahora.getTime() - 3_600_000).toISOString();
    const r = await this.#cliente.pedir(
      'PATCH',
      'claves_api',
      consulta({ id: `eq.${id}`, or: `(ultimo_uso_en.is.null,ultimo_uso_en.lte.${haceUnaHora})` }),
      { ultimo_uso_en: ahora.toISOString() },
      'return=minimal',
    );
    if (!r.ok) throw new ErrorDatos('el uso de la clave de API', codigoError(r.cuerpo));
  }
}

function aResultadoObra(cuerpo: unknown): ResultadoGuardarObra | { resultado: 'error' } {
  const o = (cuerpo ?? {}) as { resultado?: string; version?: number | string };
  switch (o.resultado) {
    case 'creada':
    case 'actualizada':
    case 'sin_cambios':
    case 'version_distinta':
      return { resultado: o.resultado, version: Number(o.version) };
    case 'ajena':
    case 'sin_permiso':
      return { resultado: o.resultado };
    default:
      return { resultado: 'error' };
  }
}

export class RepositorioObrasApiPostgrest implements RepositorioObrasApi {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async guardar(
    contexto: ContextoClaveApi,
    cui: string,
    datos: DatosObraApi,
    versionEsperada: number | null,
  ): Promise<ResultadoGuardarObra> {
    if (!contexto.clave) throw new Error('guardar_obra_api necesita la clave en claro');
    const r = await this.#cliente.pedir(
      'POST',
      'rpc/guardar_obra_api',
      consulta({}),
      {
        p_clave: contexto.clave,
        p_municipalidad_id: contexto.municipalidadId,
        p_cui: cui,
        p_datos: datos,
        p_version_esperada: versionEsperada,
      },
      undefined,
      undefined,
      true,
    );
    if (!r.ok) throw new ErrorDatos('guardar_obra_api', codigoError(r.cuerpo));
    const res = aResultadoObra(r.cuerpo);
    if (res.resultado === 'error') throw new ErrorDatos('guardar_obra_api (respuesta)', undefined);
    return res;
  }
}

interface FilaSuscripcion {
  id: string;
  municipalidad_id: string;
  clave_id: string;
  url: string;
  tipos: TipoEventoSalida[];
  estado: 'activa' | 'desactivada';
  creada_en: string;
  actualizada_en: string;
  secreto_anterior_hasta: string | null;
}

const COLUMNAS_SUSCRIPCION =
  'id,municipalidad_id,clave_id,url,tipos,estado,creada_en,actualizada_en,secreto_anterior_hasta';

function aSuscripcion(f: FilaSuscripcion): SuscripcionWebhookDatos {
  return {
    id: f.id,
    municipalidadId: f.municipalidad_id,
    claveId: f.clave_id,
    url: f.url,
    tipos: f.tipos,
    estado: f.estado,
    creadaEn: new Date(f.creada_en),
    actualizadaEn: new Date(f.actualizada_en),
    secretoAnteriorHasta: aFecha(f.secreto_anterior_hasta),
  };
}

interface FilaEnvioCompleto {
  id: string;
  evento_id: string;
  suscripcion_id: string;
  municipalidad_id: string;
  intentos: number;
  creado_en: string;
  eventos_salida: {
    tipo: TipoEventoSalida;
    clave_idempotencia: string;
    cuerpo: Record<string, unknown>;
  } | null;
  suscripciones_webhook: {
    url: string;
    secreto_cifrado: string;
    secreto_anterior_cifrado: string | null;
    secreto_anterior_hasta: string | null;
  } | null;
}

/** Suscripciones, expansión y envíos sobre PostgREST como `service_role` (D-111, D-112). */
export class RepositorioWebhooksPostgrest implements RepositorioWebhooks {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async crearSuscripcion(nueva: NuevaSuscripcionWebhook): Promise<SuscripcionWebhookDatos> {
    const r = await this.#cliente.pedir(
      'POST',
      'suscripciones_webhook',
      consulta({ select: COLUMNAS_SUSCRIPCION }),
      {
        id: nueva.id,
        municipalidad_id: nueva.municipalidadId,
        clave_id: nueva.claveId,
        url: nueva.url,
        tipos: nueva.tipos,
        secreto_cifrado: aBytea(nueva.secretoCifrado),
        creada_en: nueva.creadaEn.toISOString(),
        actualizada_en: nueva.creadaEn.toISOString(),
      },
      'return=representation',
    );
    const [fila] = filas<FilaSuscripcion>(r.cuerpo);
    if (!r.ok || !fila) throw new ErrorDatos('el alta de la suscripción', codigoError(r.cuerpo));
    return aSuscripcion(fila);
  }

  async listarSuscripciones(
    municipalidadId: string,
    claveId?: string,
  ): Promise<readonly SuscripcionWebhookDatos[]> {
    const r = await this.#cliente.pedir(
      'GET',
      'suscripciones_webhook',
      consulta({
        select: COLUMNAS_SUSCRIPCION,
        municipalidad_id: `eq.${municipalidadId}`,
        ...(claveId && { clave_id: `eq.${claveId}` }),
        order: 'creada_en.asc',
      }),
    );
    if (!r.ok) throw new ErrorDatos('el listado de suscripciones', codigoError(r.cuerpo));
    return filas<FilaSuscripcion>(r.cuerpo).map(aSuscripcion);
  }

  async obtenerSuscripcion(
    municipalidadId: string,
    id: string,
  ): Promise<SuscripcionWebhookDatos | null> {
    const r = await this.#cliente.pedir(
      'GET',
      'suscripciones_webhook',
      consulta({
        select: COLUMNAS_SUSCRIPCION,
        id: `eq.${id}`,
        municipalidad_id: `eq.${municipalidadId}`,
        limit: '1',
      }),
    );
    if (!r.ok) throw new ErrorDatos('la lectura de la suscripción', codigoError(r.cuerpo));
    const [fila] = filas<FilaSuscripcion>(r.cuerpo);
    return fila ? aSuscripcion(fila) : null;
  }

  /** El disparador `suscripcion_desactivada` pasa sus envíos pendientes a `fallido` en la base. */
  async #desactivar(filtro: Record<string, string>): Promise<number> {
    const r = await this.#cliente.pedir(
      'PATCH',
      'suscripciones_webhook',
      consulta({ ...filtro, estado: 'eq.activa', select: 'id' }),
      { estado: 'desactivada' },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('la desactivación de la suscripción', codigoError(r.cuerpo));
    return filas(r.cuerpo).length;
  }

  async desactivarSuscripcion(municipalidadId: string, id: string): Promise<boolean> {
    return (
      (await this.#desactivar({ id: `eq.${id}`, municipalidad_id: `eq.${municipalidadId}` })) === 1
    );
  }

  async cambiarSuscripcion(
    municipalidadId: string,
    id: string,
    cambios: {
      readonly url?: string;
      readonly tipos?: readonly TipoEventoSalida[];
      readonly estado?: 'activa' | 'desactivada';
    },
  ): Promise<SuscripcionWebhookDatos | null> {
    const r = await this.#cliente.pedir(
      'PATCH',
      'suscripciones_webhook',
      consulta({
        id: `eq.${id}`,
        municipalidad_id: `eq.${municipalidadId}`,
        select: COLUMNAS_SUSCRIPCION,
      }),
      {
        ...(cambios.url !== undefined && { url: cambios.url }),
        ...(cambios.tipos !== undefined && { tipos: [...cambios.tipos] }),
        ...(cambios.estado !== undefined && { estado: cambios.estado }),
      },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el cambio de la suscripción', codigoError(r.cuerpo));
    const [fila] = filas<FilaSuscripcion>(r.cuerpo);
    return fila ? aSuscripcion(fila) : null;
  }

  desactivarDeClave(claveId: string): Promise<number> {
    return this.#desactivar({ clave_id: `eq.${claveId}` });
  }

  async rotarSecreto(
    municipalidadId: string,
    id: string,
    nuevoCifrado: string,
    anteriorHasta: Date,
  ): Promise<boolean> {
    const actual = await this.#cliente.pedir(
      'GET',
      'suscripciones_webhook',
      consulta({
        select: 'secreto_cifrado',
        id: `eq.${id}`,
        municipalidad_id: `eq.${municipalidadId}`,
        estado: 'eq.activa',
        limit: '1',
      }),
    );
    const [vigente] = filas<{ secreto_cifrado: string }>(actual.cuerpo);
    if (!actual.ok || !vigente) return false;
    const r = await this.#cliente.pedir(
      'PATCH',
      'suscripciones_webhook',
      consulta({
        id: `eq.${id}`,
        municipalidad_id: `eq.${municipalidadId}`,
        secreto_cifrado: `eq.${vigente.secreto_cifrado}`,
        select: 'id',
      }),
      {
        secreto_cifrado: aBytea(nuevoCifrado),
        secreto_anterior_cifrado: vigente.secreto_cifrado,
        secreto_anterior_hasta: anteriorHasta.toISOString(),
      },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('la rotación del secreto', codigoError(r.cuerpo));
    return filas(r.cuerpo).length === 1;
  }

  async expandir(limite: number): Promise<number> {
    const r = await this.#cliente.pedir('POST', 'rpc/expandir_eventos', consulta({}), {
      p_limite: limite,
    });
    if (!r.ok) throw new ErrorDatos('expandir_eventos', codigoError(r.cuerpo));
    return Number(r.cuerpo);
  }

  async tomar(
    limite: number,
    hasta: Date,
    eventoIds?: readonly string[],
  ): Promise<readonly EnvioParaEnviar[]> {
    // `tomar_envios` no filtra por evento: con `eventoIds` se piden más y se devuelven al arriendo
    // vencido los que no son de esos eventos, para que el cron los tome en su turno.
    const r = await this.#cliente.pedir('POST', 'rpc/tomar_envios', consulta({}), {
      p_limite: limite,
      p_hasta: hasta.toISOString(),
    });
    if (!r.ok) throw new ErrorDatos('tomar_envios', codigoError(r.cuerpo));
    const tomados = filas<{ id: string; evento_id: string }>(r.cuerpo);
    const propios = eventoIds ? tomados.filter((t) => eventoIds.includes(t.evento_id)) : tomados;
    const ajenos = tomados.filter((t) => !propios.includes(t));
    if (ajenos.length > 0) {
      await this.#cliente.pedir(
        'PATCH',
        'envios_webhook',
        consulta({ id: `in.(${ajenos.map((a) => a.id).join(',')})` }),
        { bloqueado_hasta: null },
        'return=minimal',
      );
    }
    if (propios.length === 0) return [];
    const d = await this.#cliente.pedir(
      'GET',
      'envios_webhook',
      consulta({
        select:
          'id,evento_id,suscripcion_id,municipalidad_id,intentos,creado_en,eventos_salida(tipo,clave_idempotencia,cuerpo),suscripciones_webhook(url,secreto_cifrado,secreto_anterior_cifrado,secreto_anterior_hasta)',
        id: `in.(${propios.map((p) => p.id).join(',')})`,
      }),
    );
    if (!d.ok) throw new ErrorDatos('la lectura de los envíos tomados', codigoError(d.cuerpo));
    const salida: EnvioParaEnviar[] = [];
    for (const f of filas<FilaEnvioCompleto>(d.cuerpo)) {
      if (!f.eventos_salida || !f.suscripciones_webhook) continue;
      salida.push({
        id: f.id,
        eventoId: f.evento_id,
        suscripcionId: f.suscripcion_id,
        municipalidadId: f.municipalidad_id,
        intentos: f.intentos,
        creadoEn: new Date(f.creado_en),
        url: f.suscripciones_webhook.url,
        tipo: f.eventos_salida.tipo,
        claveIdempotencia: f.eventos_salida.clave_idempotencia,
        cuerpo: f.eventos_salida.cuerpo,
        secretos: {
          secretoCifrado: deBytea(f.suscripciones_webhook.secreto_cifrado) ?? '',
          secretoAnteriorCifrado: deBytea(f.suscripciones_webhook.secreto_anterior_cifrado),
          secretoAnteriorHasta: aFecha(f.suscripciones_webhook.secreto_anterior_hasta),
        },
      });
    }
    return salida;
  }

  async cerrar(envioId: string, intento: ResultadoIntento): Promise<EstadoEnvio | null> {
    const r = await this.#cliente.pedir('POST', 'rpc/cerrar_envio', consulta({}), {
      p_id: envioId,
      p_entregado: intento.entregado,
      p_codigo: intento.codigo,
      p_motivo: intento.motivo,
      p_proximo: intento.proximo.toISOString(),
    });
    if (!r.ok) throw new ErrorDatos('cerrar_envio', codigoError(r.cuerpo));
    return typeof r.cuerpo === 'string' ? (r.cuerpo as EstadoEnvio) : null;
  }

  async fallidos(municipalidadId: string, limite: number): Promise<readonly EnvioFallidoDatos[]> {
    const r = await this.#cliente.pedir(
      'GET',
      'envios_webhook',
      consulta({
        select:
          'id,evento_id,suscripcion_id,intentos,ultimo_codigo,ultimo_motivo,creado_en,eventos_salida(tipo)',
        municipalidad_id: `eq.${municipalidadId}`,
        estado: 'eq.fallido',
        order: 'creado_en.desc',
        limit: String(limite),
      }),
    );
    if (!r.ok) throw new ErrorDatos('el listado de envíos fallidos', codigoError(r.cuerpo));
    return filas<{
      id: string;
      evento_id: string;
      suscripcion_id: string;
      intentos: number;
      ultimo_codigo: number | null;
      ultimo_motivo: string | null;
      creado_en: string;
      eventos_salida: { tipo: TipoEventoSalida } | null;
    }>(r.cuerpo).map((f) => ({
      id: f.id,
      eventoId: f.evento_id,
      suscripcionId: f.suscripcion_id,
      tipo: f.eventos_salida?.tipo ?? 'punto.actualizado',
      intentos: f.intentos,
      ultimoCodigo: f.ultimo_codigo,
      ultimoMotivo: f.ultimo_motivo,
      creadoEn: new Date(f.creado_en),
    }));
  }

  async reintentar(municipalidadId: string, envioId: string, ahora: Date): Promise<boolean> {
    const r = await this.#cliente.pedir(
      'PATCH',
      'envios_webhook',
      consulta({
        id: `eq.${envioId}`,
        municipalidad_id: `eq.${municipalidadId}`,
        estado: 'eq.fallido',
        select: 'id',
      }),
      { estado: 'pendiente', proximo_intento_en: ahora.toISOString(), bloqueado_hasta: null },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el reintento del envío', codigoError(r.cuerpo));
    return filas(r.cuerpo).length === 1;
  }

  async proximoIntentoEn(): Promise<Date | null> {
    const r = await this.#cliente.pedir(
      'GET',
      'envios_webhook',
      consulta({
        select: 'proximo_intento_en',
        estado: 'eq.pendiente',
        order: 'proximo_intento_en.asc',
        limit: '1',
      }),
    );
    if (!r.ok) throw new ErrorDatos('el próximo intento', codigoError(r.cuerpo));
    const [fila] = filas<{ proximo_intento_en: string }>(r.cuerpo);
    return fila ? new Date(fila.proximo_intento_en) : null;
  }
}

interface FilaCargaCsv {
  id: string;
  municipalidad_id: string;
  creada_por: string;
  nombre_archivo: string;
  filas_total: number;
  filas_procesadas: number;
  aceptadas: number;
  sin_cambios: number;
  rechazos: CargaCsvDatos['rechazos'];
  estado: CargaCsvDatos['estado'];
  creada_en: string;
  terminada_en: string | null;
}

const COLUMNAS_CARGA =
  'id,municipalidad_id,creada_por,nombre_archivo,filas_total,filas_procesadas,aceptadas,sin_cambios,rechazos,estado,creada_en,terminada_en';

function aCarga(f: FilaCargaCsv): CargaCsvDatos {
  return {
    id: f.id,
    municipalidadId: f.municipalidad_id,
    creadaPor: f.creada_por,
    nombreArchivo: f.nombre_archivo,
    filasTotal: f.filas_total,
    filasProcesadas: f.filas_procesadas,
    aceptadas: f.aceptadas,
    sinCambios: f.sin_cambios,
    rechazos: f.rechazos,
    estado: f.estado,
    creadaEn: new Date(f.creada_en),
    terminadaEn: aFecha(f.terminada_en),
  };
}

/** Cargas CSV como `service_role`; `guardarLote` con el JWT de la funcionaria (RLS de CSV). */
export class RepositorioCargasCsvPostgrest implements RepositorioCargasCsv {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async crear(nueva: NuevaCargaCsv): Promise<CargaCsvDatos> {
    const r = await this.#cliente.pedir(
      'POST',
      'cargas_csv',
      consulta({ select: COLUMNAS_CARGA }),
      {
        id: nueva.id,
        municipalidad_id: nueva.municipalidadId,
        creada_por: nueva.creadaPor,
        nombre_archivo: nueva.nombreArchivo,
        contenido: nueva.contenido,
        filas_total: nueva.filasTotal,
        creada_en: nueva.creadaEn.toISOString(),
      },
      'return=representation',
    );
    const [fila] = filas<FilaCargaCsv>(r.cuerpo);
    if (!r.ok || !fila) throw new ErrorDatos('el alta de la carga CSV', codigoError(r.cuerpo));
    return aCarga(fila);
  }

  async obtener(municipalidadId: string, id: string): Promise<CargaCsvDatos | null> {
    const r = await this.#cliente.pedir(
      'GET',
      'cargas_csv',
      consulta({
        select: COLUMNAS_CARGA,
        id: `eq.${id}`,
        municipalidad_id: `eq.${municipalidadId}`,
        limit: '1',
      }),
    );
    if (!r.ok) throw new ErrorDatos('la lectura de la carga CSV', codigoError(r.cuerpo));
    const [fila] = filas<FilaCargaCsv>(r.cuerpo);
    return fila ? aCarga(fila) : null;
  }

  async listar(municipalidadId: string, limite: number): Promise<readonly CargaCsvDatos[]> {
    const r = await this.#cliente.pedir(
      'GET',
      'cargas_csv',
      consulta({
        select: COLUMNAS_CARGA,
        municipalidad_id: `eq.${municipalidadId}`,
        order: 'creada_en.desc',
        limit: String(limite),
      }),
    );
    if (!r.ok) throw new ErrorDatos('el listado de cargas CSV', codigoError(r.cuerpo));
    return filas<FilaCargaCsv>(r.cuerpo).map(aCarga);
  }

  async contenido(municipalidadId: string, id: string): Promise<string | null> {
    const r = await this.#cliente.pedir(
      'GET',
      'cargas_csv',
      consulta({
        select: 'contenido',
        id: `eq.${id}`,
        municipalidad_id: `eq.${municipalidadId}`,
        limit: '1',
      }),
    );
    if (!r.ok) throw new ErrorDatos('la lectura del contenido CSV', codigoError(r.cuerpo));
    const [fila] = filas<{ contenido: string | null }>(r.cuerpo);
    return fila?.contenido ?? null;
  }

  async avanzar(municipalidadId: string, id: string, avance: AvanceCargaCsv): Promise<boolean> {
    const actual = await this.#cliente.pedir(
      'GET',
      'cargas_csv',
      consulta({
        select: 'filas_procesadas,aceptadas,sin_cambios,rechazos',
        id: `eq.${id}`,
        municipalidad_id: `eq.${municipalidadId}`,
        estado: 'eq.procesando',
        limit: '1',
      }),
    );
    const [f] = filas<
      Pick<FilaCargaCsv, 'filas_procesadas' | 'aceptadas' | 'sin_cambios' | 'rechazos'>
    >(actual.cuerpo);
    if (!actual.ok || !f) return false;
    // Compara y cambia: si otro tramo avanzó entre la lectura y la escritura, no se pisa.
    const r = await this.#cliente.pedir(
      'PATCH',
      'cargas_csv',
      consulta({
        id: `eq.${id}`,
        municipalidad_id: `eq.${municipalidadId}`,
        estado: 'eq.procesando',
        filas_procesadas: `eq.${f.filas_procesadas}`,
        select: 'id',
      }),
      {
        filas_procesadas: f.filas_procesadas + avance.filasProcesadas,
        aceptadas: f.aceptadas + avance.aceptadas,
        sin_cambios: f.sin_cambios + avance.sinCambios,
        rechazos: [...f.rechazos, ...avance.rechazos],
      },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el avance de la carga CSV', codigoError(r.cuerpo));
    return filas(r.cuerpo).length === 1;
  }

  async terminar(
    municipalidadId: string,
    id: string,
    estado: 'terminada' | 'fallida',
    en: Date,
  ): Promise<boolean> {
    const r = await this.#cliente.pedir(
      'PATCH',
      'cargas_csv',
      consulta({
        id: `eq.${id}`,
        municipalidad_id: `eq.${municipalidadId}`,
        estado: 'eq.procesando',
        select: 'id',
      }),
      { estado, terminada_en: en.toISOString(), contenido: null },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('el cierre de la carga CSV', codigoError(r.cuerpo));
    return filas(r.cuerpo).length === 1;
  }

  async guardarLote(
    actor: ActorPanel,
    municipalidadId: string,
    filasLote: readonly FilaLoteObras[],
  ): Promise<readonly ResultadoFilaLote[]> {
    const r = await this.#cliente.pedir(
      'POST',
      'rpc/guardar_obras_lote',
      consulta({}),
      {
        p_filas: filasLote.map((f) => ({
          cui: f.cui,
          datos: { ...f.datos, municipalidad_id: municipalidadId },
          version_esperada: f.versionEsperada ?? null,
        })),
      },
      undefined,
      actor.funcionarioId,
    );
    if (!r.ok) throw new ErrorDatos('guardar_obras_lote', codigoError(r.cuerpo));
    return filas<Record<string, unknown>>(r.cuerpo).map((x) => {
      const res = aResultadoObra(x);
      return res.resultado === 'error'
        ? { resultado: 'error' as const, codigo: String(x['codigo'] ?? 'desconocido') }
        : res;
    });
  }
}

export class ContadorLimitesPostgrest implements ContadorLimites {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async contar(sujeto: string, ventana: Date): Promise<number> {
    const r = await this.#cliente.pedir('POST', 'rpc/contar_pedido_api', consulta({}), {
      p_sujeto: hexABytea(sujeto),
      p_ventana: ventana.toISOString(),
    });
    if (!r.ok) throw new ErrorDatos('contar_pedido_api', codigoError(r.cuerpo));
    return Number(r.cuerpo);
  }
}

export class RepositorioEventosHechosPostgrest implements RepositorioEventosHechos {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async aprobarCapturaConEvento(
    actor: ActorPanel,
    captura: { readonly id: string; readonly objeto: string; readonly moderadaEn: Date },
    evento: EventoHecho,
  ): Promise<boolean> {
    const r = await this.#cliente.pedir(
      'POST',
      'rpc/aprobar_captura_con_evento',
      consulta({}),
      {
        p_id: captura.id,
        p_objeto: captura.objeto,
        p_moderada_en: captura.moderadaEn.toISOString(),
        p_municipalidad_id: evento.municipalidadId,
        p_clave: evento.clave,
        p_cuerpo: evento.cuerpo,
      },
      undefined,
      actor.funcionarioId,
    );
    if (!r.ok) throw new ErrorDatos('aprobar_captura_con_evento', codigoError(r.cuerpo));
    return r.cuerpo === true;
  }

  async guardarPuntoConEvento(
    actor: ActorPanel,
    punto: {
      readonly id: string;
      readonly obraId: string;
      readonly codigo: string;
      readonly nombrePublico: string;
      readonly lat: number;
      readonly lng: number;
      readonly radioM: number;
      readonly rumboRef: number;
      readonly inclinacionRef: number;
      readonly estado: string;
    },
    evento: EventoHecho,
  ): Promise<boolean> {
    const r = await this.#cliente.pedir(
      'POST',
      'rpc/guardar_punto_con_evento',
      consulta({}),
      {
        p_id: punto.id,
        p_obra_id: punto.obraId,
        p_codigo: punto.codigo,
        p_nombre_publico: punto.nombrePublico,
        p_lat: punto.lat,
        p_lng: punto.lng,
        p_radio_m: punto.radioM,
        p_rumbo_ref: punto.rumboRef,
        p_inclinacion_ref: punto.inclinacionRef,
        p_estado: punto.estado,
        p_municipalidad_id: evento.municipalidadId,
        p_clave: evento.clave,
        p_cuerpo: evento.cuerpo,
      },
      undefined,
      actor.funcionarioId,
    );
    if (!r.ok) throw new ErrorDatos('guardar_punto_con_evento', codigoError(r.cuerpo));
    return r.cuerpo === true;
  }

  async idsDeEventos(claves: readonly string[]): Promise<readonly string[]> {
    if (claves.length === 0) return [];
    const lista = claves.map((c) => `"${c.replace(/(["\\])/g, '\\$1')}"`).join(',');
    const r = await this.#cliente.pedir(
      'GET',
      'eventos_salida',
      consulta({ select: 'id', clave_idempotencia: `in.(${lista})` }),
    );
    if (!r.ok) throw new ErrorDatos('los eventos por clave', codigoError(r.cuerpo));
    return filas<{ id: string }>(r.cuerpo).map((f) => f.id);
  }
}

interface FilaPuntoParaAviso {
  punto_id: string;
  obra_id: string;
  municipalidad_id: string;
  cui: string;
  codigo: string;
  nombre_publico: string;
  creado_en: string;
  ultima_foto_en: string | null;
  avisado: boolean;
  avisos_emitidos: number;
}

/** Lo que leen y escriben las tareas de cron de los eventos (D-129), como `service_role`. */
export class RepositorioEventosProgramadosPostgrest implements RepositorioEventosProgramados {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  async puntosActivos(): Promise<readonly PuntoActivoParaAviso[]> {
    const r = await this.#cliente.pedir('POST', 'rpc/puntos_activos_para_aviso', consulta({}), {});
    if (!r.ok) throw new ErrorDatos('puntos_activos_para_aviso', codigoError(r.cuerpo));
    return filas<FilaPuntoParaAviso>(r.cuerpo).map((f) => ({
      puntoId: f.punto_id,
      obraId: f.obra_id,
      municipalidadId: f.municipalidad_id,
      cui: f.cui,
      codigo: f.codigo,
      nombrePublico: f.nombre_publico,
      creadoEn: new Date(f.creado_en),
      ultimaFotoEn: f.ultima_foto_en === null ? null : new Date(f.ultima_foto_en),
      avisado: f.avisado,
      avisosEmitidos: Number(f.avisos_emitidos),
    }));
  }

  async obrasVisibles(): Promise<readonly ObraVisibleParaEvento[]> {
    const r = await this.#cliente.pedir(
      'GET',
      'obras',
      consulta({ select: 'id,cui,municipalidad_id', estado: 'in.(activa,terminada)' }),
    );
    if (!r.ok) throw new ErrorDatos('las obras visibles', codigoError(r.cuerpo));
    return filas<{ id: string; cui: string; municipalidad_id: string }>(r.cuerpo).map((f) => ({
      obraId: f.id,
      municipalidadId: f.municipalidad_id,
      cui: f.cui,
    }));
  }

  async emitir(evento: EventoProgramado): Promise<string | null> {
    const r = await this.#cliente.pedir('POST', 'rpc/emitir_evento_programado', consulta({}), {
      p_municipalidad_id: evento.municipalidadId,
      p_tipo: evento.tipo,
      p_clave: evento.clave,
      p_cuerpo: evento.cuerpo,
      p_obra_id: evento.obraId,
      p_punto_id: evento.puntoId,
      p_n_aviso: evento.nAviso ?? null,
    });
    if (!r.ok) throw new ErrorDatos('emitir_evento_programado', codigoError(r.cuerpo));
    return typeof r.cuerpo === 'string' ? r.cuerpo : null;
  }

  async limpiarContadores(antes: Date): Promise<number> {
    const r = await this.#cliente.pedir('POST', 'rpc/limpiar_contadores_api', consulta({}), {
      p_antes: antes.toISOString(),
    });
    if (!r.ok) throw new ErrorDatos('limpiar_contadores_api', codigoError(r.cuerpo));
    return Number(r.cuerpo);
  }
}

// ---------------------------------------------------------------------------------------------
// Configuración y operación de la instalación (009; research.md D-131 a D-146)
//
// Reparto de credenciales (D-136, D-143): la configuración y las lecturas del operador van con la
// credencial del actor, para que la RLS decida; las altas, la auditoría de la instalación y la
// conservación, como `service_role`, después de que el servidor comprobó la sesión.

const NIVELES_CONFIGURACION: readonly Puertos009.NivelConfiguracion[] = [
  'instalacion',
  'municipalidad',
  'obra',
  'punto',
];

function mensajeError(cuerpo: unknown): string {
  if (cuerpo && typeof cuerpo === 'object') {
    const { message, details } = cuerpo as { message?: unknown; details?: unknown };
    return [message, details].filter((x): x is string => typeof x === 'string').join(' ');
  }
  return '';
}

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

function motivoDeDisparador(cuerpo: unknown): Puertos009.MotivoFijar | undefined {
  const mensaje = mensajeError(cuerpo);
  return MOTIVOS_FIJAR.find((m) => mensaje.startsWith(`${m}:`));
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

function aOperador(f: FilaOperador): Puertos009.OperadorPanel {
  return {
    id: f.id,
    correo: f.correo,
    nombre: f.nombre,
    estado: f.estado,
    factorConfirmadoEn: aFecha(f.factor_confirmado_en),
    invitadoPor: f.invitado_por,
    creadoEn: new Date(f.creado_en),
    bajaEn: aFecha(f.baja_en),
  };
}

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

/** Operadores, municipalidades y auditoría de la instalación sobre PostgREST (009). */
export class RepositorioOperacionPostgrest implements Puertos009.RepositorioOperacion {
  readonly #cliente: ClientePostgrest;
  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  /** `actor` pide la credencial del operador; sin él, corre como servicio. */
  #pedir(
    metodo: string,
    tabla: string,
    filtros: Record<string, string>,
    cuerpo?: unknown,
    prefer?: string,
    actor?: Puertos009.ActorOperacion,
  ) {
    return this.#cliente.pedir(metodo, tabla, consulta(filtros), cuerpo, prefer, actor?.id);
  }

  async listarOperadores() {
    const r = await this.#pedir('GET', 'operadores', {
      select: COLUMNAS_OPERADOR,
      order: 'creado_en.asc,id.asc',
    });
    if (!r.ok) throw new ErrorDatos('operadores', codigoError(r.cuerpo));
    return filas<FilaOperador>(r.cuerpo).map(aOperador);
  }

  async operador(id: string) {
    const r = await this.#pedir('GET', 'operadores', {
      select: COLUMNAS_OPERADOR,
      id: 'eq.' + id,
      limit: '1',
    });
    if (!r.ok) throw new ErrorDatos('operador', codigoError(r.cuerpo));
    const f = filas<FilaOperador>(r.cuerpo)[0];
    return f ? aOperador(f) : undefined;
  }

  async crearOperador(nuevo: Puertos009.NuevoOperador): Promise<Puertos009.ResultadoAltaOperador> {
    const r = await this.#pedir(
      'POST',
      'operadores',
      {},
      {
        id: nuevo.id,
        correo: nuevo.correo,
        nombre: nuevo.nombre,
        estado: 'invitado',
        invitado_por: nuevo.invitadoPor,
        creado_en: nuevo.creadoEn.toISOString(),
      },
    );
    if (r.ok) return 'ok';
    const codigo = codigoError(r.cuerpo);
    const texto = mensajeError(r.cuerpo);
    if (codigo === UNICIDAD) {
      return texto.includes('operadores_correo_uq') ? 'correo_repetido' : 'id_repetido';
    }
    if (codigo === CHECK_VIOLATION && texto.includes('operador_disjunto')) return 'es_funcionaria';
    throw new ErrorDatos('alta de operador', codigo);
  }

  async activarOperador(id: string) {
    const r = await this.#pedir(
      'PATCH',
      'operadores',
      { id: 'eq.' + id, estado: 'eq.invitado', select: 'id' },
      { estado: 'activo' },
      'return=representation',
    );
    if (!r.ok) throw new ErrorDatos('activar operador', codigoError(r.cuerpo));
    return filas<unknown>(r.cuerpo).length > 0;
  }

  async confirmarFactor(id: string, en: Date | null) {
    const r = await this.#pedir(
      'PATCH',
      'operadores',
      { id: 'eq.' + id, select: 'id' },
      { factor_confirmado_en: en === null ? null : en.toISOString() },
      'return=representation',
    );
    // `operadores_invitado_sin_factor`: un invitado no tiene el factor confirmado.
    if (!r.ok && codigoError(r.cuerpo) === CHECK_VIOLATION) return false;
    if (!r.ok) throw new ErrorDatos('confirmar factor', codigoError(r.cuerpo));
    return filas<unknown>(r.cuerpo).length > 0;
  }

  async darDeBajaOperador(id: string, ahora: Date): Promise<Puertos009.ResultadoBajaOperador> {
    const r = await this.#pedir(
      'PATCH',
      'operadores',
      { id: 'eq.' + id, estado: 'neq.de_baja', select: 'id' },
      { estado: 'de_baja', baja_en: ahora.toISOString() },
      'return=representation',
    );
    if (!r.ok) {
      if (
        codigoError(r.cuerpo) === CHECK_VIOLATION &&
        mensajeError(r.cuerpo).startsWith('ultimo_operador')
      ) {
        return 'ultimo_operador';
      }
      throw new ErrorDatos('baja de operador', codigoError(r.cuerpo));
    }
    if (filas<unknown>(r.cuerpo).length > 0) return 'ok';
    return (await this.operador(id)) ? 'ya_de_baja' : 'no_encontrado';
  }

  async avisarAltaOperador(operadorNuevoId: string, ahora: Date) {
    const r = await this.#pedir('GET', 'operadores', {
      select: 'id',
      estado: 'eq.activo',
      id: 'neq.' + operadorNuevoId,
    });
    if (!r.ok) throw new ErrorDatos('operadores activos', codigoError(r.cuerpo));
    const destinatarios = filas<{ id: string }>(r.cuerpo);
    if (destinatarios.length === 0) return 0;
    const w = await this.#pedir(
      'POST',
      'avisos_operador',
      {},
      destinatarios.map((d) => ({
        destinatario_id: d.id,
        operador_nuevo_id: operadorNuevoId,
        creado_en: ahora.toISOString(),
      })),
    );
    if (!w.ok) throw new ErrorDatos('avisos de alta', codigoError(w.cuerpo));
    return destinatarios.length;
  }

  async avisosPendientes(operadorId: string, actor?: Puertos009.ActorOperacion) {
    const r = await this.#pedir(
      'GET',
      'avisos_operador',
      {
        select: 'id,destinatario_id,operador_nuevo_id,creado_en,visto_en',
        destinatario_id: 'eq.' + operadorId,
        visto_en: 'is.null',
        order: 'creado_en.asc,id.asc',
      },
      undefined,
      undefined,
      actor,
    );
    if (!r.ok) throw new ErrorDatos('avisos', codigoError(r.cuerpo));
    const avisos = filas<{
      id: string;
      destinatario_id: string;
      operador_nuevo_id: string;
      creado_en: string;
      visto_en: string | null;
    }>(r.cuerpo);
    if (avisos.length === 0) return [];
    // El operador solo lee su propia fila de `operadores`: los nombres los lee el servicio.
    const ids = [...new Set(avisos.map((a) => a.operador_nuevo_id))];
    const n = await this.#pedir('GET', 'operadores', {
      select: 'id,nombre',
      id: `in.(${ids.join(',')})`,
    });
    if (!n.ok) throw new ErrorDatos('nombres de operadores', codigoError(n.cuerpo));
    const nombres = new Map(
      filas<{ id: string; nombre: string }>(n.cuerpo).map((o) => [o.id, o.nombre]),
    );
    return avisos.map((a) => ({
      id: a.id,
      destinatarioId: a.destinatario_id,
      operadorNuevoId: a.operador_nuevo_id,
      operadorNuevoNombre: nombres.get(a.operador_nuevo_id) ?? '',
      creadoEn: new Date(a.creado_en),
      vistoEn: aFecha(a.visto_en),
    }));
  }

  async marcarAvisoVisto(
    operadorId: string,
    avisoId: string,
    ahora: Date,
    actor?: Puertos009.ActorOperacion,
  ) {
    const r = await this.#pedir(
      'PATCH',
      'avisos_operador',
      {
        id: 'eq.' + avisoId,
        destinatario_id: 'eq.' + operadorId,
        visto_en: 'is.null',
        select: 'id',
      },
      { visto_en: ahora.toISOString() },
      'return=representation',
      actor,
    );
    if (!r.ok) throw new ErrorDatos('marcar aviso visto', codigoError(r.cuerpo));
    return filas<unknown>(r.cuerpo).length > 0;
  }

  async crearMunicipalidad(
    datos: Puertos009.NuevaMunicipalidad,
    operador: { readonly id: string; readonly nombre: string },
  ): Promise<Puertos009.ResultadoCrearMunicipalidad> {
    const r = await this.#cliente.pedir('POST', 'rpc/crear_municipalidad', consulta({}), {
      p_nombre: datos.nombre,
      p_pais: datos.pais,
      p_demostracion: datos.demostracion,
      p_operador: operador.id,
    });
    if (!r.ok) {
      const codigo = codigoError(r.cuerpo);
      if (codigo === UNICIDAD) return { tipo: 'demostracion_existente' };
      if (codigo === '23503') return { tipo: 'pais_desconocido' };
      throw new ErrorDatos('crear municipalidad', codigo);
    }
    const id = typeof r.cuerpo === 'string' ? r.cuerpo : '';
    const ficha = await this.#municipalidad(id);
    if (!ficha) throw new ErrorDatos('municipalidad creada', undefined);
    return { tipo: 'creada', municipalidad: ficha };
  }

  async #municipalidad(id: string): Promise<Puertos009.MunicipalidadOperacion | undefined> {
    if (!UUID.test(id)) return undefined;
    const r = await this.#pedir('GET', 'municipalidades', {
      select: 'id,nombre,pais,es_demostracion',
      id: 'eq.' + id,
      limit: '1',
    });
    if (!r.ok) throw new ErrorDatos('municipalidad', codigoError(r.cuerpo));
    const f = filas<{ id: string; nombre: string; pais: string; es_demostracion: boolean }>(
      r.cuerpo,
    )[0];
    return f && { id: f.id, nombre: f.nombre, pais: f.pais, esDemostracion: f.es_demostracion };
  }

  async areasDeObras(id: string) {
    if (!UUID.test(id)) return [];
    const areas: unknown[] = [];
    // Límite de filas por lectura de la API de datos.
    const limite = 1000;
    for (;;) {
      const r = await this.#pedir('GET', 'obras', {
        select: 'area',
        municipalidad_id: 'eq.' + id,
        estado: 'in.(activa,terminada)',
        area: 'not.is.null',
        order: 'id.asc',
        limit: String(limite),
        offset: String(areas.length),
      });
      if (!r.ok) throw new ErrorDatos('áreas de obras', codigoError(r.cuerpo));
      const pagina = filas<{ area: unknown }>(r.cuerpo);
      areas.push(...pagina.map((f) => f.area));
      if (pagina.length < limite) return areas;
    }
  }

  async mapaMunicipalidad(id: string) {
    if (!UUID.test(id)) return undefined;
    const r = await this.#pedir('GET', 'municipalidades', {
      select: 'pmtilesUrl:mapa_pmtiles_url,bbox:mapa_bbox,bytes:mapa_bytes,version:mapa_version',
      id: 'eq.' + id,
    });
    if (!r.ok) throw new ErrorDatos('mapa municipal', codigoError(r.cuerpo));
    const [fila] = filas<Puertos009.MapaVinculado | { pmtilesUrl: null; version: number }>(
      r.cuerpo,
    );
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
      const r = await this.#pedir(
        'PATCH',
        'municipalidades',
        { id: 'eq.' + id, mapa_version: 'eq.' + anterior.version, select: 'mapa_version' },
        cambios,
        'return=representation',
      );
      if (!r.ok) throw new ErrorDatos('cambio de mapa', codigoError(r.cuerpo));
      const [fila] = filas<{ mapa_version: number }>(r.cuerpo);
      if (fila) return fila.mapa_version;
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
    const r = await this.#pedir('GET', 'municipalidades', {
      select: 'id,nombre,pais,es_demostracion',
      order: 'nombre.asc,id.asc',
    });
    if (!r.ok) throw new ErrorDatos('municipalidades', codigoError(r.cuerpo));
    return filas<{ id: string; nombre: string; pais: string; es_demostracion: boolean }>(
      r.cuerpo,
    ).map((f) => ({ id: f.id, nombre: f.nombre, pais: f.pais, esDemostracion: f.es_demostracion }));
  }

  async fichaMunicipalidad(id: string, actor?: Puertos009.ActorOperacion) {
    const municipalidad = await this.#municipalidad(id);
    if (!municipalidad) return undefined;
    const r = await this.#pedir(
      'GET',
      'v_operacion_administradoras',
      {
        select: 'id,nombre,correo,estado,municipalidad_id',
        municipalidad_id: 'eq.' + id,
        order: 'nombre.asc,id.asc',
      },
      undefined,
      undefined,
      actor,
    );
    if (!r.ok) throw new ErrorDatos('administradoras', codigoError(r.cuerpo));
    return {
      ...municipalidad,
      administradoras: filas<{
        id: string;
        nombre: string;
        correo: string;
        estado: 'invitado' | 'activo' | 'de_baja';
        municipalidad_id: string;
      }>(r.cuerpo).map((f) => ({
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
    const r = await this.#pedir(
      'PATCH',
      'municipalidades',
      { id: 'eq.' + municipalidadId },
      { es_demostracion: esDemostracion },
    );
    // `municipalidades_demostracion_fija` lo rechaza siempre, también con `service_role` (US2-5).
    if (!r.ok && codigoError(r.cuerpo) === PERMISO_DENEGADO) return 'rechazada';
    if (!r.ok) throw new ErrorDatos('marca de demostración', codigoError(r.cuerpo));
    return 'rechazada';
  }

  async crearPrimeraAdministradora(
    municipalidadId: string,
    datos: Puertos009.NuevaAdministradora,
    asignadoPor: string,
    ahora: Date,
  ): Promise<Puertos009.ResultadoPrimeraAdministradora> {
    if (!(await this.#municipalidad(municipalidadId))) return 'municipalidad_no_encontrada';
    const o = await this.#pedir('GET', 'operadores', { select: 'id,correo' });
    if (!o.ok) throw new ErrorDatos('operadores', codigoError(o.cuerpo));
    const correo = datos.correo.toLowerCase();
    if (
      filas<{ id: string; correo: string }>(o.cuerpo).some(
        (x) => x.id === datos.id || x.correo.toLowerCase() === correo,
      )
    ) {
      return 'correo_de_operador';
    }
    if ((await this.contarAdministradorasActivas(municipalidadId)) > 0) {
      return 'ya_tiene_administradora';
    }
    const f = await this.#pedir(
      'POST',
      'funcionarios',
      {},
      {
        id: datos.id,
        municipalidad_id: municipalidadId,
        correo: datos.correo,
        nombre: datos.nombre,
        estado: 'invitado',
        creado_en: ahora.toISOString(),
      },
    );
    if (!f.ok) {
      if (
        codigoError(f.cuerpo) === CHECK_VIOLATION &&
        mensajeError(f.cuerpo).includes('operador_disjunto')
      ) {
        return 'correo_de_operador';
      }
      throw new ErrorDatos('alta de administradora', codigoError(f.cuerpo));
    }
    const rol = await this.#pedir(
      'POST',
      'roles_funcionario',
      {},
      {
        funcionario_id: datos.id,
        municipalidad_id: municipalidadId,
        rol: 'administracion',
        asignado_por: asignadoPor,
        asignado_en: ahora.toISOString(),
      },
    );
    if (!rol.ok) throw new ErrorDatos('rol de administradora', codigoError(rol.cuerpo));
    return 'ok';
  }

  async contarAdministradorasActivas(municipalidadId: string) {
    const r = await this.#cliente.pedir(
      'POST',
      'rpc/contar_administradoras_activas',
      consulta({}),
      { p_municipalidad: municipalidadId },
    );
    if (!r.ok) throw new ErrorDatos('contar administradoras', codigoError(r.cuerpo));
    return Number(r.cuerpo);
  }

  async agregarAuditoriaInstalacion(entrada: Puertos009.EntradaAuditoriaInstalacionNueva) {
    const r = await this.#pedir(
      'POST',
      'auditoria_instalacion',
      {},
      {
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
      },
    );
    if (!r.ok) throw new ErrorDatos('auditoría de la instalación', codigoError(r.cuerpo));
  }

  async paginaAuditoriaInstalacion(
    filtros: Puertos009.FiltrosAuditoriaInstalacion,
    cursor: string | null,
    limite: number,
    actor?: Puertos009.ActorOperacion,
  ) {
    const desde = cursor === null ? 0 : Number(cursor);
    const r = await this.#pedir(
      'GET',
      'auditoria_instalacion',
      {
        select:
          'id,operador_id,operador_nombre,accion,municipalidad_id,objetivo_tipo,objetivo_id,motivo,canal_verificacion,detalle,creada_en,anonimizar_en',
        ...(filtros.accion && { accion: 'eq.' + filtros.accion }),
        ...(filtros.municipalidadId && { municipalidad_id: 'eq.' + filtros.municipalidadId }),
        order: 'creada_en.desc,id.desc',
        limit: String(limite + 1),
        offset: String(desde),
      },
      undefined,
      undefined,
      actor,
    );
    if (!r.ok) throw new ErrorDatos('auditoría de la instalación', codigoError(r.cuerpo));
    const todas = filas<FilaAuditoriaInstalacion>(r.cuerpo);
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
    const r = await this.#pedir(
      'GET',
      'auditoria',
      {
        select:
          'id,persona_id,persona_nombre,accion,elemento_tipo,elemento_id,motivo,nota_interna,creada_en',
        persona_id: 'eq.' + operadorId,
        municipalidad_id: 'eq.' + municipalidadId,
        order: 'creada_en.desc,id.desc',
      },
      undefined,
      undefined,
      actor,
    );
    if (!r.ok) throw new ErrorDatos('auditoría municipal propia', codigoError(r.cuerpo));
    return filas<{
      id: string;
      persona_id: string | null;
      persona_nombre: string | null;
      accion: string;
      elemento_tipo: Puertos009.EntradaAuditoria['elementoTipo'];
      elemento_id: string | null;
      motivo: string | null;
      nota_interna: string | null;
      creada_en: string;
    }>(r.cuerpo).map((f): Puertos009.EntradaAuditoria => ({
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
    const r = await this.#pedir('POST', 'auditoria', {}, entrada);
    if (!r.ok) throw new ErrorDatos('auditoría municipal', codigoError(r.cuerpo));
  }
}

interface FilaValorParametro {
  cambiado_en: string;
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

/** Valores de configuración sobre PostgREST: `parametros_resueltos` y `valores_parametro`. */
export class RepositorioConfiguracionPostgrest implements Puertos009.RepositorioConfiguracion {
  readonly #cliente: ClientePostgrest;
  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
  }

  #pedir(
    metodo: string,
    tabla: string,
    filtros: Record<string, string>,
    cuerpo?: unknown,
    prefer?: string,
    actor?: Puertos009.ActorOperacion,
  ) {
    return this.#cliente.pedir(metodo, tabla, consulta(filtros), cuerpo, prefer, actor?.id);
  }

  /** Los ids que identifican al valor en su nivel (la forma por nivel de D-138). */
  #identidad(
    nivel: Puertos009.NivelConfiguracion,
    ambito: Puertos009.AmbitoConfiguracion,
  ): Record<string, string | null> {
    if (nivel === 'instalacion') {
      return { municipalidad_id: null, obra_id: null, punto_id: null };
    }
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

  #filtrosFila(
    nivel: Puertos009.NivelConfiguracion,
    ambito: Puertos009.AmbitoConfiguracion,
    clave: string,
  ): Record<string, string> {
    const filtros: Record<string, string> = { nivel: 'eq.' + nivel, clave: 'eq.' + clave };
    if (nivel === 'municipalidad')
      filtros['municipalidad_id'] = 'eq.' + (ambito.municipalidadId ?? '');
    if (nivel === 'obra') filtros['obra_id'] = 'eq.' + (ambito.obraId ?? '');
    if (nivel === 'punto') filtros['punto_id'] = 'eq.' + (ambito.puntoId ?? '');
    return filtros;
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
    const r = await this.#cliente.pedir(
      'POST',
      'rpc/parametros_resueltos',
      consulta({}),
      this.#argumentosRpc(nivel, ambito),
      undefined,
      actor.id,
    );
    if (!r.ok) throw new ErrorDatos('parámetros resueltos', codigoError(r.cuerpo));
    // La versión y el rango estrechado de cada valor propio salen de su fila.
    const propias = await this.#pedir(
      'GET',
      'valores_parametro',
      {
        select: 'clave,cambiado_en,rango_min,rango_max',
        nivel: 'eq.' + nivel,
        ...(nivel === 'municipalidad' && {
          municipalidad_id: 'eq.' + (ambito.municipalidadId ?? ''),
        }),
        ...(nivel === 'obra' && { obra_id: 'eq.' + (ambito.obraId ?? '') }),
        ...(nivel === 'punto' && { punto_id: 'eq.' + (ambito.puntoId ?? '') }),
      },
      undefined,
      undefined,
      actor,
    );
    if (!propias.ok) throw new ErrorDatos('valores propios', codigoError(propias.cuerpo));
    const porClave = new Map(
      filas<{
        clave: string;
        cambiado_en: string;
        rango_min: number | string | null;
        rango_max: number | string | null;
      }>(propias.cuerpo).map((f) => [f.clave, f]),
    );
    const resueltas = new Map(filas<FilaResuelta>(r.cuerpo).map((f) => [f.clave, f]));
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
    const r = await this.#cliente.pedir('POST', 'rpc/parametro_resuelto', consulta({}), {
      p_clave: clave,
      ...this.#argumentosRpc(nivel, ambito),
    });
    if (!r.ok) return undefined;
    const f = filas<{ rango_min: number | string | null; rango_max: number | string | null }>(
      r.cuerpo,
    )[0];
    if (!f || f.rango_min === null || f.rango_max === null) return undefined;
    return { min: Number(f.rango_min), max: Number(f.rango_max) };
  }

  async #versionActual(
    actor: Puertos009.ActorOperacion,
    nivel: Puertos009.NivelConfiguracion,
    ambito: Puertos009.AmbitoConfiguracion,
    clave: string,
  ): Promise<string | null> {
    const r = await this.#pedir(
      'GET',
      'valores_parametro',
      { ...this.#filtrosFila(nivel, ambito, clave), select: 'cambiado_en', limit: '1' },
      undefined,
      undefined,
      actor,
    );
    if (!r.ok) throw new ErrorDatos('valor propio', codigoError(r.cuerpo));
    return filas<FilaValorParametro>(r.cuerpo)[0]?.cambiado_en ?? null;
  }

  async #falla(
    cuerpo: unknown,
    nivel: Puertos009.NivelConfiguracion,
    ambito: Puertos009.AmbitoConfiguracion,
    clave: string,
  ): Promise<Puertos009.ResultadoFijar> {
    const codigo = codigoError(cuerpo);
    if (codigo === PERMISO_DENEGADO) return { ok: false, motivo: 'sin_permiso' };
    const motivo = motivoDeDisparador(cuerpo);
    if (motivo) {
      const rango =
        motivo === 'fuera_de_rango' ? await this.#rangoQueLlega(nivel, ambito, clave) : undefined;
      return { ok: false, motivo, ...(rango && { rango }) };
    }
    throw new ErrorDatos('fijar parámetro', codigo);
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
    const actual = await this.#versionActual(actor, nivel, ambito, clave);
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
      const r = await this.#pedir(
        'PATCH',
        'valores_parametro',
        {
          ...this.#filtrosFila(nivel, ambito, clave),
          cambiado_en: 'eq.' + actual,
          select: 'cambiado_en',
        },
        fila,
        'return=representation',
        actor,
      );
      if (!r.ok) return this.#falla(r.cuerpo, nivel, ambito, clave);
      const f = filas<FilaValorParametro>(r.cuerpo)[0];
      if (f) return { ok: true, version: f.cambiado_en };
      // Ninguna fila: otro cambio llegó antes, o el actor lee el valor pero no lo puede cambiar.
      const ahora = await this.#versionActual(actor, nivel, ambito, clave);
      return { ok: false, motivo: ahora === actual ? 'sin_permiso' : 'version_cambiada' };
    }

    const r = await this.#pedir(
      'POST',
      'valores_parametro',
      { select: 'cambiado_en' },
      { nivel, ...this.#identidad(nivel, ambito), clave, ...fila },
      'return=representation',
      actor,
    );
    if (!r.ok) {
      if (codigoError(r.cuerpo) === UNICIDAD) return { ok: false, motivo: 'version_cambiada' };
      return this.#falla(r.cuerpo, nivel, ambito, clave);
    }
    return { ok: true, version: filas<FilaValorParametro>(r.cuerpo)[0]?.cambiado_en ?? cambiadoEn };
  }

  async volverAlHeredado(
    actor: Puertos009.ActorOperacion,
    nivel: Puertos009.NivelConfiguracion,
    ambito: Puertos009.AmbitoConfiguracion,
    clave: string,
    version?: string | null,
  ): Promise<Puertos009.ResultadoFijar> {
    const actual = await this.#versionActual(actor, nivel, ambito, clave);
    if (version !== undefined && actual !== version)
      return { ok: false, motivo: 'version_cambiada' };
    if (actual === null) return { ok: true, version: null };
    const r = await this.#pedir(
      'DELETE',
      'valores_parametro',
      { ...this.#filtrosFila(nivel, ambito, clave), cambiado_en: 'eq.' + actual, select: 'clave' },
      undefined,
      'return=representation',
      actor,
    );
    if (!r.ok) return this.#falla(r.cuerpo, nivel, ambito, clave);
    if (filas<unknown>(r.cuerpo).length > 0) return { ok: true, version: null };
    const ahora = await this.#versionActual(actor, nivel, ambito, clave);
    if (ahora === null) return { ok: true, version: null };
    return { ok: false, motivo: ahora === actual ? 'sin_permiso' : 'version_cambiada' };
  }

  async afectadasPorEstrechamiento(clave: string, nivel: Puertos009.NivelConfiguracion) {
    const debajo = NIVELES_CONFIGURACION.slice(NIVELES_CONFIGURACION.indexOf(nivel) + 1);
    if (debajo.length === 0) return [];
    const r = await this.#pedir('GET', 'valores_parametro', {
      select: 'nivel,municipalidad_id,obra_id,punto_id,valor',
      clave: 'eq.' + clave,
      nivel: `in.(${debajo.join(',')})`,
    });
    if (!r.ok) throw new ErrorDatos('valores de abajo', codigoError(r.cuerpo));
    const afectadas: Puertos009.AfectadaPorEstrechamiento[] = [];
    for (const f of filas<{
      nivel: Puertos009.NivelConfiguracion;
      municipalidad_id: string | null;
      obra_id: string | null;
      punto_id: string | null;
      valor: number | string;
    }>(r.cuerpo)) {
      const res = await this.#cliente.pedir('POST', 'rpc/parametro_resuelto', consulta({}), {
        p_clave: clave,
        p_nivel: f.nivel,
        p_municipalidad: f.municipalidad_id,
        p_obra: f.obra_id,
        p_punto: f.punto_id,
      });
      if (!res.ok) throw new ErrorDatos('parámetro resuelto', codigoError(res.cuerpo));
      const x = filas<FilaResuelta>(res.cuerpo)[0];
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

export interface OpcionesConservacionPostgrest extends OpcionesPostgrest {
  readonly almacen: Puertos009.AlmacenFotos;
  readonly reducidas: Puertos009.RepositorioReducidas;
}

/** Conservación de fotos (D-143) sobre PostgREST. Siempre como servicio. */
export class RepositorioConservacionPostgrest implements Puertos009.RepositorioConservacion {
  readonly #cliente: ClientePostgrest;
  readonly #almacen: Puertos009.AlmacenFotos;
  readonly #reducidas: Puertos009.RepositorioReducidas;
  constructor(opciones: OpcionesConservacionPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
    this.#almacen = opciones.almacen;
    this.#reducidas = opciones.reducidas;
  }

  async vencidas(ahora: Date, limite: number) {
    const r = await this.#cliente.pedir('POST', 'rpc/capturas_vencidas_por_plazo', consulta({}), {
      p_ahora: ahora.toISOString(),
      p_limite: limite,
    });
    if (!r.ok) throw new ErrorDatos('capturas vencidas', codigoError(r.cuerpo));
    return filas<{
      captura_id: string;
      obra_id: string;
      municipalidad_id: string;
      plazo: Puertos009.PlazoConservacion;
      objeto: string;
    }>(r.cuerpo).map((f) => ({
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
      for (const ancho of version.anchos)
        await this.#almacen.borrar(objetoReducido(version.clave, ancho));
      await this.#reducidas.borrar(capturaId);
    }
    // 2. El objeto original (y el que pudo quedar en la etapa vecina), 3. la fila.
    const r = await this.#cliente.pedir(
      'GET',
      'capturas',
      consulta({ select: 'objeto', id: 'eq.' + capturaId, limit: '1' }),
    );
    if (!r.ok) throw new ErrorDatos('captura', codigoError(r.cuerpo));
    const f = filas<{ objeto: string }>(r.cuerpo)[0];
    if (!f) return false;
    for (const objeto of objetosDeCaptura(f.objeto)) await this.#almacen.borrar(objeto);
    const d = await this.#cliente.pedir(
      'DELETE',
      'capturas',
      consulta({ id: 'eq.' + capturaId, select: 'id' }),
      undefined,
      'return=representation',
    );
    if (!d.ok) throw new ErrorDatos('borrar captura', codigoError(d.cuerpo));
    return filas<unknown>(d.cuerpo).length > 0;
  }

  async registrarBorrado(
    obraId: string,
    plazo: Puertos009.PlazoConservacion,
    cantidad: number,
    ahora: Date,
  ) {
    const r = await this.#cliente.pedir('POST', 'rpc/registrar_borrado_por_plazo', consulta({}), {
      p_obra: obraId,
      p_plazo: plazo,
      p_cantidad: cantidad,
      p_ahora: ahora.toISOString(),
    });
    if (!r.ok) throw new ErrorDatos('registrar borrado', codigoError(r.cuerpo));
  }
}

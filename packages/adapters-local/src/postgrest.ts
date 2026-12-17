import { createHmac } from 'node:crypto';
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
  RepositorioOpiniones,
  RepositorioPuntos,
  RepositorioResultados,
  RepositorioTemas,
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
  ): Promise<RespuestaPostgrest> {
    const url = new URL(`${this.#url}/${tabla}`);
    url.search = consulta.toString();
    const cabeceras: Record<string, string> = {
      Accept: 'application/json',
      Authorization: this.#autorizacion(),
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
  'codigo,nombre_publico,lat,lng,radio_m,rumbo_ref,inclinacion_ref,estado,obra_nombre,obra_estado,silueta_objeto,municipalidad_id';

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
  };
}

export class RepositorioPuntosPostgrest implements RepositorioPuntos {
  readonly #cliente: ClientePostgrest;

  constructor(opciones: OpcionesPostgrest) {
    this.#cliente = new ClientePostgrest(opciones);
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
    if (!/^\d{7}$/.test(cui)) return undefined;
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

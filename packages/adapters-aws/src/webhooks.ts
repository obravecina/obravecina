import { createClient } from '@aws-amplifygen3/backend-client-js';
import type {
  ActorPanel,
  AlcanceClaveApi,
  AvanceCargaCsv,
  CargaCsvDatos,
  ClaveApiDatos,
  ContadorLimites,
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
  RepositorioWebhooks,
  ResultadoFilaLote,
  ResultadoIntento,
  SuscripcionWebhookDatos,
  TipoEventoSalida,
} from '@obravecina/ports';
import { ErrorDatos, crearClienteServicio, type OpcionesBackendAmplify } from './backend.js';

/**
 * Claves de API, suscripciones, envíos, cargas CSV, contadores y hechos con evento sobre la Data
 * API (008, T049). Como `service_role` (las tablas son de la API y del servidor) o con el cliente
 * de la funcionaria cuando la RLS debe decidir por ella, igual que `RepositorioPanelAmplify`.
 * Son los mismos nombres de columna y de función que los de PostgREST.
 */

type Cliente = ReturnType<typeof crearClienteServicio>;

const aBytea = (texto: string): string => `\\x${Buffer.from(texto, 'utf8').toString('hex')}`;
const deBytea = (valor: string | null): string | null =>
  valor === null
    ? null
    : Buffer.from(valor.startsWith('\\x') ? valor.slice(2) : valor, 'hex').toString('utf8');
const hexABytea = (hex: string): string => `\\x${hex}`;
const deHexAHex = (valor: string): string => (valor.startsWith('\\x') ? valor.slice(2) : valor);
const aFecha = (valor: string | null): Date | null => (valor === null ? null : new Date(valor));

function clienteActor(opciones: OpcionesBackendAmplify, actor: ActorPanel): Cliente {
  const clave = opciones.clavePublicable;
  if (!clave || !actor.credencial) throw new ErrorDatos('credencial del funcionario', '401');
  const token = actor.credencial;
  return createClient(opciones.urlBackend, clave, {
    webTokenProvider: () => token,
    ...(opciones.fetch && { global: { fetch: opciones.fetch } }),
  }) as unknown as Cliente;
}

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
  'id, municipalidad_id, nombre, prefijo, hash, alcances, estado, creada_por, creada_en, revocada_en, reemplazada_por, ultimo_uso_en';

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

export class RepositorioClavesApiAmplify implements RepositorioClavesApi {
  readonly #cliente: Cliente;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async #insertar(n: NuevaClaveApi): Promise<ClaveApiDatos> {
    const { data, error } = await this.#cliente
      .from('claves_api')
      .insert({
        ...(n.id && { id: n.id }),
        municipalidad_id: n.municipalidadId,
        nombre: n.nombre,
        prefijo: n.prefijo,
        hash: hexABytea(n.hashHex),
        alcances: n.alcances,
        creada_por: n.creadaPor,
        creada_en: n.creadaEn.toISOString(),
      })
      .select(COLUMNAS_CLAVE)
      .single<FilaClaveApi>();
    if (error || !data) throw new ErrorDatos('el alta de la clave de API', error?.code);
    return aClave(data);
  }

  crear(nueva: NuevaClaveApi): Promise<ClaveApiDatos> {
    return this.#insertar(nueva);
  }

  async buscarPorHash(hashHex: string): Promise<ClaveApiDatos | null> {
    const { data, error } = await this.#cliente
      .from('claves_api')
      .select(COLUMNAS_CLAVE)
      .eq('hash', hexABytea(hashHex))
      .maybeSingle<FilaClaveApi>();
    if (error) throw new ErrorDatos('la lectura de la clave de API', error.code);
    return data ? aClave(data) : null;
  }

  async #revocar(
    municipalidadId: string,
    id: string,
    en: Date,
    reemplazadaPor: string | null,
  ): Promise<boolean> {
    const { data, error } = await this.#cliente
      .from('claves_api')
      .update({
        estado: 'revocada',
        revocada_en: en.toISOString(),
        ...(reemplazadaPor && { reemplazada_por: reemplazadaPor }),
      })
      .eq('id', id)
      .eq('municipalidad_id', municipalidadId)
      .eq('estado', 'activa')
      .select('id');
    if (error) throw new ErrorDatos('la revocación de la clave de API', error.code);
    return Array.isArray(data) && data.length === 1;
  }

  revocar(municipalidadId: string, id: string, en: Date): Promise<boolean> {
    return this.#revocar(municipalidadId, id, en, null);
  }

  /** Igual que en PostgREST: inserta la nueva, revoca la anterior con su condición; si pierde la carrera, revoca la nueva. */
  async rotar(
    municipalidadId: string,
    id: string,
    nueva: Omit<NuevaClaveApi, 'municipalidadId' | 'alcances'>,
  ): Promise<ClaveApiDatos | null> {
    const { data: vieja, error } = await this.#cliente
      .from('claves_api')
      .select(COLUMNAS_CLAVE)
      .eq('id', id)
      .eq('municipalidad_id', municipalidadId)
      .eq('estado', 'activa')
      .maybeSingle<FilaClaveApi>();
    if (error) throw new ErrorDatos('la lectura de la clave de API', error.code);
    if (!vieja) return null;
    const creada = await this.#insertar({ ...nueva, municipalidadId, alcances: vieja.alcances });
    if (await this.#revocar(municipalidadId, id, nueva.creadaEn, creada.id)) return creada;
    await this.#revocar(municipalidadId, creada.id, nueva.creadaEn, null);
    return null;
  }

  async listar(municipalidadId: string): Promise<readonly ClaveApiDatos[]> {
    const { data, error } = await this.#cliente
      .from('claves_api')
      .select(COLUMNAS_CLAVE)
      .eq('municipalidad_id', municipalidadId)
      .order('creada_en', { ascending: true });
    if (error) throw new ErrorDatos('el listado de claves de API', error.code);
    return ((data ?? []) as FilaClaveApi[]).map(aClave);
  }

  async marcarUso(id: string, ahora: Date): Promise<void> {
    const haceUnaHora = new Date(ahora.getTime() - 3_600_000).toISOString();
    const { error } = await this.#cliente
      .from('claves_api')
      .update({ ultimo_uso_en: ahora.toISOString() })
      .eq('id', id)
      .or(`ultimo_uso_en.is.null,ultimo_uso_en.lte.${haceUnaHora}`);
    if (error) throw new ErrorDatos('el uso de la clave de API', error.code);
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
  'id, municipalidad_id, clave_id, url, tipos, estado, creada_en, actualizada_en, secreto_anterior_hasta';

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

/** Suscripciones, expansión y envíos como `service_role` (D-111, D-112). */
export class RepositorioWebhooksAmplify implements RepositorioWebhooks {
  readonly #cliente: Cliente;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async crearSuscripcion(nueva: NuevaSuscripcionWebhook): Promise<SuscripcionWebhookDatos> {
    const { data, error } = await this.#cliente
      .from('suscripciones_webhook')
      .insert({
        id: nueva.id,
        municipalidad_id: nueva.municipalidadId,
        clave_id: nueva.claveId,
        url: nueva.url,
        tipos: nueva.tipos,
        secreto_cifrado: aBytea(nueva.secretoCifrado),
        creada_en: nueva.creadaEn.toISOString(),
        actualizada_en: nueva.creadaEn.toISOString(),
      })
      .select(COLUMNAS_SUSCRIPCION)
      .single<FilaSuscripcion>();
    if (error || !data) throw new ErrorDatos('el alta de la suscripción', error?.code);
    return aSuscripcion(data);
  }

  async listarSuscripciones(
    municipalidadId: string,
    claveId?: string,
  ): Promise<readonly SuscripcionWebhookDatos[]> {
    let q = this.#cliente
      .from('suscripciones_webhook')
      .select(COLUMNAS_SUSCRIPCION)
      .eq('municipalidad_id', municipalidadId);
    if (claveId) q = q.eq('clave_id', claveId);
    const { data, error } = await q.order('creada_en', { ascending: true });
    if (error) throw new ErrorDatos('el listado de suscripciones', error.code);
    return ((data ?? []) as FilaSuscripcion[]).map(aSuscripcion);
  }

  async obtenerSuscripcion(
    municipalidadId: string,
    id: string,
  ): Promise<SuscripcionWebhookDatos | null> {
    const { data, error } = await this.#cliente
      .from('suscripciones_webhook')
      .select(COLUMNAS_SUSCRIPCION)
      .eq('id', id)
      .eq('municipalidad_id', municipalidadId)
      .maybeSingle<FilaSuscripcion>();
    if (error) throw new ErrorDatos('la lectura de la suscripción', error.code);
    return data ? aSuscripcion(data) : null;
  }

  /** El disparador `suscripcion_desactivada` pasa sus envíos pendientes a `fallido` en la base. */
  async desactivarSuscripcion(municipalidadId: string, id: string): Promise<boolean> {
    const { data, error } = await this.#cliente
      .from('suscripciones_webhook')
      .update({ estado: 'desactivada' })
      .eq('id', id)
      .eq('municipalidad_id', municipalidadId)
      .eq('estado', 'activa')
      .select('id');
    if (error) throw new ErrorDatos('la desactivación de la suscripción', error.code);
    return Array.isArray(data) && data.length === 1;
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
    const { data, error } = await this.#cliente
      .from('suscripciones_webhook')
      .update({
        ...(cambios.url !== undefined && { url: cambios.url }),
        ...(cambios.tipos !== undefined && { tipos: [...cambios.tipos] }),
        ...(cambios.estado !== undefined && { estado: cambios.estado }),
      })
      .eq('id', id)
      .eq('municipalidad_id', municipalidadId)
      .select(COLUMNAS_SUSCRIPCION)
      .maybeSingle<FilaSuscripcion>();
    if (error) throw new ErrorDatos('el cambio de la suscripción', error.code);
    return data ? aSuscripcion(data) : null;
  }

  async desactivarDeClave(claveId: string): Promise<number> {
    const { data, error } = await this.#cliente
      .from('suscripciones_webhook')
      .update({ estado: 'desactivada' })
      .eq('clave_id', claveId)
      .eq('estado', 'activa')
      .select('id');
    if (error) throw new ErrorDatos('la desactivación de suscripciones', error.code);
    return Array.isArray(data) ? data.length : 0;
  }

  async rotarSecreto(
    municipalidadId: string,
    id: string,
    nuevoCifrado: string,
    anteriorHasta: Date,
  ): Promise<boolean> {
    const { data: vigente, error: errLectura } = await this.#cliente
      .from('suscripciones_webhook')
      .select('secreto_cifrado')
      .eq('id', id)
      .eq('municipalidad_id', municipalidadId)
      .eq('estado', 'activa')
      .maybeSingle<{ secreto_cifrado: string }>();
    if (errLectura) throw new ErrorDatos('la lectura del secreto', errLectura.code);
    if (!vigente) return false;
    // Compara y cambia: si otra rotación llegó antes, el secreto vigente ya no coincide.
    const { data, error } = await this.#cliente
      .from('suscripciones_webhook')
      .update({
        secreto_cifrado: aBytea(nuevoCifrado),
        secreto_anterior_cifrado: vigente.secreto_cifrado,
        secreto_anterior_hasta: anteriorHasta.toISOString(),
      })
      .eq('id', id)
      .eq('municipalidad_id', municipalidadId)
      .eq('secreto_cifrado', vigente.secreto_cifrado)
      .select('id');
    if (error) throw new ErrorDatos('la rotación del secreto', error.code);
    return Array.isArray(data) && data.length === 1;
  }

  async expandir(limite: number): Promise<number> {
    const { data, error } = await this.#cliente.rpc('expandir_eventos', { p_limite: limite });
    if (error) throw new ErrorDatos('expandir_eventos', error.code);
    return Number(data);
  }

  async tomar(
    limite: number,
    hasta: Date,
    eventoIds?: readonly string[],
  ): Promise<readonly EnvioParaEnviar[]> {
    const { data, error } = await this.#cliente.rpc('tomar_envios', {
      p_limite: limite,
      p_hasta: hasta.toISOString(),
    });
    if (error) throw new ErrorDatos('tomar_envios', error.code);
    const tomados = (data ?? []) as { id: string; evento_id: string }[];
    const propios = eventoIds ? tomados.filter((t) => eventoIds.includes(t.evento_id)) : tomados;
    const ajenos = tomados.filter((t) => !propios.includes(t));
    if (ajenos.length > 0) {
      await this.#cliente
        .from('envios_webhook')
        .update({ bloqueado_hasta: null })
        .in(
          'id',
          ajenos.map((a) => a.id),
        );
    }
    if (propios.length === 0) return [];
    const { data: filasEnvio, error: errLectura } = await this.#cliente
      .from('envios_webhook')
      .select(
        'id, evento_id, suscripcion_id, municipalidad_id, intentos, creado_en, eventos_salida(tipo, clave_idempotencia, cuerpo), suscripciones_webhook(url, secreto_cifrado, secreto_anterior_cifrado, secreto_anterior_hasta)',
      )
      .in(
        'id',
        propios.map((p) => p.id),
      );
    if (errLectura) throw new ErrorDatos('la lectura de los envíos tomados', errLectura.code);
    const salida: EnvioParaEnviar[] = [];
    for (const f of (filasEnvio ?? []) as unknown as FilaEnvioCompleto[]) {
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
    const { data, error } = await this.#cliente.rpc('cerrar_envio', {
      p_id: envioId,
      p_entregado: intento.entregado,
      p_codigo: intento.codigo,
      p_motivo: intento.motivo,
      p_proximo: intento.proximo.toISOString(),
    });
    if (error) throw new ErrorDatos('cerrar_envio', error.code);
    return typeof data === 'string' ? (data as EstadoEnvio) : null;
  }

  async fallidos(municipalidadId: string, limite: number): Promise<readonly EnvioFallidoDatos[]> {
    const { data, error } = await this.#cliente
      .from('envios_webhook')
      .select(
        'id, evento_id, suscripcion_id, intentos, ultimo_codigo, ultimo_motivo, creado_en, eventos_salida(tipo)',
      )
      .eq('municipalidad_id', municipalidadId)
      .eq('estado', 'fallido')
      .order('creado_en', { ascending: false })
      .limit(limite);
    if (error) throw new ErrorDatos('el listado de envíos fallidos', error.code);
    return (
      (data ?? []) as unknown as {
        id: string;
        evento_id: string;
        suscripcion_id: string;
        intentos: number;
        ultimo_codigo: number | null;
        ultimo_motivo: string | null;
        creado_en: string;
        eventos_salida: { tipo: TipoEventoSalida } | null;
      }[]
    ).map((f) => ({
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
    const { data, error } = await this.#cliente
      .from('envios_webhook')
      .update({
        estado: 'pendiente',
        proximo_intento_en: ahora.toISOString(),
        bloqueado_hasta: null,
      })
      .eq('id', envioId)
      .eq('municipalidad_id', municipalidadId)
      .eq('estado', 'fallido')
      .select('id');
    if (error) throw new ErrorDatos('el reintento del envío', error.code);
    return Array.isArray(data) && data.length === 1;
  }

  async proximoIntentoEn(): Promise<Date | null> {
    const { data, error } = await this.#cliente
      .from('envios_webhook')
      .select('proximo_intento_en')
      .eq('estado', 'pendiente')
      .order('proximo_intento_en', { ascending: true })
      .limit(1)
      .maybeSingle<{ proximo_intento_en: string }>();
    if (error) throw new ErrorDatos('el próximo intento', error.code);
    return data ? new Date(data.proximo_intento_en) : null;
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
  'id, municipalidad_id, creada_por, nombre_archivo, filas_total, filas_procesadas, aceptadas, sin_cambios, rechazos, estado, creada_en, terminada_en';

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

const aResultado = (x: Record<string, unknown>): ResultadoFilaLote => {
  switch (x['resultado']) {
    case 'creada':
    case 'actualizada':
    case 'sin_cambios':
    case 'version_distinta':
      return { resultado: x['resultado'], version: Number(x['version']) };
    case 'ajena':
    case 'sin_permiso':
      return { resultado: x['resultado'] };
    default:
      return { resultado: 'error', codigo: String(x['codigo'] ?? 'desconocido') };
  }
};

export class RepositorioCargasCsvAmplify implements RepositorioCargasCsv {
  readonly #cliente: Cliente;
  readonly #opciones: OpcionesBackendAmplify;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#opciones = opciones;
    this.#cliente = crearClienteServicio(opciones);
  }

  async crear(nueva: NuevaCargaCsv): Promise<CargaCsvDatos> {
    const { data, error } = await this.#cliente
      .from('cargas_csv')
      .insert({
        id: nueva.id,
        municipalidad_id: nueva.municipalidadId,
        creada_por: nueva.creadaPor,
        nombre_archivo: nueva.nombreArchivo,
        contenido: nueva.contenido,
        filas_total: nueva.filasTotal,
        creada_en: nueva.creadaEn.toISOString(),
      })
      .select(COLUMNAS_CARGA)
      .single<FilaCargaCsv>();
    if (error || !data) throw new ErrorDatos('el alta de la carga CSV', error?.code);
    return aCarga(data);
  }

  async obtener(municipalidadId: string, id: string): Promise<CargaCsvDatos | null> {
    const { data, error } = await this.#cliente
      .from('cargas_csv')
      .select(COLUMNAS_CARGA)
      .eq('id', id)
      .eq('municipalidad_id', municipalidadId)
      .maybeSingle<FilaCargaCsv>();
    if (error) throw new ErrorDatos('la lectura de la carga CSV', error.code);
    return data ? aCarga(data) : null;
  }

  async listar(municipalidadId: string, limite: number): Promise<readonly CargaCsvDatos[]> {
    const { data, error } = await this.#cliente
      .from('cargas_csv')
      .select(COLUMNAS_CARGA)
      .eq('municipalidad_id', municipalidadId)
      .order('creada_en', { ascending: false })
      .limit(limite);
    if (error) throw new ErrorDatos('el listado de cargas CSV', error.code);
    return ((data ?? []) as FilaCargaCsv[]).map(aCarga);
  }

  async contenido(municipalidadId: string, id: string): Promise<string | null> {
    const { data, error } = await this.#cliente
      .from('cargas_csv')
      .select('contenido')
      .eq('id', id)
      .eq('municipalidad_id', municipalidadId)
      .maybeSingle<{ contenido: string | null }>();
    if (error) throw new ErrorDatos('la lectura del contenido CSV', error.code);
    return data?.contenido ?? null;
  }

  async avanzar(municipalidadId: string, id: string, avance: AvanceCargaCsv): Promise<boolean> {
    const { data: f, error: errLectura } = await this.#cliente
      .from('cargas_csv')
      .select('filas_procesadas, aceptadas, sin_cambios, rechazos')
      .eq('id', id)
      .eq('municipalidad_id', municipalidadId)
      .eq('estado', 'procesando')
      .maybeSingle<
        Pick<FilaCargaCsv, 'filas_procesadas' | 'aceptadas' | 'sin_cambios' | 'rechazos'>
      >();
    if (errLectura) throw new ErrorDatos('la lectura de la carga CSV', errLectura.code);
    if (!f) return false;
    // Compara y cambia: si otro tramo avanzó entre la lectura y la escritura, no se pisa.
    const { data, error } = await this.#cliente
      .from('cargas_csv')
      .update({
        filas_procesadas: f.filas_procesadas + avance.filasProcesadas,
        aceptadas: f.aceptadas + avance.aceptadas,
        sin_cambios: f.sin_cambios + avance.sinCambios,
        rechazos: [...f.rechazos, ...avance.rechazos],
      })
      .eq('id', id)
      .eq('municipalidad_id', municipalidadId)
      .eq('estado', 'procesando')
      .eq('filas_procesadas', f.filas_procesadas)
      .select('id');
    if (error) throw new ErrorDatos('el avance de la carga CSV', error.code);
    return Array.isArray(data) && data.length === 1;
  }

  async terminar(
    municipalidadId: string,
    id: string,
    estado: 'terminada' | 'fallida',
    en: Date,
  ): Promise<boolean> {
    const { data, error } = await this.#cliente
      .from('cargas_csv')
      .update({ estado, terminada_en: en.toISOString(), contenido: null })
      .eq('id', id)
      .eq('municipalidad_id', municipalidadId)
      .eq('estado', 'procesando')
      .select('id');
    if (error) throw new ErrorDatos('el cierre de la carga CSV', error.code);
    return Array.isArray(data) && data.length === 1;
  }

  async guardarLote(
    actor: ActorPanel,
    municipalidadId: string,
    filasLote: readonly FilaLoteObras[],
  ): Promise<readonly ResultadoFilaLote[]> {
    const { data, error } = await clienteActor(this.#opciones, actor).rpc('guardar_obras_lote', {
      p_filas: filasLote.map((f) => ({
        cui: f.cui,
        datos: { ...f.datos, municipalidad_id: municipalidadId },
        version_esperada: f.versionEsperada ?? null,
      })),
    });
    if (error) throw new ErrorDatos('guardar_obras_lote', error.code);
    return ((data ?? []) as Record<string, unknown>[]).map(aResultado);
  }
}

export class ContadorLimitesAmplify implements ContadorLimites {
  readonly #cliente: Cliente;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async contar(sujeto: string, ventana: Date): Promise<number> {
    const { data, error } = await this.#cliente.rpc('contar_pedido_api', {
      p_sujeto: hexABytea(sujeto),
      p_ventana: ventana.toISOString(),
    });
    if (error) throw new ErrorDatos('contar_pedido_api', error.code);
    return Number(data);
  }
}

export class RepositorioEventosHechosAmplify implements RepositorioEventosHechos {
  readonly #opciones: OpcionesBackendAmplify;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#opciones = opciones;
  }

  async aprobarCapturaConEvento(
    actor: ActorPanel,
    captura: { readonly id: string; readonly objeto: string; readonly moderadaEn: Date },
    evento: EventoHecho,
  ): Promise<boolean> {
    const { data, error } = await clienteActor(this.#opciones, actor).rpc(
      'aprobar_captura_con_evento',
      {
        p_id: captura.id,
        p_objeto: captura.objeto,
        p_moderada_en: captura.moderadaEn.toISOString(),
        p_municipalidad_id: evento.municipalidadId,
        p_clave: evento.clave,
        p_cuerpo: evento.cuerpo,
      },
    );
    if (error) throw new ErrorDatos('aprobar_captura_con_evento', error.code);
    return data === true;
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
    const { data, error } = await clienteActor(this.#opciones, actor).rpc(
      'guardar_punto_con_evento',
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
    );
    if (error) throw new ErrorDatos('guardar_punto_con_evento', error.code);
    return data === true;
  }

  async idsDeEventos(claves: readonly string[]): Promise<readonly string[]> {
    if (claves.length === 0) return [];
    const { data, error } = await crearClienteServicio(this.#opciones)
      .from('eventos_salida')
      .select('id')
      .in('clave_idempotencia', [...claves]);
    if (error) throw new ErrorDatos('los eventos por clave', error.code);
    return ((data ?? []) as { id: string }[]).map((f) => f.id);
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
export class RepositorioEventosProgramadosAmplify implements RepositorioEventosProgramados {
  readonly #cliente: Cliente;

  constructor(opciones: OpcionesBackendAmplify) {
    this.#cliente = crearClienteServicio(opciones);
  }

  async puntosActivos(): Promise<readonly PuntoActivoParaAviso[]> {
    const { data, error } = await this.#cliente.rpc('puntos_activos_para_aviso', {});
    if (error) throw new ErrorDatos('puntos_activos_para_aviso', error.code);
    return ((data ?? []) as FilaPuntoParaAviso[]).map((f) => ({
      puntoId: f.punto_id,
      obraId: f.obra_id,
      municipalidadId: f.municipalidad_id,
      cui: f.cui,
      codigo: f.codigo,
      nombrePublico: f.nombre_publico,
      creadoEn: new Date(f.creado_en),
      ultimaFotoEn: aFecha(f.ultima_foto_en),
      avisado: f.avisado,
      avisosEmitidos: Number(f.avisos_emitidos),
    }));
  }

  async obrasVisibles(): Promise<readonly ObraVisibleParaEvento[]> {
    const { data, error } = await this.#cliente
      .from('obras')
      .select('id,cui,municipalidad_id')
      .in('estado', ['activa', 'terminada']);
    if (error) throw new ErrorDatos('las obras visibles', error.code);
    return ((data ?? []) as { id: string; cui: string; municipalidad_id: string }[]).map((f) => ({
      obraId: f.id,
      municipalidadId: f.municipalidad_id,
      cui: f.cui,
    }));
  }

  async emitir(evento: EventoProgramado): Promise<string | null> {
    const { data, error } = await this.#cliente.rpc('emitir_evento_programado', {
      p_municipalidad_id: evento.municipalidadId,
      p_tipo: evento.tipo,
      p_clave: evento.clave,
      p_cuerpo: evento.cuerpo,
      p_obra_id: evento.obraId,
      p_punto_id: evento.puntoId,
      p_n_aviso: evento.nAviso ?? null,
    });
    if (error) throw new ErrorDatos('emitir_evento_programado', error.code);
    return typeof data === 'string' ? data : null;
  }

  async limpiarContadores(antes: Date): Promise<number> {
    const { data, error } = await this.#cliente.rpc('limpiar_contadores_api', {
      p_antes: antes.toISOString(),
    });
    if (error) throw new ErrorDatos('limpiar_contadores_api', error.code);
    return Number(data);
  }
}

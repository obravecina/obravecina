import { createHash, randomUUID } from 'node:crypto';
import { numeroVigente } from '@obravecina/domain';
import type {
  ActorPanel,
  AvanceCargaCsv,
  CargaCsvDatos,
  ClaveApiDatos,
  ColaDeEnvios,
  ContadorLimites,
  ContextoClaveApi,
  DatosObraApi,
  Drenador,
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
  Reloj,
  ResultadoFilaLote,
  ResultadoGuardarObra,
  ResultadoIntento,
  SuscripcionWebhookDatos,
  TipoEventoSalida,
} from '@obravecina/ports';

/**
 * Los puertos de la 008 en memoria (T046; research.md D-111). Misma semántica que la RLS y las
 * funciones SQL: la municipalidad la fija la clave, un CUI de otra municipalidad es `ajena`, el
 * arriendo de `tomar` simula `for update skip locked`, y un evento solo se escribe junto con su
 * hecho. Todo vive en un `AlmacenWebhooksMemoria`; los repositorios son vistas sobre él.
 */

const UNA_HORA_MS = 3_600_000;

export interface EventoSalidaMemoria {
  readonly id: string;
  readonly municipalidadId: string;
  readonly tipo: TipoEventoSalida;
  readonly clave: string;
  readonly cuerpo: Readonly<Record<string, unknown>>;
  readonly creadoEn: Date;
  expandido: boolean;
}

type FilaClave = { -readonly [K in keyof ClaveApiDatos]: ClaveApiDatos[K] };

interface FilaSuscripcion {
  datos: { -readonly [K in keyof SuscripcionWebhookDatos]: SuscripcionWebhookDatos[K] };
  secretoCifrado: string;
  secretoAnteriorCifrado: string | null;
}

interface FilaEnvio {
  id: string;
  eventoId: string;
  suscripcionId: string;
  municipalidadId: string;
  estado: EstadoEnvio;
  intentos: number;
  proximoIntentoEn: Date;
  bloqueadoHasta: Date | null;
  ultimoCodigo: number | null;
  ultimoMotivo: string | null;
  creadoEn: Date;
}

interface FilaObra {
  municipalidadId: string;
  version: number;
  hash: string;
  datos: DatosObraApi;
}

interface FilaCarga {
  datos: { -readonly [K in keyof CargaCsvDatos]: CargaCsvDatos[K] };
  contenido: string | null;
}

export interface OpcionesAlmacenWebhooks {
  readonly reloj?: Reloj;
  /** `webhook.reintentos_max_horas`; por defecto, el del catálogo. */
  readonly reintentosMaxHoras?: number;
}

function canonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(canonico).join(',')}]`;
  if (valor && typeof valor === 'object') {
    const o = valor as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonico(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(valor) ?? 'null';
}

export class AlmacenWebhooksMemoria {
  readonly reloj: Reloj;
  readonly reintentosMaxHoras: number;
  readonly claves = new Map<string, FilaClave>();
  readonly obras = new Map<string, FilaObra>();
  readonly suscripciones = new Map<string, FilaSuscripcion>();
  readonly eventos = new Map<string, EventoSalidaMemoria>();
  readonly envios = new Map<string, FilaEnvio>();
  readonly cargas = new Map<string, FilaCarga>();
  readonly contadores = new Map<string, number>();
  readonly capturasRevisadas = new Map<string, string>();
  readonly puntoDeCaptura = new Map<string, string>();
  readonly puntos = new Map<string, string>();
  /** Para las pruebas del cron: puntos activos y obras visibles sembrados a mano. */
  readonly puntosActivos = new Map<string, PuntoActivoParaAviso>();
  readonly obrasVisibles: ObraVisibleParaEvento[] = [];

  constructor(opciones: OpcionesAlmacenWebhooks = {}) {
    this.reloj = opciones.reloj ?? { ahora: () => new Date() };
    this.reintentosMaxHoras =
      opciones.reintentosMaxHoras ?? numeroVigente('webhook.reintentos_max_horas');
  }

  /** Para las pruebas: una captura en `revisada` que `aprobarCapturaConEvento` puede aprobar. */
  sembrarCapturaRevisada(id: string, municipalidadId: string, puntoId?: string): void {
    this.capturasRevisadas.set(id, municipalidadId);
    if (puntoId !== undefined) this.puntoDeCaptura.set(id, puntoId);
  }

  /** Escribe un evento. Falla con la misma restricción que la base si la clave ya existe. */
  agregarEvento(
    municipalidadId: string,
    tipo: TipoEventoSalida,
    clave: string,
    cuerpo: Readonly<Record<string, unknown>>,
  ): EventoSalidaMemoria {
    for (const e of this.eventos.values()) {
      if (e.clave === clave) throw new Error('clave_idempotencia duplicada');
    }
    const evento: EventoSalidaMemoria = {
      id: randomUUID(),
      municipalidadId,
      tipo,
      clave,
      cuerpo,
      creadoEn: this.reloj.ahora(),
      expandido: false,
    };
    this.eventos.set(evento.id, evento);
    return evento;
  }
}

const copiaClave = (f: FilaClave): ClaveApiDatos => ({ ...f, alcances: [...f.alcances] });
const copiaSuscripcion = (f: FilaSuscripcion): SuscripcionWebhookDatos => ({
  ...f.datos,
  tipos: [...f.datos.tipos],
});

export class RepositorioClavesApiMemoria implements RepositorioClavesApi {
  readonly #a: AlmacenWebhooksMemoria;
  constructor(almacen: AlmacenWebhooksMemoria) {
    this.#a = almacen;
  }

  #nueva(n: NuevaClaveApi): FilaClave {
    for (const c of this.#a.claves.values()) {
      if (c.hashHex === n.hashHex || c.prefijo === n.prefijo)
        throw new Error('La clave ya existe (hash o prefijo repetido)');
    }
    const fila: FilaClave = {
      id: n.id ?? randomUUID(),
      municipalidadId: n.municipalidadId,
      nombre: n.nombre,
      prefijo: n.prefijo,
      hashHex: n.hashHex,
      alcances: [...n.alcances],
      estado: 'activa',
      creadaPor: n.creadaPor,
      creadaEn: n.creadaEn,
      revocadaEn: null,
      reemplazadaPor: null,
      ultimoUsoEn: null,
    };
    this.#a.claves.set(fila.id, fila);
    return fila;
  }

  async crear(nueva: NuevaClaveApi): Promise<ClaveApiDatos> {
    return copiaClave(this.#nueva(nueva));
  }

  async buscarPorHash(hashHex: string): Promise<ClaveApiDatos | null> {
    for (const c of this.#a.claves.values()) if (c.hashHex === hashHex) return copiaClave(c);
    return null;
  }

  async revocar(municipalidadId: string, id: string, en: Date): Promise<boolean> {
    const c = this.#a.claves.get(id);
    if (!c || c.municipalidadId !== municipalidadId || c.estado !== 'activa') return false;
    c.estado = 'revocada';
    c.revocadaEn = en;
    return true;
  }

  async rotar(
    municipalidadId: string,
    id: string,
    nueva: Omit<NuevaClaveApi, 'municipalidadId' | 'alcances'>,
  ): Promise<ClaveApiDatos | null> {
    const vieja = this.#a.claves.get(id);
    if (!vieja || vieja.municipalidadId !== municipalidadId || vieja.estado !== 'activa')
      return null;
    const fila = this.#nueva({ ...nueva, municipalidadId, alcances: vieja.alcances });
    vieja.estado = 'revocada';
    vieja.revocadaEn = nueva.creadaEn;
    vieja.reemplazadaPor = fila.id;
    return copiaClave(fila);
  }

  async listar(municipalidadId: string): Promise<readonly ClaveApiDatos[]> {
    return [...this.#a.claves.values()]
      .filter((c) => c.municipalidadId === municipalidadId)
      .sort((x, y) => x.creadaEn.getTime() - y.creadaEn.getTime())
      .map(copiaClave);
  }

  async marcarUso(id: string, ahora: Date): Promise<void> {
    const c = this.#a.claves.get(id);
    if (!c) return;
    if (c.ultimoUsoEn === null || ahora.getTime() - c.ultimoUsoEn.getTime() >= UNA_HORA_MS)
      c.ultimoUsoEn = ahora;
  }
}

/** Espeja `guardar_obra` (data-model.md): permiso, `ajena`, versión, `sin_cambios`. */
function guardarEnObras(
  obras: Map<string, FilaObra>,
  municipalidadId: string,
  cui: string,
  datos: DatosObraApi,
  versionEsperada: number | null,
): ResultadoGuardarObra {
  const hash = createHash('sha256').update(canonico(datos)).digest('hex');
  const actual = obras.get(cui);
  if (!actual) {
    // Igual que la base: con una versión esperada, una obra que no existe es `version_distinta`.
    if (versionEsperada !== null) return { resultado: 'version_distinta', version: 0 };
    obras.set(cui, { municipalidadId, version: 1, hash, datos });
    return { resultado: 'creada', version: 1 };
  }
  if (actual.municipalidadId !== municipalidadId) return { resultado: 'ajena' };
  if (versionEsperada !== null && versionEsperada !== actual.version)
    return { resultado: 'version_distinta', version: actual.version };
  if (actual.hash === hash) return { resultado: 'sin_cambios', version: actual.version };
  actual.version += 1;
  actual.hash = hash;
  actual.datos = datos;
  return { resultado: 'actualizada', version: actual.version };
}

export class RepositorioObrasApiMemoria implements RepositorioObrasApi {
  readonly #a: AlmacenWebhooksMemoria;
  constructor(almacen: AlmacenWebhooksMemoria) {
    this.#a = almacen;
  }

  async guardar(
    contexto: ContextoClaveApi,
    cui: string,
    datos: DatosObraApi,
    versionEsperada: number | null,
  ): Promise<ResultadoGuardarObra> {
    const clave = [...this.#a.claves.values()].find((c) => c.hashHex === contexto.claveHash);
    if (
      !clave ||
      clave.estado !== 'activa' ||
      !clave.alcances.includes('obras:escribir') ||
      clave.municipalidadId !== contexto.municipalidadId
    )
      return { resultado: 'sin_permiso' };
    return guardarEnObras(this.#a.obras, clave.municipalidadId, cui, datos, versionEsperada);
  }

  /** Para las pruebas: la obra tal como quedó. */
  leer(cui: string): { municipalidadId: string; version: number; datos: DatosObraApi } | null {
    const o = this.#a.obras.get(cui);
    return o ? { municipalidadId: o.municipalidadId, version: o.version, datos: o.datos } : null;
  }
}

export class RepositorioWebhooksMemoria implements RepositorioWebhooks {
  readonly #a: AlmacenWebhooksMemoria;
  constructor(almacen: AlmacenWebhooksMemoria) {
    this.#a = almacen;
  }

  async crearSuscripcion(nueva: NuevaSuscripcionWebhook): Promise<SuscripcionWebhookDatos> {
    const fila: FilaSuscripcion = {
      datos: {
        id: nueva.id,
        municipalidadId: nueva.municipalidadId,
        claveId: nueva.claveId,
        url: nueva.url,
        tipos: [...nueva.tipos],
        estado: 'activa',
        creadaEn: nueva.creadaEn,
        actualizadaEn: nueva.creadaEn,
        secretoAnteriorHasta: null,
      },
      secretoCifrado: nueva.secretoCifrado,
      secretoAnteriorCifrado: null,
    };
    this.#a.suscripciones.set(nueva.id, fila);
    return copiaSuscripcion(fila);
  }

  async listarSuscripciones(
    municipalidadId: string,
    claveId?: string,
  ): Promise<readonly SuscripcionWebhookDatos[]> {
    return [...this.#a.suscripciones.values()]
      .filter(
        (f) =>
          f.datos.municipalidadId === municipalidadId &&
          (claveId === undefined || f.datos.claveId === claveId),
      )
      .sort((x, y) => x.datos.creadaEn.getTime() - y.datos.creadaEn.getTime())
      .map(copiaSuscripcion);
  }

  async obtenerSuscripcion(
    municipalidadId: string,
    id: string,
  ): Promise<SuscripcionWebhookDatos | null> {
    const f = this.#a.suscripciones.get(id);
    return f && f.datos.municipalidadId === municipalidadId ? copiaSuscripcion(f) : null;
  }

  #desactivar(f: FilaSuscripcion): void {
    f.datos.estado = 'desactivada';
    f.datos.actualizadaEn = this.#a.reloj.ahora();
    for (const e of this.#a.envios.values()) {
      if (e.suscripcionId === f.datos.id && e.estado === 'pendiente') {
        e.estado = 'fallido';
        e.ultimoMotivo = 'suscripcion_desactivada';
        e.bloqueadoHasta = null;
      }
    }
  }

  async desactivarSuscripcion(municipalidadId: string, id: string): Promise<boolean> {
    const f = this.#a.suscripciones.get(id);
    if (!f || f.datos.municipalidadId !== municipalidadId || f.datos.estado !== 'activa')
      return false;
    this.#desactivar(f);
    return true;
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
    const f = this.#a.suscripciones.get(id);
    if (!f || f.datos.municipalidadId !== municipalidadId) return null;
    if (cambios.url !== undefined) f.datos.url = cambios.url;
    if (cambios.tipos !== undefined) f.datos.tipos = [...cambios.tipos];
    if (cambios.estado === 'desactivada' && f.datos.estado === 'activa') this.#desactivar(f);
    else if (cambios.estado === 'activa') f.datos.estado = 'activa';
    f.datos.actualizadaEn = this.#a.reloj.ahora();
    return copiaSuscripcion(f);
  }

  async desactivarDeClave(claveId: string): Promise<number> {
    let n = 0;
    for (const f of this.#a.suscripciones.values()) {
      if (f.datos.claveId === claveId && f.datos.estado === 'activa') {
        this.#desactivar(f);
        n += 1;
      }
    }
    return n;
  }

  async rotarSecreto(
    municipalidadId: string,
    id: string,
    nuevoCifrado: string,
    anteriorHasta: Date,
  ): Promise<boolean> {
    const f = this.#a.suscripciones.get(id);
    if (!f || f.datos.municipalidadId !== municipalidadId || f.datos.estado !== 'activa')
      return false;
    f.secretoAnteriorCifrado = f.secretoCifrado;
    f.secretoCifrado = nuevoCifrado;
    f.datos.secretoAnteriorHasta = anteriorHasta;
    f.datos.actualizadaEn = this.#a.reloj.ahora();
    return true;
  }

  async expandir(limite: number): Promise<number> {
    const ahora = this.#a.reloj.ahora();
    const pendientes = [...this.#a.eventos.values()]
      .filter((e) => !e.expandido)
      .sort((x, y) => x.creadoEn.getTime() - y.creadoEn.getTime())
      .slice(0, limite);
    for (const e of pendientes) {
      for (const s of this.#a.suscripciones.values()) {
        if (
          s.datos.municipalidadId !== e.municipalidadId ||
          s.datos.estado !== 'activa' ||
          !s.datos.tipos.includes(e.tipo)
        )
          continue;
        const existe = [...this.#a.envios.values()].some(
          (x) => x.eventoId === e.id && x.suscripcionId === s.datos.id,
        );
        if (existe) continue;
        const id = randomUUID();
        this.#a.envios.set(id, {
          id,
          eventoId: e.id,
          suscripcionId: s.datos.id,
          municipalidadId: e.municipalidadId,
          estado: 'pendiente',
          intentos: 0,
          proximoIntentoEn: ahora,
          bloqueadoHasta: null,
          ultimoCodigo: null,
          ultimoMotivo: null,
          creadoEn: ahora,
        });
      }
      e.expandido = true;
    }
    return pendientes.length;
  }

  async tomar(
    limite: number,
    hasta: Date,
    eventoIds?: readonly string[],
  ): Promise<readonly EnvioParaEnviar[]> {
    const ahora = this.#a.reloj.ahora().getTime();
    const filtro = eventoIds ? new Set(eventoIds) : null;
    const vencidos = [...this.#a.envios.values()]
      .filter(
        (e) =>
          e.estado === 'pendiente' &&
          e.proximoIntentoEn.getTime() <= ahora &&
          (e.bloqueadoHasta === null || e.bloqueadoHasta.getTime() <= ahora) &&
          (filtro === null || filtro.has(e.eventoId)),
      )
      .sort((x, y) => x.proximoIntentoEn.getTime() - y.proximoIntentoEn.getTime())
      .slice(0, limite);
    const salida: EnvioParaEnviar[] = [];
    for (const e of vencidos) {
      const s = this.#a.suscripciones.get(e.suscripcionId);
      const ev = this.#a.eventos.get(e.eventoId);
      if (!s || !ev) continue;
      e.bloqueadoHasta = hasta;
      salida.push({
        id: e.id,
        eventoId: e.eventoId,
        suscripcionId: e.suscripcionId,
        municipalidadId: e.municipalidadId,
        intentos: e.intentos,
        creadoEn: e.creadoEn,
        url: s.datos.url,
        tipo: ev.tipo,
        claveIdempotencia: ev.clave,
        cuerpo: ev.cuerpo,
        secretos: {
          secretoCifrado: s.secretoCifrado,
          secretoAnteriorCifrado: s.secretoAnteriorCifrado,
          secretoAnteriorHasta: s.datos.secretoAnteriorHasta,
        },
      });
    }
    return salida;
  }

  async cerrar(envioId: string, intento: ResultadoIntento): Promise<EstadoEnvio | null> {
    const e = this.#a.envios.get(envioId);
    if (!e || e.estado !== 'pendiente') return null;
    e.intentos += 1;
    e.ultimoCodigo = intento.codigo;
    e.bloqueadoHasta = null;
    if (intento.entregado) {
      e.estado = 'entregado';
      e.ultimoMotivo = null;
      return 'entregado';
    }
    const s = this.#a.suscripciones.get(e.suscripcionId);
    const ahora = this.#a.reloj.ahora().getTime();
    if (!s || s.datos.estado !== 'activa') {
      e.estado = 'fallido';
      e.ultimoMotivo = 'suscripcion_desactivada';
    } else if (ahora >= e.creadoEn.getTime() + this.#a.reintentosMaxHoras * UNA_HORA_MS) {
      e.estado = 'fallido';
      e.ultimoMotivo = 'plazo_vencido';
    } else {
      e.estado = 'pendiente';
      e.ultimoMotivo = intento.motivo;
      e.proximoIntentoEn = intento.proximo;
    }
    return e.estado;
  }

  async fallidos(municipalidadId: string, limite: number): Promise<readonly EnvioFallidoDatos[]> {
    return [...this.#a.envios.values()]
      .filter((e) => e.municipalidadId === municipalidadId && e.estado === 'fallido')
      .sort((x, y) => y.creadoEn.getTime() - x.creadoEn.getTime())
      .slice(0, limite)
      .map((e) => ({
        id: e.id,
        eventoId: e.eventoId,
        suscripcionId: e.suscripcionId,
        tipo: this.#a.eventos.get(e.eventoId)?.tipo ?? 'punto.actualizado',
        intentos: e.intentos,
        ultimoCodigo: e.ultimoCodigo,
        ultimoMotivo: e.ultimoMotivo,
        creadoEn: e.creadoEn,
      }));
  }

  async reintentar(municipalidadId: string, envioId: string, ahora: Date): Promise<boolean> {
    const e = this.#a.envios.get(envioId);
    if (!e || e.municipalidadId !== municipalidadId || e.estado !== 'fallido') return false;
    e.estado = 'pendiente';
    e.proximoIntentoEn = ahora;
    e.bloqueadoHasta = null;
    return true;
  }

  async proximoIntentoEn(): Promise<Date | null> {
    let min: Date | null = null;
    for (const e of this.#a.envios.values()) {
      if (e.estado === 'pendiente' && (min === null || e.proximoIntentoEn < min))
        min = e.proximoIntentoEn;
    }
    return min;
  }

  /** Para las pruebas: el estado de cada envío del evento. */
  enviosDe(eventoId: string): readonly {
    id: string;
    suscripcionId: string;
    estado: EstadoEnvio;
    intentos: number;
    ultimoMotivo: string | null;
    ultimoCodigo: number | null;
    proximoIntentoEn: Date;
  }[] {
    return [...this.#a.envios.values()]
      .filter((e) => e.eventoId === eventoId)
      .map((e) => ({
        id: e.id,
        suscripcionId: e.suscripcionId,
        estado: e.estado,
        intentos: e.intentos,
        ultimoMotivo: e.ultimoMotivo,
        ultimoCodigo: e.ultimoCodigo,
        proximoIntentoEn: e.proximoIntentoEn,
      }));
  }
}

export class RepositorioCargasCsvMemoria implements RepositorioCargasCsv {
  readonly #a: AlmacenWebhooksMemoria;
  constructor(almacen: AlmacenWebhooksMemoria) {
    this.#a = almacen;
  }

  async crear(nueva: NuevaCargaCsv): Promise<CargaCsvDatos> {
    const datos: FilaCarga['datos'] = {
      id: nueva.id,
      municipalidadId: nueva.municipalidadId,
      creadaPor: nueva.creadaPor,
      nombreArchivo: nueva.nombreArchivo,
      filasTotal: nueva.filasTotal,
      filasProcesadas: 0,
      aceptadas: 0,
      sinCambios: 0,
      rechazos: [],
      estado: 'procesando',
      creadaEn: nueva.creadaEn,
      terminadaEn: null,
    };
    this.#a.cargas.set(nueva.id, { datos, contenido: nueva.contenido });
    return { ...datos };
  }

  async obtener(municipalidadId: string, id: string): Promise<CargaCsvDatos | null> {
    const f = this.#a.cargas.get(id);
    return f && f.datos.municipalidadId === municipalidadId
      ? { ...f.datos, rechazos: [...f.datos.rechazos] }
      : null;
  }

  async listar(municipalidadId: string, limite: number): Promise<readonly CargaCsvDatos[]> {
    return [...this.#a.cargas.values()]
      .filter((f) => f.datos.municipalidadId === municipalidadId)
      .sort((x, y) => y.datos.creadaEn.getTime() - x.datos.creadaEn.getTime())
      .slice(0, limite)
      .map((f) => ({ ...f.datos, rechazos: [...f.datos.rechazos] }));
  }

  async contenido(municipalidadId: string, id: string): Promise<string | null> {
    const f = this.#a.cargas.get(id);
    return f && f.datos.municipalidadId === municipalidadId ? f.contenido : null;
  }

  async avanzar(municipalidadId: string, id: string, avance: AvanceCargaCsv): Promise<boolean> {
    const f = this.#a.cargas.get(id);
    if (!f || f.datos.municipalidadId !== municipalidadId || f.datos.estado !== 'procesando')
      return false;
    f.datos.filasProcesadas += avance.filasProcesadas;
    f.datos.aceptadas += avance.aceptadas;
    f.datos.sinCambios += avance.sinCambios;
    f.datos.rechazos = [...f.datos.rechazos, ...avance.rechazos];
    return true;
  }

  async terminar(
    municipalidadId: string,
    id: string,
    estado: 'terminada' | 'fallida',
    en: Date,
  ): Promise<boolean> {
    const f = this.#a.cargas.get(id);
    if (!f || f.datos.municipalidadId !== municipalidadId || f.datos.estado !== 'procesando')
      return false;
    f.datos.estado = estado;
    f.datos.terminadaEn = en;
    f.contenido = null;
    return true;
  }

  async guardarLote(
    actor: ActorPanel,
    municipalidadId: string,
    filas: readonly FilaLoteObras[],
  ): Promise<readonly ResultadoFilaLote[]> {
    if (!actor.funcionarioId) return filas.map(() => ({ resultado: 'sin_permiso' as const }));
    return filas.map((f) =>
      guardarEnObras(this.#a.obras, municipalidadId, f.cui, f.datos, f.versionEsperada ?? null),
    );
  }
}

export class ContadorLimitesMemoria implements ContadorLimites {
  readonly #a: AlmacenWebhooksMemoria;
  constructor(almacen: AlmacenWebhooksMemoria) {
    this.#a = almacen;
  }

  async contar(sujeto: string, ventana: Date): Promise<number> {
    const k = `${sujeto}|${ventana.toISOString()}`;
    const n = (this.#a.contadores.get(k) ?? 0) + 1;
    this.#a.contadores.set(k, n);
    return n;
  }
}

export class RepositorioEventosHechosMemoria implements RepositorioEventosHechos {
  readonly #a: AlmacenWebhooksMemoria;
  constructor(almacen: AlmacenWebhooksMemoria) {
    this.#a = almacen;
  }

  async aprobarCapturaConEvento(
    actor: ActorPanel,
    captura: { readonly id: string; readonly objeto: string; readonly moderadaEn: Date },
    evento: EventoHecho,
  ): Promise<boolean> {
    if (!actor.funcionarioId) return false;
    const muni = this.#a.capturasRevisadas.get(captura.id);
    if (muni === undefined || muni !== evento.municipalidadId) return false;
    this.#a.agregarEvento(evento.municipalidadId, 'captura.aprobada', evento.clave, evento.cuerpo);
    this.#a.capturasRevisadas.delete(captura.id);
    // Como la función SQL: una foto aprobada borra el aviso de «punto sin fotos» del punto.
    const puntoId = this.#a.puntoDeCaptura.get(captura.id);
    const punto = puntoId === undefined ? undefined : this.#a.puntosActivos.get(puntoId);
    if (puntoId !== undefined && punto) {
      this.#a.puntosActivos.set(puntoId, {
        ...punto,
        avisado: false,
        ultimaFotoEn: this.#a.reloj.ahora(),
      });
    }
    return true;
  }

  async guardarPuntoConEvento(
    actor: ActorPanel,
    punto: { readonly id: string; readonly estado: string },
    evento: EventoHecho,
  ): Promise<boolean> {
    if (!actor.funcionarioId) return false;
    this.#a.puntos.set(punto.id, punto.estado);
    this.#a.agregarEvento(evento.municipalidadId, 'punto.actualizado', evento.clave, evento.cuerpo);
    return true;
  }

  async idsDeEventos(claves: readonly string[]): Promise<readonly string[]> {
    return [...this.#a.eventos.values()].filter((e) => claves.includes(e.clave)).map((e) => e.id);
  }
}

export class RepositorioEventosProgramadosMemoria implements RepositorioEventosProgramados {
  readonly #a: AlmacenWebhooksMemoria;
  constructor(almacen: AlmacenWebhooksMemoria) {
    this.#a = almacen;
  }

  async puntosActivos(): Promise<readonly PuntoActivoParaAviso[]> {
    return [...this.#a.puntosActivos.values()];
  }

  async obrasVisibles(): Promise<readonly ObraVisibleParaEvento[]> {
    return [...this.#a.obrasVisibles];
  }

  async emitir(evento: EventoProgramado): Promise<string | null> {
    for (const e of this.#a.eventos.values()) if (e.clave === evento.clave) return null;
    const creado = this.#a.agregarEvento(
      evento.municipalidadId,
      evento.tipo,
      evento.clave,
      evento.cuerpo,
    );
    if (evento.nAviso !== undefined && evento.puntoId) {
      const punto = this.#a.puntosActivos.get(evento.puntoId);
      if (punto) {
        this.#a.puntosActivos.set(evento.puntoId, {
          ...punto,
          avisado: true,
          avisosEmitidos: punto.avisosEmitidos + 1,
        });
      }
    }
    return creado.id;
  }

  async limpiarContadores(antes: Date): Promise<number> {
    let borrados = 0;
    for (const k of [...this.#a.contadores.keys()]) {
      const ventana = new Date(k.slice(k.indexOf('|') + 1));
      if (ventana.getTime() < antes.getTime()) {
        this.#a.contadores.delete(k);
        borrados++;
      }
    }
    return borrados;
  }
}

/** Drena de forma síncrona en `avisar` (pruebas). El `Drenador` es el `despachar` de `server`. */
export class ColaDeEnviosMemoria implements ColaDeEnvios {
  readonly #drenador: Drenador;
  readonly #reloj: Reloj;
  readonly #presupuestoMs: number;

  constructor(drenador: Drenador, opciones: { reloj?: Reloj; presupuestoMs: number }) {
    this.#drenador = drenador;
    this.#reloj = opciones.reloj ?? { ahora: () => new Date() };
    this.#presupuestoMs = opciones.presupuestoMs;
  }

  async avisar(eventoIds: readonly string[]): Promise<void> {
    await this.#drenador({
      eventoIds,
      hasta: this.#reloj.ahora(),
      presupuestoMs: this.#presupuestoMs,
    });
  }

  drenar(hasta: Date): Promise<number> {
    return this.#drenador({ hasta, presupuestoMs: this.#presupuestoMs });
  }
}

/** Todos los puertos de la 008 sobre un mismo almacén. */
export function crearMemoriaWebhooks(opciones: OpcionesAlmacenWebhooks = {}) {
  const almacen = new AlmacenWebhooksMemoria(opciones);
  return {
    almacen,
    claves: new RepositorioClavesApiMemoria(almacen),
    obras: new RepositorioObrasApiMemoria(almacen),
    webhooks: new RepositorioWebhooksMemoria(almacen),
    cargas: new RepositorioCargasCsvMemoria(almacen),
    contadores: new ContadorLimitesMemoria(almacen),
    hechos: new RepositorioEventosHechosMemoria(almacen),
    programados: new RepositorioEventosProgramadosMemoria(almacen),
  };
}

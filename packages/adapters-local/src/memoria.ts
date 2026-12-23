import {
  esObjetoFotoValido,
  type ActorPanel,
  type AreaPorRevisar,
  type CapturaDePropuesta,
  type ContextoObraPropuestas,
  type FotoPropuestaVencida,
  type CandidatoDuplicado,
  type MarcaDePropuesta,
  type NuevaPropuesta,
  type ObraParaProponer,
  type PropuestaReservada,
  type RepositorioPropuestas,
  type ResultadoConfirmacionPropuesta,
  type DecisionPropuesta,
  type EstadoPropuestaPorCodigo,
  type MaximoPuntos,
  type NuevoPuntoDePropuesta,
  type PropuestaPanel,
  type RepositorioPropuestasPanel,
  type ResultadoAltaPunto,
  type ResultadoCambioMaximo,
  type ResultadoEstadoPunto,
  type AlmacenFotos,
  type AmbitoClave,
  type Captura,
  type EstadoCaptura,
  type FichaPunto,
  type MensajeCorreo,
  type Notificador,
  type NuevaCaptura,
  type GrupoSospechoso,
  type HuellaOpinion,
  type NuevaOpinion,
  type Opinion,
  type PedidoSubida,
  type ProveedorClaves,
  type ZonaMapa,
  type PuntoFoto,
  type RegistroCron,
  type Reloj,
  type DetectorPublicado,
  type FuncionarioInvitado,
  type IdentidadFuncionarios,
  type InvitacionFuncionario,
  type ResultadoInicioSesion,
  type SesionCaducada,
  type SesionFuncionario,
  type CabecerasPedido,
  type RepositorioCapturas,
  type RepositorioDetectores,
  type RepositorioGrupos,
  type RepositorioHuellas,
  type RepositorioOpiniones,
  type RepositorioTemas,
  type RectanguloMapa,
  type AreaObra,
  type RepositorioPuntos,
  type RepositorioResultados,
  type ResultadoObra,
  type ResultadoOpinion,
  type ResultadoPublico,
  type SemanaResultado,
  type ResultadoReserva,
  type Tema,
  type RevisionCaptura,
  type SubidaFirmada,
  type TipoFoto,
} from '@obravecina/ports';
import {
  agregarResultado,
  numeroVigente,
  semanasDeVentana,
  tendenciaSemanal,
  ventanaContrato,
} from '@obravecina/domain';

/**
 * Adaptadores en memoria de los puertos (T019), para pruebas y desarrollo sin nube. Siguen las
 * mismas reglas que la base y el bucket: los verifica la batería de tests/contrato.
 */

export class RepositorioPuntosEnMemoria implements RepositorioPuntos {
  readonly #porCodigo: Map<string, PuntoFoto>;

  constructor(
    puntos: readonly PuntoFoto[] = [],
    private readonly obras: readonly (AreaObra | { cui: string; estado: 'inactiva' })[] = [],
  ) {
    this.#porCodigo = new Map(puntos.map((p) => [p.codigo, p]));
  }

  async zonasMapa(): Promise<readonly ZonaMapa[]> {
    return [];
  }

  async areaDeObra(cui: string): Promise<AreaObra | undefined> {
    const obra = this.obras.find((o) => o.cui === cui);
    return obra?.estado === 'inactiva' ? undefined : obra;
  }

  async porCodigo(codigo: string): Promise<PuntoFoto | undefined> {
    return this.#porCodigo.get(codigo);
  }

  async porId(id: string): Promise<PuntoFoto | undefined> {
    for (const punto of this.#porCodigo.values()) if (punto.id === id) return punto;
    return undefined;
  }

  /** En memoria todas las obras son visibles y se llaman igual. */
  async fichaPublica(codigo: string): Promise<FichaPunto | undefined> {
    const p = this.#porCodigo.get(codigo);
    return (
      p && {
        codigo: p.codigo,
        nombrePublico: p.nombrePublico,
        lat: p.lat,
        lng: p.lng,
        radioM: p.radioM,
        rumboRef: p.rumboRef,
        inclinacionRef: p.inclinacionRef,
        estado: p.estado,
        obraNombre: 'Obra en memoria',
        obraEstado: 'activa',
        siluetaObjeto: p.fotoReferenciaId ? `reducidas/${p.fotoReferenciaId}-silueta.webp` : null,
        ...(p.municipalidadId !== undefined && { municipalidadId: p.municipalidadId }),
      }
    );
  }

  async listarFichasEnBbox(
    rectangulo: RectanguloMapa,
    limite: number,
  ): Promise<readonly FichaPunto[]> {
    const fichas: FichaPunto[] = [];
    for (const codigo of [...this.#porCodigo.keys()].sort()) {
      const ficha = await this.fichaPublica(codigo);
      if (!ficha || ficha.estado !== 'activo') continue;
      if (
        ficha.lng < rectangulo.oeste ||
        ficha.lng > rectangulo.este ||
        ficha.lat < rectangulo.sur ||
        ficha.lat > rectangulo.norte
      ) {
        continue;
      }
      fichas.push(ficha);
      if (fichas.length === limite) break;
    }
    return fichas;
  }
}

/** Detectores publicados. Placas queda bajo la meta hasta medir la cobertura (T043). */
export class RepositorioDetectoresEnMemoria implements RepositorioDetectores {
  constructor(
    private readonly filas: readonly DetectorPublicado[] = [
      { nombre: 'caras', version: '2023mar', bajoMeta: false },
      { nombre: 'placas', version: '2023mar', bajoMeta: true },
    ],
  ) {}

  async vigentes(): Promise<readonly DetectorPublicado[]> {
    return this.filas.map((fila) => ({ ...fila }));
  }
}

export class RepositorioCapturasEnMemoria implements RepositorioCapturas {
  readonly #porId = new Map<string, Captura>();
  /** Igual que la unicidad de data-model.md `capturas`: punto e id anónimo del día. */
  readonly #unicas = new Set<string>();

  async reservar(datos: NuevaCaptura): Promise<ResultadoReserva> {
    const unica = `${datos.puntoId}\u0000${datos.idAnonimoDia}`;
    if (this.#unicas.has(unica)) return { ok: false, motivo: 'ya_capturado_hoy' };
    this.#unicas.add(unica);
    const captura: Captura = {
      ...datos,
      capturadaEn: new Date(datos.capturadaEn),
      enviadaEn: new Date(datos.enviadaEn),
      id: crypto.randomUUID(),
      estado: 'reservada',
      zonasAuto: datos.zonasAuto ?? 0,
      zonasVecino: datos.zonasVecino ?? 0,
      placasBajoMeta: datos.placasBajoMeta ?? false,
    };
    this.#porId.set(captura.id, captura);
    return { ok: true, captura: { ...captura } };
  }

  async obtener(id: string): Promise<Captura | undefined> {
    const c = this.#porId.get(id);
    return c && { ...c };
  }

  async delIdAnonimo(puntoId: string, idAnonimoDia: string): Promise<Captura | undefined> {
    for (const c of this.#porId.values()) {
      if (c.puntoId === puntoId && c.idAnonimoDia === idAnonimoDia) return { ...c };
    }
    return undefined;
  }

  async vencerReservas(antesDe: Date): Promise<number> {
    let n = 0;
    for (const [id, c] of this.#porId) {
      if (c.estado === 'reservada' && c.enviadaEn.getTime() < antesDe.getTime()) {
        this.#porId.set(id, { ...c, estado: 'vencida' });
        n++;
      }
    }
    return n;
  }

  async cambiarEstado(id: string, de: EstadoCaptura, a: EstadoCaptura): Promise<boolean> {
    const c = this.#porId.get(id);
    if (!c || c.estado !== de) return false;
    this.#porId.set(id, { ...c, estado: a });
    return true;
  }

  async pendientesRevision(): Promise<readonly Captura[]> {
    return [...this.#porId.values()]
      .filter((c) => c.estado === 'en_cuarentena' && c.revisadaEn === undefined)
      .sort((a, b) => a.enviadaEn.getTime() - b.enviadaEn.getTime())
      .map((c) => ({ ...c }));
  }

  async guardarRevision(id: string, revision: RevisionCaptura): Promise<boolean> {
    const c = this.#porId.get(id);
    if (!c || c.estado !== 'en_cuarentena' || c.revisadaEn !== undefined) return false;
    this.#porId.set(id, {
      ...c,
      estado: 'revisada',
      objeto: revision.objeto,
      zonasServidor: revision.zonasServidor,
      corregidaEnServidor: revision.corregidaEnServidor,
      versionDetectoresSrv: revision.versionDetectoresSrv,
      revisadaEn: new Date(revision.revisadaEn),
      ...(revision.placasBajoMeta !== undefined && { placasBajoMeta: revision.placasBajoMeta }),
    });
    return true;
  }
}

interface SubidaPendiente {
  readonly objeto: string;
  readonly tipo: TipoFoto;
  readonly maxBytes: number;
  readonly expiraEn: Date;
}

/** Imita el POST firmado de S3: la subida solo pasa con el tipo, el tamaño y el plazo firmados. */
export class AlmacenFotosEnMemoria implements AlmacenFotos {
  readonly #objetos = new Map<string, Uint8Array>();
  readonly #pendientes = new Map<string, SubidaPendiente>();

  async prepararSubida(pedido: PedidoSubida): Promise<SubidaFirmada> {
    if (!esObjetoFotoValido(pedido.objeto)) throw new Error('Clave de foto no válida (D-08)');
    const firma = crypto.randomUUID();
    const expiraEn = new Date(Date.now() + pedido.vigenciaS * 1000);
    this.#pendientes.set(firma, { ...pedido, expiraEn });
    return {
      url: 'memoria://fotos',
      campos: { key: pedido.objeto, 'Content-Type': pedido.tipo, firma },
      expiraEn,
    };
  }

  /** Lo que haría el teléfono con la subida firmada. Devuelve `true` si se aceptó. */
  async subir(subida: SubidaFirmada, contenido: Uint8Array, tipo: TipoFoto): Promise<boolean> {
    const p = this.#pendientes.get(subida.campos['firma'] ?? '');
    if (!p || p.expiraEn.getTime() < Date.now()) return false;
    if (tipo !== p.tipo || contenido.length === 0 || contenido.length > p.maxBytes) return false;
    this.#objetos.set(p.objeto, new Uint8Array(contenido));
    return true;
  }

  async existe(objeto: string): Promise<boolean> {
    return this.#objetos.has(objeto);
  }

  async leer(objeto: string): Promise<Uint8Array | undefined> {
    const b = this.#objetos.get(objeto);
    return b && new Uint8Array(b);
  }

  async guardar(objeto: string, contenido: Uint8Array, tipo: TipoFoto): Promise<void> {
    if (!esObjetoFotoValido(objeto)) throw new Error('Clave de foto no válida (D-08)');
    if (tipo !== 'image/webp' && tipo !== 'image/jpeg') throw new Error('tipo de foto no válido');
    if (contenido.byteLength === 0) throw new Error('archivo vacío');
    this.#objetos.set(objeto, new Uint8Array(contenido));
  }

  async borrar(objeto: string): Promise<void> {
    if (!esObjetoFotoValido(objeto)) throw new Error('Clave de foto no válida (D-08)');
    this.#objetos.delete(objeto);
  }

  readonly #lecturas = new Map<string, { objeto: string; expiraEn: number }>();

  async urlLectura(objeto: string, vigenciaS: number): Promise<string> {
    if (!esObjetoFotoValido(objeto)) throw new Error('Clave de foto no válida (D-08)');
    const firma = crypto.randomUUID();
    this.#lecturas.set(firma, { objeto, expiraEn: Date.now() + vigenciaS * 1000 });
    return `https://almacen.memoria.invalid/${objeto}?firma=${firma}`;
  }

  /** Lo que haría el navegador con la URL firmada: los bytes, o `undefined` si no vale. */
  async descargar(url: string): Promise<Uint8Array | undefined> {
    const firma = new URL(url).searchParams.get('firma') ?? '';
    const l = this.#lecturas.get(firma);
    if (!l || l.expiraEn < Date.now()) return undefined;
    return this.leer(l.objeto);
  }
}

export class ProveedorClavesEnMemoria implements ProveedorClaves {
  readonly #claves = new Map<string, { clave: Uint8Array; borrarDespuesDe: Date }>();

  async claveDelPeriodo(
    ambito: AmbitoClave,
    periodo: string,
    borrarDespuesDe: Date,
  ): Promise<Uint8Array> {
    const id = `${ambito}\u0000${periodo}`;
    let fila = this.#claves.get(id);
    if (!fila) {
      fila = { clave: crypto.getRandomValues(new Uint8Array(32)), borrarDespuesDe };
      this.#claves.set(id, fila);
    }
    return new Uint8Array(fila.clave);
  }

  async borrarVencidas(ahora: Date): Promise<number> {
    let borradas = 0;
    for (const [id, fila] of this.#claves) {
      if (fila.borrarDespuesDe.getTime() < ahora.getTime()) {
        this.#claves.delete(id);
        borradas++;
      }
    }
    return borradas;
  }
}

export class RegistroCronEnMemoria implements RegistroCron {
  readonly #llamadas = new Map<number, number>();
  readonly #tareas = new Set<string>();

  async registrarLlamada(ventana: Date): Promise<number> {
    const n = (this.#llamadas.get(ventana.getTime()) ?? 0) + 1;
    this.#llamadas.set(ventana.getTime(), n);
    return n;
  }

  async reservarTarea(tarea: string, ventana: Date): Promise<boolean> {
    const id = `${tarea}\u0000${ventana.getTime()}`;
    if (this.#tareas.has(id)) return false;
    this.#tareas.add(id);
    return true;
  }

  async liberarTarea(tarea: string, ventana: Date): Promise<void> {
    this.#tareas.delete(`${tarea}\u0000${ventana.getTime()}`);
  }

  async borrarAnteriores(ventana: Date): Promise<void> {
    const limite = ventana.getTime();
    for (const t of this.#llamadas.keys()) if (t < limite) this.#llamadas.delete(t);
    for (const id of this.#tareas) {
      if (Number(id.split('\u0000')[1]) < limite) this.#tareas.delete(id);
    }
  }
}

export class RelojDelSistema implements Reloj {
  ahora(): Date {
    return new Date();
  }
}

/** Reloj que no avanza solo, para las pruebas. */
export class RelojFijo implements Reloj {
  #ahora: Date;

  constructor(ahora: Date) {
    this.#ahora = new Date(ahora);
  }

  ahora(): Date {
    return new Date(this.#ahora);
  }

  avanzar(ms: number): void {
    this.#ahora = new Date(this.#ahora.getTime() + ms);
  }
}

/** No envía nada (D-12: el MVP no manda correos de la app). */
export class NotificadorNulo implements Notificador {
  async enviar(): Promise<void> {}
}

/** Guarda los correos para que las pruebas los revisen. */
export class NotificadorEnMemoria implements Notificador {
  readonly enviados: MensajeCorreo[] = [];

  async enviar(mensaje: MensajeCorreo): Promise<void> {
    this.enviados.push({ ...mensaje });
  }
}

export class RepositorioTemasEnMemoria implements RepositorioTemas {
  readonly #porId = new Map<string, Tema>();

  async activosDe(municipalidadId: string): Promise<readonly Tema[]> {
    return [...this.#porId.values()]
      .filter((t) => t.municipalidadId === municipalidadId && t.estado === 'activo')
      .sort((a, b) => a.orden - b.orden || a.id.localeCompare(b.id))
      .map((t) => ({ ...t }));
  }

  async guardar(tema: Tema): Promise<void> {
    this.#porId.set(tema.id, { ...tema });
  }
}

export class RepositorioOpinionesEnMemoria implements RepositorioOpiniones {
  readonly #porId = new Map<string, Opinion>();
  readonly #porSemana = new Set<string>();

  async registrar(datos: NuevaOpinion): Promise<ResultadoOpinion> {
    if (this.#porSemana.has(datos.idAnonimoSemana)) {
      return { ok: false, motivo: 'ya_opino_esta_semana' };
    }
    this.#porSemana.add(datos.idAnonimoSemana);
    const opinion: Opinion = {
      id: crypto.randomUUID(),
      puntoId: datos.puntoId,
      obraId: datos.obraId,
      semana: datos.semana,
      calificacion: datos.calificacion,
      temas: [...datos.temas],
      comentario: datos.comentario,
      comentarioTuvoOcultamiento: datos.comentarioTuvoOcultamiento,
      estadoComentario: datos.estadoComentario,
      idAnonimoSemana: datos.idAnonimoSemana,
      estado: 'valida',
      grupoId: null,
      creadaEn: datos.creadaEn ? new Date(datos.creadaEn) : new Date(),
    };
    this.#porId.set(opinion.id, opinion);
    return {
      ok: true,
      opinion: { ...opinion, temas: [...opinion.temas], creadaEn: new Date(opinion.creadaEn) },
    };
  }

  async obtener(id: string): Promise<Opinion | undefined> {
    const o = this.#porId.get(id);
    return o && { ...o, temas: [...o.temas], creadaEn: new Date(o.creadaEn) };
  }

  async contarPorPunto(puntoId: string): Promise<number> {
    let total = 0;
    for (const o of this.#porId.values()) if (o.puntoId === puntoId) total++;
    return total;
  }

  async porIdAnonimoSemana(idAnonimoSemana: string): Promise<Opinion | undefined> {
    for (const o of this.#porId.values()) {
      if (o.idAnonimoSemana === idAnonimoSemana) {
        return { ...o, temas: [...o.temas], creadaEn: new Date(o.creadaEn) };
      }
    }
    return undefined;
  }

  async listarDelPunto(puntoId: string): Promise<readonly Opinion[]> {
    return [...this.#porId.values()]
      .filter((o) => o.puntoId === puntoId)
      .map((o) => ({ ...o, temas: [...o.temas], creadaEn: new Date(o.creadaEn) }));
  }

  async asignarGrupo(
    ids: readonly string[],
    grupoId: string | null,
    estado: Opinion['estado'],
  ): Promise<void> {
    const buscados = new Set(ids);
    for (const [id, o] of this.#porId) {
      if (!buscados.has(id)) continue;
      this.#porId.set(id, { ...o, grupoId, estado });
    }
  }

  ids(): string[] {
    return [...this.#porId.keys()];
  }

  /** Todas las opiniones guardadas. La usa el cálculo en memoria de resultados. */
  todas(): Opinion[] {
    return [...this.#porId.values()].map((o) => ({
      ...o,
      temas: [...o.temas],
      creadaEn: new Date(o.creadaEn),
    }));
  }
}

export class RepositorioHuellasEnMemoria implements RepositorioHuellas {
  readonly #porOpinion = new Map<string, HuellaOpinion>();

  async guardar(huella: HuellaOpinion): Promise<void> {
    this.#porOpinion.set(huella.opinionId, {
      ...huella,
      borrarDespuesDe: new Date(huella.borrarDespuesDe),
    });
  }

  async obtener(opinionId: string): Promise<HuellaOpinion | undefined> {
    const h = this.#porOpinion.get(opinionId);
    return h && { ...h, borrarDespuesDe: new Date(h.borrarDespuesDe) };
  }

  async borrarVencidas(ahora: Date): Promise<number> {
    let n = 0;
    for (const [id, h] of this.#porOpinion) {
      if (h.borrarDespuesDe.getTime() <= ahora.getTime()) {
        this.#porOpinion.delete(id);
        n++;
      }
    }
    return n;
  }
}

export class RepositorioGruposEnMemoria implements RepositorioGrupos {
  readonly #porId = new Map<string, GrupoSospechoso>();

  async guardar(grupo: GrupoSospechoso): Promise<GrupoSospechoso> {
    const copia: GrupoSospechoso = {
      ...grupo,
      temas: [...grupo.temas],
      decididoEn: grupo.decididoEn ? new Date(grupo.decididoEn) : null,
    };
    this.#porId.set(copia.id, copia);
    return { ...copia, temas: [...copia.temas] };
  }

  async delPunto(puntoId: string): Promise<readonly GrupoSospechoso[]> {
    return [...this.#porId.values()]
      .filter((g) => g.puntoId === puntoId)
      .map((g) => ({
        ...g,
        temas: [...g.temas],
        decididoEn: g.decididoEn ? new Date(g.decididoEn) : null,
      }));
  }

  async decidir(
    id: string,
    estado: 'reintegrado' | 'mantenido_fuera',
    decididoPor: string,
    decididoEn: Date,
  ): Promise<boolean> {
    const g = this.#porId.get(id);
    if (!g) return false;
    this.#porId.set(id, { ...g, estado, decididoPor, decididoEn: new Date(decididoEn) });
    return true;
  }
}

export interface ObraMemoria {
  readonly id: string;
  readonly cui: string;
}

/** Resultados en memoria con la misma regla que las vistas (D-45). */
export class RepositorioResultadosEnMemoria implements RepositorioResultados {
  readonly #opiniones: RepositorioOpinionesEnMemoria;
  readonly #puntos: readonly { readonly id: string; readonly obraId: string }[];
  readonly #obras: readonly ObraMemoria[];
  readonly #reloj: Reloj;

  constructor(
    opiniones: RepositorioOpinionesEnMemoria,
    puntos: readonly { readonly id: string; readonly obraId: string }[],
    obras: readonly ObraMemoria[],
    reloj: Reloj,
  ) {
    this.#opiniones = opiniones;
    this.#puntos = puntos;
    this.#obras = obras;
    this.#reloj = reloj;
  }

  async porPunto(puntoId: string): Promise<ResultadoPublico | undefined> {
    if (!this.#puntos.some((p) => p.id === puntoId)) return undefined;
    const semanas = semanasDeVentana(this.#reloj.ahora());
    const cifras = agregarResultado(
      this.#opiniones.todas().filter((o) => o.puntoId === puntoId),
      semanas,
      numeroVigente('opinion.minimo_publicar'),
    );
    return { ventana: ventanaContrato(), ...cifras };
  }

  async porObra(obraId: string): Promise<ResultadoObra | undefined> {
    if (!this.#obras.some((o) => o.id === obraId)) return undefined;
    const semanas = semanasDeVentana(this.#reloj.ahora());
    const deLaObra = this.#opiniones.todas().filter((o) => o.obraId === obraId);
    const cifras = agregarResultado(deLaObra, semanas, numeroVigente('opinion.minimo_publicar'));
    const tendencia: SemanaResultado[] = tendenciaSemanal(
      deLaObra,
      semanas,
      numeroVigente('opinion.minimo_publicar'),
    ).map((s) => ({ ...s }));
    return { ventana: ventanaContrato(), ...cifras, tendencia };
  }

  async obraPorCui(cui: string): Promise<string | undefined> {
    return this.#obras.find((o) => o.cui === cui)?.id;
  }
}

interface CuentaMemoria {
  readonly id: string;
  correo: string;
  nombre: string;
  contrasena: string;
  codigo: string | null;
  segundoFactor: boolean;
  demostracion: boolean;
  deBaja: boolean;
}

interface SesionMemoria {
  readonly token: string;
  readonly funcionarioId: string;
  readonly inicio: Date;
  readonly venceEn: Date;
  segundoFactor: boolean;
  demostracion: boolean;
  /** Solo en la fila de sesión. No sale en `SesionFuncionario` (FR-035). */
  ip: string | null;
  navegador: string | null;
}

export interface OpcionesIdentidadMemoria {
  readonly ahora: () => Date;
  /** Duración máxima de la sesión, en segundos. La lee quien crea el adaptador. */
  readonly duracionSesionSegundos: number;
}

/**
 * Identidad en memoria para la batería de contrato (T007). La IP y el navegador viven solo
 * en la fila de sesión y desaparecen al cerrar o al purgar.
 */
export class IdentidadEnMemoria implements IdentidadFuncionarios {
  readonly #ahora: () => Date;
  readonly #duracionMs: number;
  readonly #cuentas = new Map<string, CuentaMemoria>();
  readonly #sesiones = new Map<string, SesionMemoria>();
  #secuencia = 0;

  constructor(opciones: OpcionesIdentidadMemoria) {
    this.#ahora = opciones.ahora;
    this.#duracionMs = opciones.duracionSesionSegundos * 1000;
  }

  /** Alta de prueba. No forma parte del puerto: el contrato la usa para preparar cuentas. */
  registrar(cuenta: {
    readonly id: string;
    readonly correo: string;
    readonly nombre: string;
    readonly contrasena: string;
    readonly codigo?: string;
    readonly demostracion?: boolean;
  }): void {
    this.#cuentas.set(cuenta.id, {
      id: cuenta.id,
      correo: cuenta.correo.toLowerCase(),
      nombre: cuenta.nombre,
      contrasena: cuenta.contrasena,
      codigo: cuenta.codigo ?? null,
      segundoFactor: cuenta.codigo !== undefined,
      demostracion: cuenta.demostracion === true,
      deBaja: false,
    });
  }

  /** Cuántas filas de sesión quedan, para comprobar la purga. */
  sesionesGuardadas(): number {
    return this.#sesiones.size;
  }

  async sesion(cabeceras: CabecerasPedido): Promise<SesionFuncionario | null> {
    const token = tokenDeCookie(cabeceras.get('cookie'));
    if (!token) return null;
    const fila = this.#sesiones.get(token);
    if (!fila) return null;
    if (fila.venceEn.getTime() <= this.#ahora().getTime()) return null;
    const cuenta = this.#cuentas.get(fila.funcionarioId);
    if (!cuenta || cuenta.deBaja) return null;
    return sesionPublica(fila);
  }

  async iniciarSesion(
    correo: string,
    contrasena: string,
    codigo?: string,
  ): Promise<ResultadoInicioSesion> {
    const cuenta = [...this.#cuentas.values()].find((c) => c.correo === correo.toLowerCase());
    if (!cuenta || cuenta.deBaja || cuenta.contrasena !== contrasena) return { tipo: 'rechazado' };
    if (cuenta.segundoFactor && codigo === undefined) {
      return { tipo: 'segundo_factor', cookie: '' };
    }
    if (cuenta.segundoFactor && codigo !== cuenta.codigo) return { tipo: 'rechazado' };
    return this.#abrir(cuenta, cuenta.segundoFactor);
  }

  async cerrarSesion(cabeceras: CabecerasPedido): Promise<void> {
    const token = tokenDeCookie(cabeceras.get('cookie'));
    if (token) this.#sesiones.delete(token);
  }

  async purgarSesionesVencidas(ahora: Date, caducada?: SesionCaducada): Promise<number> {
    let borradas = 0;
    for (const [token, fila] of this.#sesiones) {
      if (
        fila.venceEn.getTime() <= ahora.getTime() ||
        (await caducada?.(fila.funcionarioId, fila.inicio))
      ) {
        this.#sesiones.delete(token);
        borradas += 1;
      }
    }
    return borradas;
  }

  async entrarComoDemostracion(): Promise<ResultadoInicioSesion> {
    const cuenta = [...this.#cuentas.values()].find((c) => c.demostracion && !c.deBaja);
    if (!cuenta) return { tipo: 'rechazado' };
    return this.#abrir(cuenta, false);
  }

  async invitar(datos: InvitacionFuncionario): Promise<FuncionarioInvitado> {
    this.#secuencia += 1;
    const id = `invitado-${this.#secuencia}`;
    this.#cuentas.set(id, {
      id,
      correo: datos.correo.toLowerCase(),
      nombre: datos.nombre,
      contrasena: datos.contrasenaTemporal ?? '',
      codigo: null,
      segundoFactor: false,
      demostracion: false,
      deBaja: false,
    });
    return { id, correo: datos.correo.toLowerCase() };
  }

  async reiniciarSegundoFactor(funcionarioId: string): Promise<void> {
    const cuenta = this.#cuentas.get(funcionarioId);
    if (!cuenta) return;
    cuenta.segundoFactor = false;
    cuenta.codigo = null;
    for (const [token, fila] of this.#sesiones) {
      if (fila.funcionarioId === funcionarioId) this.#sesiones.delete(token);
    }
  }

  async darDeBaja(funcionarioId: string): Promise<void> {
    const cuenta = this.#cuentas.get(funcionarioId);
    if (cuenta) cuenta.deBaja = true;
    for (const [token, fila] of this.#sesiones) {
      if (fila.funcionarioId === funcionarioId) this.#sesiones.delete(token);
    }
  }

  #abrir(cuenta: CuentaMemoria, segundoFactor: boolean): ResultadoInicioSesion {
    this.#secuencia += 1;
    const token = `sesion-${this.#secuencia}`;
    const inicio = this.#ahora();
    const fila: SesionMemoria = {
      token,
      funcionarioId: cuenta.id,
      inicio,
      venceEn: new Date(inicio.getTime() + this.#duracionMs),
      segundoFactor,
      demostracion: cuenta.demostracion,
      ip: '203.0.113.10',
      navegador: 'navegador-de-prueba',
    };
    this.#sesiones.set(token, fila);
    return { tipo: 'sesion', sesion: sesionPublica(fila), cookie: `sesion=${token}` };
  }
}

function sesionPublica(fila: SesionMemoria): SesionFuncionario {
  return {
    funcionarioId: fila.funcionarioId,
    segundoFactor: fila.segundoFactor,
    demostracion: fila.demostracion,
    inicio: new Date(fila.inicio),
    venceEn: new Date(fila.venceEn),
  };
}

function tokenDeCookie(cookie: string | null): string | undefined {
  if (!cookie) return undefined;
  for (const parte of cookie.split(';')) {
    const [nombre, ...resto] = parte.trim().split('=');
    if (nombre === 'sesion') return resto.join('=');
  }
  return undefined;
}

/** Fila de una propuesta en memoria: lo que ve el panel más el hash que usa la consulta por código. */
export interface PropuestaEnMemoria extends PropuestaPanel {
  readonly codigoHash: string;
}

interface PuntoEnMemoria {
  readonly id: string;
  readonly obraId: string;
  estado: 'activo' | 'inactivo';
  readonly codigo?: string;
  readonly nombrePublico?: string;
  readonly lat?: number;
  readonly lng?: number;
  readonly rumbo?: number;
}

/**
 * Propuestas, puntos y máximo en memoria, para pruebas y demostraciones sin base de datos. Imita
 * a la base: una decisión solo vale desde `en_revision` y el máximo se aplica al activar.
 */
export class RepositorioPropuestasEnMemoria implements RepositorioPropuestasPanel {
  readonly #propuestas = new Map<string, PropuestaEnMemoria>();
  readonly #puntos = new Map<string, PuntoEnMemoria>();
  readonly #maximos = new Map<string, number>();
  readonly #cupos = new Set<string>();
  readonly #areas = new Map<string, { area: unknown; distanciaMaxM: number }>();
  readonly #capturas: CapturaDePropuesta[] = [];
  readonly #municipalidades: ReadonlyMap<string, string>;
  readonly #maximoDefecto: number;
  readonly #rango: { readonly min: number; readonly max: number };

  /** `municipalidades`: obraId → municipalidadId. */
  constructor(
    municipalidades: ReadonlyMap<string, string>,
    opciones: { maximoDefecto?: number; minimo?: number; maximo?: number } = {},
  ) {
    this.#municipalidades = municipalidades;
    this.#maximoDefecto = opciones.maximoDefecto ?? 12;
    this.#rango = { min: opciones.minimo ?? 3, max: opciones.maximo ?? 30 };
  }

  sembrarPropuesta(propuesta: PropuestaEnMemoria): void {
    this.#propuestas.set(propuesta.id, propuesta);
  }
  sembrarPunto(punto: PuntoEnMemoria): void {
    this.#puntos.set(punto.id, { ...punto });
  }
  sembrarArea(obraId: string, area: unknown, distanciaMaxM = 300): void {
    this.#areas.set(obraId, { area, distanciaMaxM });
  }
  /** Para que las pruebas vean las fotos que pasaron a la moderación. */
  capturasCreadas(): readonly CapturaDePropuesta[] {
    return this.#capturas;
  }
  propuesta(id: string): PropuestaEnMemoria | undefined {
    return this.#propuestas.get(id);
  }
  sembrarCupo(idAnonimoSemana: string): void {
    this.#cupos.add(idAnonimoSemana);
  }
  estadoDelPunto(puntoId: string): 'activo' | 'inactivo' | undefined {
    return this.#puntos.get(puntoId)?.estado;
  }

  #activos(obraId: string, salvo?: string): number {
    let n = 0;
    for (const p of this.#puntos.values())
      if (p.obraId === obraId && p.estado === 'activo' && p.id !== salvo) n++;
    return n;
  }
  #maximo(obraId: string): number {
    return this.#maximos.get(obraId) ?? this.#maximoDefecto;
  }

  async colaPropuestas(
    municipalidadId: string,
    obraId: string,
  ): Promise<readonly PropuestaPanel[]> {
    return [...this.#propuestas.values()]
      .filter(
        (p) =>
          p.obraId === obraId &&
          p.municipalidadId === municipalidadId &&
          p.estado === 'en_revision',
      )
      .sort((a, b) => a.creadaEn.getTime() - b.creadaEn.getTime());
  }

  async propuestaParaDecidir(
    municipalidadId: string,
    propuestaId: string,
  ): Promise<PropuestaPanel | null> {
    const p = this.#propuestas.get(propuestaId);
    return p && p.municipalidadId === municipalidadId ? p : null;
  }

  async contextoObra(
    municipalidadId: string,
    obraId: string,
  ): Promise<ContextoObraPropuestas | null> {
    if (this.#municipalidades.get(obraId) !== municipalidadId) return null;
    const a = this.#areas.get(obraId);
    return {
      area: a?.area ?? null,
      distanciaMaxM: a?.distanciaMaxM ?? 300,
      puntos: [...this.#puntos.values()]
        .filter((p) => p.obraId === obraId)
        .map((p) => ({
          id: p.id,
          codigo: p.codigo ?? '',
          nombrePublico: p.nombrePublico ?? '',
          lat: p.lat ?? 0,
          lng: p.lng ?? 0,
          rumbo: p.rumbo ?? 0,
          estado: p.estado,
        })),
    };
  }

  async crearCapturaDePropuesta(_actor: ActorPanel, captura: CapturaDePropuesta): Promise<void> {
    this.#capturas.push(captura);
  }

  async fijarAreaNoCumple(propuestaId: string, valor: 'dentro' | 'lejos' | null): Promise<void> {
    const p = this.#propuestas.get(propuestaId);
    if (p) this.#propuestas.set(propuestaId, { ...p, areaNoCumple: valor, areaRevisar: false });
  }

  async crearPunto(_actor: ActorPanel, punto: NuevoPuntoDePropuesta): Promise<ResultadoAltaPunto> {
    if (this.#activos(punto.obraId) + 1 > this.#maximo(punto.obraId)) return 'obra_en_maximo';
    this.#puntos.set(punto.id, {
      id: punto.id,
      obraId: punto.obraId,
      estado: 'activo',
      codigo: punto.codigo,
      nombrePublico: punto.nombrePublico,
      lat: punto.lat,
      lng: punto.lng,
      rumbo: punto.rumboRef,
    });
    return 'creado';
  }

  async decidirPropuesta(
    actor: ActorPanel,
    propuestaId: string,
    decision: DecisionPropuesta,
  ): Promise<boolean> {
    const p = this.#propuestas.get(propuestaId);
    if (!p || p.estado !== 'en_revision') return false;
    this.#propuestas.set(propuestaId, {
      ...p,
      estado: decision.estado,
      puntoId: decision.puntoId ?? null,
      ajustada: decision.estado === 'ajustada',
      ...(decision.ajuste && {
        lat: decision.ajuste.lat,
        lng: decision.ajuste.lng,
        rumbo: decision.ajuste.rumbo,
      }),
      motivoRechazo: decision.motivoRechazo ?? null,
      decididaPor: actor.funcionarioId,
      decididaEn: decision.decididaEn,
    });
    return true;
  }

  async cambiarEstadoPunto(
    _actor: ActorPanel,
    puntoId: string,
    estado: 'activo' | 'inactivo',
  ): Promise<ResultadoEstadoPunto> {
    const punto = this.#puntos.get(puntoId);
    if (!punto) return 'no_encontrado';
    if (estado === 'activo' && punto.estado !== 'activo') {
      if (this.#activos(punto.obraId, puntoId) + 1 > this.#maximo(punto.obraId))
        return 'obra_en_maximo';
    }
    punto.estado = estado;
    return 'ok';
  }

  async maximoPuntos(municipalidadId: string, obraId: string): Promise<MaximoPuntos | null> {
    if (this.#municipalidades.get(obraId) !== municipalidadId) return null;
    return { maximo: this.#maximo(obraId), activos: this.#activos(obraId) };
  }

  async cambiarMaximoPuntos(
    _actor: ActorPanel,
    municipalidadId: string,
    obraId: string,
    valor: number,
  ): Promise<ResultadoCambioMaximo> {
    if (this.#municipalidades.get(obraId) !== municipalidadId) return 'fuera_de_rango';
    if (!Number.isInteger(valor) || valor < this.#rango.min || valor > this.#rango.max)
      return 'fuera_de_rango';
    if (valor < this.#activos(obraId)) return 'maximo_bajo_activos';
    this.#maximos.set(obraId, valor);
    return 'ok';
  }

  async cupoPropuestaUsado(idAnonimoSemana: string): Promise<boolean> {
    return this.#cupos.has(idAnonimoSemana);
  }

  async estadoPropuestasPorCodigo(
    codigosHash: readonly string[],
  ): Promise<readonly EstadoPropuestaPorCodigo[]> {
    const pedidos = new Set(codigosHash.slice(0, 20));
    return [...this.#propuestas.values()]
      .filter((p) => pedidos.has(p.codigoHash))
      .map((p) => ({
        codigoHash: p.codigoHash,
        estado: p.estado,
        motivoRechazo: p.motivoRechazo,
        puntoId: p.puntoId,
        archivada: p.archivadaEn !== null,
      }));
  }
}

export interface ObraEnMemoriaPropuestas {
  readonly id: string;
  readonly municipalidadId: string;
  readonly cui: string;
  readonly estado: ObraParaProponer['estado'];
  readonly area: unknown;
  readonly distanciaMaxM?: number;
  readonly maximo?: number;
}

/** Una fila de `propuestas_punto` como la ve el servidor; sin identificador del teléfono. */
export interface FilaPropuestaEnMemoria {
  id: string;
  obraId: string;
  codigoHash: string;
  secretoSubidaHash: string | null;
  estado: PropuestaReservada['estado'];
  lat: number;
  lng: number;
  rumbo: number;
  rumboOrigen: 'brujula' | 'mapa';
  inclinacion: number | null;
  motivo: string;
  capturadaEn: Date;
  objeto: string | null;
  fotoEstado: 'reservada' | 'en_cuarentena' | 'revisada' | 'vencida';
  duplicadoPuntoId: string | null;
  duplicadoPropuestaId: string | null;
  areaRevisar: boolean;
  areaNoCumple: 'dentro' | 'lejos' | null;
  creadaEn: Date;
  /** Lo que deja una decisión (005 US3); ausente mientras está en revisión. */
  puntoId?: string | null;
  motivoRechazo?: string | null;
  decididaEn?: Date | null;
  archivadaEn?: Date | null;
}

/** Lado público de las propuestas en memoria, para pruebas y para el stack sin base de datos. */
export class RepositorioPropuestasPublicoEnMemoria implements RepositorioPropuestas {
  readonly #obras: readonly ObraEnMemoriaPropuestas[];
  readonly #puntos: {
    id: string;
    obraId: string;
    lat: number;
    lng: number;
    rumbo: number;
    activo: boolean;
  }[] = [];
  readonly #filas = new Map<string, FilaPropuestaEnMemoria>();
  /** Solo el id anónimo, la obra y la semana: sin hora ni referencia a la propuesta (FR-019). */
  readonly #cupos = new Map<string, { obraId: string; semana: string }>();
  readonly #ahora: () => Date;

  constructor(obras: readonly ObraEnMemoriaPropuestas[], ahora: () => Date = () => new Date()) {
    this.#obras = obras;
    this.#ahora = ahora;
  }

  sembrarPunto(punto: {
    id: string;
    obraId: string;
    lat: number;
    lng: number;
    rumbo: number;
    activo?: boolean;
  }): void {
    this.#puntos.push({ ...punto, activo: punto.activo ?? true });
  }
  /** Para que las pruebas dejen una propuesta en el estado que necesitan. */
  sembrarFila(fila: FilaPropuestaEnMemoria): void {
    this.#filas.set(fila.id, fila);
  }
  /** Para que las pruebas vean lo que queda guardado. */
  filas(): readonly FilaPropuestaEnMemoria[] {
    return [...this.#filas.values()];
  }
  cupos(): readonly { obraId: string; semana: string }[] {
    return [...this.#cupos.values()];
  }
  sembrarCupo(idAnonimoSemana: string, obraId: string, semana: string): void {
    this.#cupos.set(idAnonimoSemana, { obraId, semana });
  }
  marcarAreaRevisar(obraId: string): void {
    for (const f of this.#filas.values())
      if (f.obraId === obraId && f.estado === 'en_revision') f.areaRevisar = true;
  }

  async obraParaProponer(cui: string): Promise<ObraParaProponer | undefined> {
    return this.#vistaObra(this.#obras.find((x) => x.cui === cui));
  }

  async obraParaProponerPorId(id: string): Promise<ObraParaProponer | undefined> {
    return this.#vistaObra(this.#obras.find((x) => x.id === id));
  }

  async descartarReserva(id: string): Promise<void> {
    if (this.#filas.get(id)?.estado === 'reservada') this.#filas.delete(id);
  }

  #vistaObra(o: ObraEnMemoriaPropuestas | undefined): ObraParaProponer | undefined {
    if (!o) return undefined;
    return {
      id: o.id,
      municipalidadId: o.municipalidadId,
      estado: o.estado,
      area: o.area ?? null,
      distanciaMaxM: o.distanciaMaxM ?? 300,
      puntosActivos: this.#puntos.filter((p) => p.obraId === o.id && p.activo).length,
      maximo: o.maximo ?? 12,
    };
  }

  async cupoUsado(idAnonimoSemana: string): Promise<boolean> {
    return this.#cupos.has(idAnonimoSemana);
  }

  async reservar(p: NuevaPropuesta): Promise<PropuestaReservada> {
    const fila: FilaPropuestaEnMemoria = {
      id: crypto.randomUUID(),
      obraId: p.obraId,
      codigoHash: p.codigoHash,
      secretoSubidaHash: p.secretoSubidaHash,
      estado: 'reservada',
      lat: p.lat,
      lng: p.lng,
      rumbo: p.rumbo,
      rumboOrigen: p.rumboOrigen,
      inclinacion: p.inclinacion,
      motivo: p.motivo,
      capturadaEn: p.capturadaEn,
      objeto: p.objeto,
      fotoEstado: 'reservada',
      duplicadoPuntoId: null,
      duplicadoPropuestaId: null,
      areaRevisar: false,
      areaNoCumple: null,
      creadaEn: this.#ahora(),
    };
    this.#filas.set(fila.id, fila);
    return this.#vista(fila);
  }

  #vista(f: FilaPropuestaEnMemoria): PropuestaReservada {
    return {
      id: f.id,
      obraId: f.obraId,
      estado: f.estado,
      secretoSubidaHash: f.secretoSubidaHash,
      lat: f.lat,
      lng: f.lng,
      rumbo: f.rumbo,
      capturadaEn: f.capturadaEn,
      objeto: f.objeto,
    };
  }

  async obtener(id: string): Promise<PropuestaReservada | undefined> {
    const f = this.#filas.get(id);
    return f ? this.#vista(f) : undefined;
  }

  async candidatosDuplicado(obraId: string) {
    const aCandidato = (x: {
      id: string;
      lat: number;
      lng: number;
      rumbo: number;
    }): CandidatoDuplicado => ({
      id: x.id,
      lat: x.lat,
      lng: x.lng,
      rumbo: x.rumbo,
    });
    return {
      puntos: this.#puntos.filter((p) => p.obraId === obraId && p.activo).map(aCandidato),
      propuestas: [...this.#filas.values()]
        .filter((f) => f.obraId === obraId && f.estado === 'en_revision')
        .map(aCandidato),
    };
  }

  async confirmar(
    id: string,
    cupo: { idAnonimoSemana: string; obraId: string; semana: string },
    marcas: readonly MarcaDePropuesta[],
  ): Promise<ResultadoConfirmacionPropuesta> {
    const f = this.#filas.get(id);
    if (!f || f.estado !== 'reservada' || f.obraId !== cupo.obraId) return 'no_vigente';
    if (this.#cupos.has(cupo.idAnonimoSemana)) {
      this.#filas.delete(id);
      return 'cupo_usado';
    }
    f.estado = 'en_revision';
    f.fotoEstado = 'en_cuarentena';
    f.secretoSubidaHash = null;
    this.#cupos.set(cupo.idAnonimoSemana, { obraId: cupo.obraId, semana: cupo.semana });
    for (const m of marcas) {
      const otra = this.#filas.get(m.id);
      if (!otra || otra.obraId !== cupo.obraId || otra.estado !== 'en_revision') continue;
      otra.duplicadoPuntoId = m.marca?.tipo === 'punto' ? m.marca.id : null;
      otra.duplicadoPropuestaId = m.marca?.tipo === 'propuesta' ? m.marca.id : null;
    }
    return 'ok';
  }

  async pendientesRevision() {
    return [...this.#filas.values()].flatMap((f) =>
      f.estado === 'en_revision' && f.fotoEstado === 'en_cuarentena' && f.objeto
        ? [{ id: f.id, objeto: f.objeto }]
        : [],
    );
  }

  async guardarRevision(id: string, objeto: string): Promise<boolean> {
    const f = this.#filas.get(id);
    if (!f || f.fotoEstado !== 'en_cuarentena') return false;
    f.fotoEstado = 'revisada';
    f.objeto = objeto;
    return true;
  }

  async vencerReservas(antesDe: Date): Promise<readonly string[]> {
    const objetos: string[] = [];
    for (const f of [...this.#filas.values()]) {
      if (f.estado === 'reservada' && f.creadaEn.getTime() < antesDe.getTime()) {
        if (f.objeto) objetos.push(f.objeto);
        this.#filas.delete(f.id);
      }
    }
    return objetos;
  }

  async borrarCuposAnteriores(semana: string): Promise<number> {
    let n = 0;
    for (const [id, c] of [...this.#cupos]) {
      if (c.semana < semana) {
        this.#cupos.delete(id);
        n++;
      }
    }
    return n;
  }

  async estadoPorCodigos(
    codigosHash: readonly string[],
  ): Promise<readonly EstadoPropuestaPorCodigo[]> {
    const pedidos = new Set(codigosHash.slice(0, 20));
    return [...this.#filas.values()]
      .filter((f) => pedidos.has(f.codigoHash))
      .map((f) => ({
        codigoHash: f.codigoHash,
        estado: f.estado,
        motivoRechazo: f.motivoRechazo ?? null,
        puntoId: f.puntoId ?? null,
        archivada: (f.archivadaEn ?? null) !== null,
      }));
  }

  async archivarDecididas(antesDe: Date, ahora: Date): Promise<number> {
    let n = 0;
    for (const f of this.#filas.values()) {
      const decidida = ['aprobada', 'ajustada', 'fusionada', 'rechazada'].includes(f.estado);
      if (!decidida || (f.archivadaEn ?? null) !== null) continue;
      if (!f.decididaEn || f.decididaEn.getTime() >= antesDe.getTime()) continue;
      f.archivadaEn = ahora;
      f.motivo = '';
      n++;
    }
    return n;
  }

  async fotosPorVencer(antesDe: Date): Promise<readonly FotoPropuestaVencida[]> {
    return [...this.#filas.values()].flatMap((f) => {
      const obra = this.#obras.find((o) => o.id === f.obraId);
      return f.estado === 'en_revision' &&
        (f.fotoEstado === 'en_cuarentena' || f.fotoEstado === 'revisada') &&
        f.objeto !== null &&
        f.capturadaEn.getTime() < antesDe.getTime() &&
        obra
        ? [{ id: f.id, obraId: f.obraId, municipalidadId: obra.municipalidadId, objeto: f.objeto }]
        : [];
    });
  }

  async marcarFotoVencida(id: string): Promise<void> {
    const f = this.#filas.get(id);
    if (!f) return;
    f.fotoEstado = 'vencida';
    f.objeto = null;
  }

  async areaPorRevisar(): Promise<readonly AreaPorRevisar[]> {
    return [...this.#filas.values()].flatMap((f) => {
      const obra = this.#obras.find((o) => o.id === f.obraId);
      return f.estado === 'en_revision' && f.areaRevisar && obra
        ? [
            {
              id: f.id,
              lat: f.lat,
              lng: f.lng,
              area: obra.area ?? null,
              distanciaMaxM: obra.distanciaMaxM ?? 300,
            },
          ]
        : [];
    });
  }

  async fijarAreaNoCumple(id: string, valor: 'dentro' | 'lejos' | null): Promise<void> {
    const f = this.#filas.get(id);
    if (!f) return;
    f.areaNoCumple = valor;
    f.areaRevisar = false;
  }
}
export * from './memoria-casos.js';

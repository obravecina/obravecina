import {
  esObjetoFotoValido,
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
  type PuntoFoto,
  type RegistroCron,
  type Reloj,
  type DetectorPublicado,
  type RepositorioCapturas,
  type RepositorioDetectores,
  type RepositorioGrupos,
  type RepositorioHuellas,
  type RepositorioOpiniones,
  type RepositorioTemas,
  type RectanguloMapa,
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

  constructor(puntos: readonly PuntoFoto[] = []) {
    this.#porCodigo = new Map(puntos.map((p) => [p.codigo, p]));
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

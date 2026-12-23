import type {
  ActorPanel,
  BorradorCaso,
  CanalOficialCaso,
  CasoPanel,
  CasoPublico,
  CupoCaso,
  EstadoCaso,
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
  RespuestaDeCasoPanel,
  ReaccionCaso,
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

/**
 * Casos y preguntas frecuentes en memoria (006), para pruebas y desarrollo sin nube. Sigue las
 * mismas reglas que las migraciones `…4100` a `…4700`: transiciones de data-model.md, ningún
 * borrador para un caso que requiere persona, y largos del catálogo. Un solo objeto implementa los
 * tres puertos, porque comparten el estado.
 */

const MS_DIA = 86_400_000;

interface RespuestaMem {
  id: string;
  texto: string;
  idioma: 'es' | 'en';
  origen: 'borrador' | 'persona';
  borradorId: string | null;
  aprobadaPor: string;
  aprobadaEn: Date;
  reaccion: ReaccionCaso | null;
}

export interface CasoEnMemoria {
  id: string;
  obraId: string;
  codigoHash: string;
  via: NuevoCaso['via'];
  pregunta: string;
  idioma: NuevoCaso['idioma'];
  marca: NuevoCaso['marca'];
  barrera: NuevoCaso['barrera'];
  requierePersona: boolean;
  estado: EstadoCaso;
  motivoArchivo: MotivoArchivoCaso | null;
  notaInterna: string | null;
  casoAnteriorId: string | null;
  creadoEn: Date;
  ultimaActualizacionEn: Date;
  ultimaRespuestaEn: Date | null;
  cerradoEn: Date | null;
  borrarEn: Date | null;
  respuestas: RespuestaMem[];
  borradores: BorradorCaso[];
}

export interface ObraEnMemoriaCasos {
  readonly id: string;
  readonly municipalidadId: string;
  readonly cui: string;
  readonly nombre: string;
  readonly ficha?: FichaObraCaso | null;
}

export interface OpcionesCasosEnMemoria {
  readonly ahora?: () => Date;
  readonly preguntaMaxCaracteres?: number;
  readonly preguntasPorDia?: number;
  readonly respuestaMaxCaracteres?: number;
  readonly notaMaxCaracteres?: number;
  readonly retencionDias?: number;
  readonly respuestaObjetivoDias?: number;
}

const esSensible = (c: CasoEnMemoria): boolean => c.via !== 'consulta' || c.marca !== null;
const puedeBorrador = (c: CasoEnMemoria): boolean =>
  !c.requierePersona && c.marca === null && c.via === 'consulta';

export class RepositorioCasosEnMemoria
  implements RepositorioCasos, RepositorioCasosPanel, RepositorioPreguntasFrecuentes
{
  readonly #obras = new Map<string, ObraEnMemoriaCasos>();
  readonly #casos = new Map<string, CasoEnMemoria>();
  readonly #frecuentes = new Map<string, PreguntaFrecuentePanel>();
  readonly #canales = new Map<string, CanalOficialCaso & { municipalidadId: string }>();
  readonly #palabras = new Map<
    string,
    PalabraClaveCaso & { municipalidadId: string; retirada: boolean }
  >();
  readonly #cupos = new Map<string, { dia: string; usados: number }>();
  readonly #consumo = new Map<string, number>();
  readonly #ahora: () => Date;
  readonly #o: Required<Omit<OpcionesCasosEnMemoria, 'ahora'>>;
  #n = 0;

  constructor(opciones: OpcionesCasosEnMemoria = {}) {
    this.#ahora = opciones.ahora ?? (() => new Date());
    this.#o = {
      preguntaMaxCaracteres: opciones.preguntaMaxCaracteres ?? 500,
      preguntasPorDia: opciones.preguntasPorDia ?? 3,
      respuestaMaxCaracteres: opciones.respuestaMaxCaracteres ?? 1000,
      notaMaxCaracteres: opciones.notaMaxCaracteres ?? 280,
      retencionDias: opciones.retencionDias ?? 90,
      respuestaObjetivoDias: opciones.respuestaObjetivoDias ?? 3,
    };
  }

  #id(): string {
    this.#n += 1;
    return `00000000-0000-4000-8000-${String(this.#n).padStart(12, '0')}`;
  }

  // --- Siembra para pruebas ---------------------------------------------------------------
  sembrarObra(obra: ObraEnMemoriaCasos): void {
    this.#obras.set(obra.id, obra);
  }
  sembrarCanal(municipalidadId: string, canal: Omit<CanalOficialCaso, 'id'>): CanalOficialCaso {
    const c = { ...canal, id: this.#id(), municipalidadId };
    this.#canales.set(c.id, c);
    return c;
  }
  sembrarCaso(
    caso: Partial<CasoEnMemoria> & Pick<CasoEnMemoria, 'obraId' | 'codigoHash'>,
  ): CasoEnMemoria {
    const ahora = this.#ahora();
    const c: CasoEnMemoria = {
      id: this.#id(),
      via: 'consulta',
      pregunta: 'Pregunta de demostración',
      idioma: 'es',
      marca: null,
      barrera: null,
      requierePersona: false,
      estado: 'abierto',
      motivoArchivo: null,
      notaInterna: null,
      casoAnteriorId: null,
      creadoEn: ahora,
      ultimaActualizacionEn: ahora,
      ultimaRespuestaEn: null,
      cerradoEn: null,
      borrarEn: null,
      respuestas: [],
      borradores: [],
      ...caso,
    };
    this.#casos.set(c.id, c);
    return c;
  }
  caso(id: string): CasoEnMemoria | undefined {
    return this.#casos.get(id);
  }
  casoPorHash(hash: string): CasoEnMemoria | undefined {
    return [...this.#casos.values()].find((c) => c.codigoHash === hash);
  }
  totalCasos(): number {
    return this.#casos.size;
  }

  // --- RepositorioCasos --------------------------------------------------------------------
  async obraParaCaso(cui: string): Promise<ObraParaCaso | undefined> {
    const obra = [...this.#obras.values()].find((o) => o.cui === cui);
    if (!obra) return undefined;
    return {
      id: obra.id,
      municipalidadId: obra.municipalidadId,
      cui: obra.cui,
      nombre: obra.nombre,
      ficha: obra.ficha ?? null,
      canales: await this.canales(obra.municipalidadId),
      palabrasClave: await this.palabrasClave(obra.municipalidadId),
      preguntaMaxCaracteres: this.#o.preguntaMaxCaracteres,
      preguntasPorDia: this.#o.preguntasPorDia,
    };
  }

  async canalesActivos(municipalidadId: string): Promise<readonly CanalOficialCaso[]> {
    return (await this.canales(municipalidadId)).filter((c) => c.activo);
  }

  async tomarCupo(cupo: CupoCaso): Promise<boolean> {
    const actual = this.#cupos.get(cupo.idAnonimoDia);
    if (!actual) {
      if (cupo.maximo < 1) return false;
      this.#cupos.set(cupo.idAnonimoDia, { dia: cupo.dia, usados: 1 });
      return true;
    }
    if (actual.usados >= cupo.maximo) return false;
    actual.usados += 1;
    return true;
  }

  async crear(n: NuevoCaso): Promise<ResultadoCreacionCaso> {
    if (n.pregunta.length < 1 || n.pregunta.length > this.#o.preguntaMaxCaracteres) {
      throw new Error('pregunta fuera del largo permitido');
    }
    if ((n.marca !== null || n.via !== 'consulta') && (!n.requierePersona || n.barrera === null)) {
      throw new Error('un caso con marca o vía sensible requiere persona y barrera');
    }
    if (this.casoPorHash(n.codigoHash)) throw new Error('código repetido');
    const anterior = n.casoAnteriorHash ? this.casoPorHash(n.casoAnteriorHash) : undefined;
    const vinculable =
      anterior && (anterior.estado === 'cerrado' || anterior.estado === 'archivado');
    const c = this.sembrarCaso({
      obraId: n.obraId,
      codigoHash: n.codigoHash,
      via: n.via,
      pregunta: n.pregunta,
      idioma: n.idioma,
      marca: n.marca,
      barrera: n.barrera,
      requierePersona: n.requierePersona,
      estado: n.estado ?? 'abierto',
      casoAnteriorId: vinculable ? anterior.id : null,
    });
    return { resultado: 'ok', id: c.id };
  }

  async estadoPorCodigos(codigosHash: readonly string[]): Promise<readonly CasoPublico[]> {
    const salida: CasoPublico[] = [];
    for (const hash of codigosHash.slice(0, 20)) {
      const c = this.casoPorHash(hash);
      if (!c) continue;
      const obra = this.#obras.get(c.obraId);
      const r = c.respuestas.at(-1);
      salida.push({
        codigoHash: c.codigoHash,
        pregunta: c.pregunta,
        estado: c.estado,
        idioma: c.idioma,
        ultimaActualizacionEn: c.ultimaActualizacionEn,
        requierePersona: c.requierePersona,
        obraCui: obra?.cui ?? '',
        municipalidadId: obra?.municipalidadId ?? '',
        respuesta: r
          ? {
              id: r.id,
              texto: r.texto,
              idioma: r.idioma,
              aprobadaEn: r.aprobadaEn,
              reaccion: r.reaccion,
            }
          : null,
      });
    }
    return salida;
  }

  async reaccionar(
    codigoHash: string,
    respuestaId: string,
    reaccion: ReaccionCaso,
  ): Promise<ResultadoReaccionCaso> {
    const c = this.casoPorHash(codigoHash);
    const r = c?.respuestas.find((x) => x.id === respuestaId);
    if (!c || !r || c.respuestas.at(-1) !== r || c.estado !== 'respondido') return 'no_encontrado';
    if (r.reaccion !== null) return 'ya_reaccionada';
    r.reaccion = reaccion;
    if (reaccion === 'me_sirvio') this.#cerrar(c, 'cerrado');
    else {
      c.estado = 'atencion_personal';
      c.requierePersona = true;
      c.ultimaActualizacionEn = this.#ahora();
    }
    return 'ok';
  }

  #cerrar(c: CasoEnMemoria, estado: 'cerrado' | 'archivado'): void {
    const ahora = this.#ahora();
    c.estado = estado;
    c.ultimaActualizacionEn = ahora;
    c.cerradoEn = ahora;
    c.borrarEn = new Date(ahora.getTime() + this.#o.retencionDias * MS_DIA);
  }

  async sumarConsumoIa(municipalidadId: string, mes: string, usd: number): Promise<number> {
    const clave = `${municipalidadId}|${mes}`;
    const total = (this.#consumo.get(clave) ?? 0) + usd;
    this.#consumo.set(clave, total);
    return total;
  }
  async consumoIaMes(municipalidadId: string, mes: string): Promise<number> {
    return this.#consumo.get(`${municipalidadId}|${mes}`) ?? 0;
  }

  async cerrarSinReaccion(antesDe: Date): Promise<number> {
    let n = 0;
    for (const c of this.#casos.values()) {
      const r = c.respuestas.at(-1);
      if (
        c.estado === 'respondido' &&
        r?.reaccion === null &&
        c.ultimaRespuestaEn !== null &&
        c.ultimaRespuestaEn < antesDe
      ) {
        this.#cerrar(c, 'cerrado');
        n += 1;
      }
    }
    return n;
  }

  async borrarVencidos(ahora: Date): Promise<number> {
    const vencidos = [...this.#casos.values()].filter(
      (c) => c.borrarEn !== null && c.borrarEn < ahora,
    );
    for (const v of vencidos) {
      this.#casos.delete(v.id);
      for (const c of this.#casos.values()) if (c.casoAnteriorId === v.id) c.casoAnteriorId = null;
    }
    return vencidos.length;
  }

  async borrarCuposAnteriores(dia: string): Promise<number> {
    let n = 0;
    for (const [k, v] of this.#cupos) {
      if (v.dia < dia) {
        this.#cupos.delete(k);
        n += 1;
      }
    }
    return n;
  }

  // --- RepositorioCasosPanel ----------------------------------------------------------------
  #aPanel(c: CasoEnMemoria): CasoPanel {
    const obra = this.#obras.get(c.obraId);
    const ahora = this.#ahora().getTime();
    const abierto =
      c.estado === 'abierto' || c.estado === 'en_revision' || c.estado === 'atencion_personal';
    const vencido =
      abierto && c.creadoEn.getTime() < ahora - this.#o.respuestaObjetivoDias * MS_DIA;
    const prioridad: CasoPanel['prioridad'] =
      c.estado === 'cerrado' || c.estado === 'archivado'
        ? 5
        : c.via === 'emergencia'
          ? 1
          : c.via === 'denuncia' || c.marca === 'sensible'
            ? 2
            : c.marca === 'peligro'
              ? 3
              : vencido
                ? 4
                : 5;
    return {
      id: c.id,
      obraId: c.obraId,
      municipalidadId: obra?.municipalidadId ?? '',
      obraCui: obra?.cui ?? '',
      obraNombre: obra?.nombre ?? '',
      via: c.via,
      pregunta: c.pregunta,
      idioma: c.idioma,
      marca: c.marca,
      barrera: c.barrera,
      requierePersona: c.requierePersona,
      estado: c.estado,
      motivoArchivo: c.motivoArchivo,
      notaInterna: c.notaInterna,
      creadoEn: c.creadoEn,
      ultimaActualizacionEn: c.ultimaActualizacionEn,
      ultimaRespuestaEn: c.ultimaRespuestaEn,
      vencido,
      venceEn: abierto
        ? new Date(c.creadoEn.getTime() + this.#o.respuestaObjetivoDias * MS_DIA)
        : null,
      tieneFicha: Boolean(obra?.ficha),
      prioridad,
      ultimoBorrador: c.borradores.at(-1)?.texto ?? null,
      ultimaRespuesta: c.respuestas.at(-1)?.texto ?? null,
    };
  }

  #visible(c: CasoEnMemoria, municipalidadId: string, sensibles: boolean): boolean {
    return (
      this.#obras.get(c.obraId)?.municipalidadId === municipalidadId &&
      (sensibles || !esSensible(c))
    );
  }

  async cola(
    municipalidadId: string,
    obraId: string,
    sensibles: boolean,
  ): Promise<readonly CasoPanel[]> {
    return [...this.#casos.values()]
      .filter((c) => c.obraId === obraId && this.#visible(c, municipalidadId, sensibles))
      .map((c) => this.#aPanel(c))
      .sort((a, b) => a.prioridad - b.prioridad || a.creadoEn.getTime() - b.creadoEn.getTime());
  }

  async totales(municipalidadId: string, obraId: string): Promise<readonly TotalCasos[]> {
    const cuentas = new Map<string, TotalCasos>();
    for (const c of this.#casos.values()) {
      if (c.obraId !== obraId || !this.#visible(c, municipalidadId, true)) continue;
      const k = [c.via, c.barrera, c.marca, c.estado].join('|');
      const previo = cuentas.get(k);
      cuentas.set(k, {
        obraId,
        via: c.via,
        barrera: c.barrera,
        marca: c.marca,
        estado: c.estado,
        total: (previo?.total ?? 0) + 1,
      });
    }
    return [...cuentas.values()];
  }

  async detalle(
    municipalidadId: string,
    casoId: string,
    sensibles: boolean,
  ): Promise<CasoPanel | null> {
    const c = this.#casos.get(casoId);
    return c && this.#visible(c, municipalidadId, sensibles) ? this.#aPanel(c) : null;
  }

  async fichaDeObra(obraId: string): Promise<FichaObraCaso | null> {
    return this.#obras.get(obraId)?.ficha ?? null;
  }

  async frecuentesDeObra(obraId: string): Promise<readonly PreguntaFrecuentePanel[]> {
    return [...this.#frecuentes.values()].filter(
      (f) => f.obraId === obraId && f.estado === 'publicada',
    );
  }

  async borradorVigente(casoId: string): Promise<BorradorCaso | null> {
    return this.#casos.get(casoId)?.borradores.at(-1) ?? null;
  }

  async respuestasDeCaso(casoId: string): Promise<readonly RespuestaDeCasoPanel[]> {
    return (this.#casos.get(casoId)?.respuestas ?? []).map((r) => ({
      id: r.id,
      texto: r.texto,
      idioma: r.idioma,
      origen: r.origen,
      aprobadaPor: r.aprobadaPor,
      aprobadaEn: r.aprobadaEn,
      reaccion: r.reaccion,
    }));
  }

  async guardarBorrador(
    casoId: string,
    b: NuevoBorradorCaso,
  ): Promise<BorradorCaso | 'no_permitido'> {
    const c = this.#casos.get(casoId);
    if (!c || !puedeBorrador(c)) return 'no_permitido';
    const borrador: BorradorCaso = { ...b, id: this.#id(), casoId, creadoEn: this.#ahora() };
    c.borradores.push(borrador);
    if (c.estado === 'abierto') {
      c.estado = 'en_revision';
      c.ultimaActualizacionEn = this.#ahora();
    }
    return borrador;
  }

  async responder(
    _actor: ActorPanel,
    casoId: string,
    r: NuevaRespuestaCaso,
  ): Promise<ResultadoRespuestaCaso> {
    const c = this.#casos.get(casoId);
    if (!c) return 'no_encontrado';
    if (!['abierto', 'en_revision', 'atencion_personal'].includes(c.estado))
      return 'estado_invalido';
    if (r.texto.length < 1 || r.texto.length > this.#o.respuestaMaxCaracteres)
      return 'no_permitido';
    if (r.origen === 'borrador' && (c.requierePersona || !r.borradorId)) return 'no_permitido';
    if (r.origen === 'persona' && r.borradorId) return 'no_permitido';
    const ahora = this.#ahora();
    c.respuestas.push({
      id: this.#id(),
      texto: r.texto,
      idioma: r.idioma,
      origen: r.origen,
      borradorId: r.borradorId,
      aprobadaPor: _actor.funcionarioId,
      aprobadaEn: ahora,
      reaccion: null,
    });
    c.estado = 'respondido';
    c.ultimaRespuestaEn = ahora;
    c.ultimaActualizacionEn = ahora;
    return 'ok';
  }

  async archivar(
    _actor: ActorPanel,
    casoId: string,
    motivo: MotivoArchivoCaso,
    notaInterna: string | null,
  ): Promise<ResultadoArchivoCaso> {
    const c = this.#casos.get(casoId);
    if (!c) return 'no_encontrado';
    if (!['abierto', 'en_revision', 'atencion_personal'].includes(c.estado))
      return 'estado_invalido';
    if (notaInterna !== null && notaInterna.length > this.#o.notaMaxCaracteres) {
      throw new Error('nota interna demasiado larga');
    }
    c.motivoArchivo = motivo;
    c.notaInterna = notaInterna;
    this.#cerrar(c, 'archivado');
    return 'ok';
  }

  async canales(municipalidadId: string): Promise<readonly CanalOficialCaso[]> {
    return [...this.#canales.values()]
      .filter((c) => c.municipalidadId === municipalidadId)
      .sort((a, b) => a.orden - b.orden)
      .map((c) => this.#sinMunicipalidad(c));
  }

  async guardarCanal(
    _actor: ActorPanel,
    municipalidadId: string,
    canal: NuevoCanalCaso,
    id?: string,
  ): Promise<CanalOficialCaso | null> {
    if (canal.telefono === null && canal.enlace === null)
      throw new Error('falta teléfono o enlace');
    if (canal.enlace !== null && !canal.enlace.startsWith('https://'))
      throw new Error('solo https');
    if (id !== undefined && this.#canales.get(id)?.municipalidadId !== municipalidadId) return null;
    const nuevo = { ...canal, id: id ?? this.#id(), municipalidadId };
    this.#canales.set(nuevo.id, nuevo);
    return this.#sinMunicipalidad(nuevo);
  }

  #sinMunicipalidad(c: CanalOficialCaso & { municipalidadId: string }): CanalOficialCaso {
    return {
      id: c.id,
      tipo: c.tipo,
      tema: c.tema,
      nombreEs: c.nombreEs,
      nombreEn: c.nombreEn,
      telefono: c.telefono,
      enlace: c.enlace,
      orden: c.orden,
      activo: c.activo,
    };
  }

  async palabrasClave(municipalidadId: string): Promise<readonly PalabraClaveCaso[]> {
    return [...this.#palabras.values()]
      .filter((p) => p.municipalidadId === municipalidadId && !p.retirada)
      .map(({ id, termino, idioma, tipo }) => ({ id, termino, idioma, tipo }));
  }

  async agregarPalabraClave(
    _actor: ActorPanel,
    municipalidadId: string,
    p: Omit<PalabraClaveCaso, 'id'>,
  ): Promise<PalabraClaveCaso> {
    if (p.termino.length < 2 || p.termino.length > 60) throw new Error('término fuera de largo');
    const nueva = { ...p, id: this.#id(), municipalidadId, retirada: false };
    this.#palabras.set(nueva.id, nueva);
    return { id: nueva.id, termino: p.termino, idioma: p.idioma, tipo: p.tipo };
  }

  async retirarPalabraClave(
    _actor: ActorPanel,
    municipalidadId: string,
    id: string,
  ): Promise<boolean> {
    const p = this.#palabras.get(id);
    if (!p || p.municipalidadId !== municipalidadId || p.retirada) return false;
    p.retirada = true;
    return true;
  }

  // --- RepositorioPreguntasFrecuentes ---------------------------------------------------------
  async publicadas(obraCui: string): Promise<readonly PreguntaFrecuentePublica[]> {
    const obra = [...this.#obras.values()].find((o) => o.cui === obraCui);
    if (!obra) return [];
    return [...this.#frecuentes.values()]
      .filter((f) => f.obraId === obra.id && f.estado === 'publicada')
      .map((f) => ({
        id: f.id,
        preguntaEs: f.preguntaEs,
        respuestaEs: f.respuestaEs,
        preguntaEn: f.textoEnEstado === 'aprobada' ? f.preguntaEn : null,
        respuestaEn: f.textoEnEstado === 'aprobada' ? f.respuestaEn : null,
      }));
  }

  async delPanel(
    municipalidadId: string,
    obraId: string,
  ): Promise<readonly PreguntaFrecuentePanel[]> {
    if (this.#obras.get(obraId)?.municipalidadId !== municipalidadId) return [];
    return [...this.#frecuentes.values()].filter((f) => f.obraId === obraId);
  }

  async porId(municipalidadId: string, id: string): Promise<PreguntaFrecuentePanel | null> {
    const f = this.#frecuentes.get(id);
    return f && this.#obras.get(f.obraId)?.municipalidadId === municipalidadId ? f : null;
  }

  async publicarDesdeCaso(
    _actor: ActorPanel,
    casoId: string,
    preguntaEs: string,
    respuestaEs: string,
  ): Promise<ResultadoPublicacionFrecuente> {
    const c = this.#casos.get(casoId);
    if (!c) return 'no_encontrado';
    if (
      esSensible(c) ||
      c.requierePersona ||
      c.estado === 'archivado' ||
      c.respuestas.length === 0
    ) {
      return 'no_permitido';
    }
    // Nada del caso se guarda: ni su id ni su código (FR-024).
    const f: PreguntaFrecuentePanel = {
      id: this.#id(),
      obraId: c.obraId,
      preguntaEs,
      respuestaEs,
      preguntaEn: null,
      respuestaEn: null,
      textoEnEstado: 'ausente',
      textoEnAprobadoPor: null,
      estado: 'publicada',
      publicadaEn: this.#ahora(),
    };
    this.#frecuentes.set(f.id, f);
    return f;
  }

  async guardarTextoEn(
    actor: ActorPanel,
    municipalidadId: string,
    id: string,
    texto: { readonly preguntaEn: string; readonly respuestaEn: string },
    estado: 'propuesta' | 'aprobada',
  ): Promise<PreguntaFrecuentePanel | null> {
    const f = this.#frecuentes.get(id);
    if (!f || this.#obras.get(f.obraId)?.municipalidadId !== municipalidadId) return null;
    const nueva: PreguntaFrecuentePanel = {
      ...f,
      ...texto,
      textoEnEstado: estado,
      textoEnAprobadoPor: estado === 'aprobada' ? actor.funcionarioId : null,
    };
    this.#frecuentes.set(id, nueva);
    return nueva;
  }

  async retirar(_actor: ActorPanel, municipalidadId: string, id: string): Promise<boolean> {
    const f = this.#frecuentes.get(id);
    if (
      !f ||
      f.estado === 'retirada' ||
      this.#obras.get(f.obraId)?.municipalidadId !== municipalidadId
    ) {
      return false;
    }
    this.#frecuentes.set(id, { ...f, estado: 'retirada' });
    return true;
  }
}

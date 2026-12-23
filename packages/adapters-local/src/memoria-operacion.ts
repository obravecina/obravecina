import {
  NIVELES_RESOLUCION,
  catalogo,
  indiceMasBajoPermitido,
  numeroVigente,
  objetoReducido,
  objetosDeCaptura,
  parametro,
  resolverParametro,
  validarRangoAbajo,
  validarValor,
  venceEn,
  type NivelConfigurable,
  type NivelResolucion,
  type ValoresPorNivel,
} from '@obravecina/domain';
import type {
  DatosMapa,
  EstadoMapa,
  EstadoObra,
  ActorOperacion,
  AfectadaPorEstrechamiento,
  AlmacenFotos,
  AmbitoConfiguracion,
  AvisoOperador,
  CapturaVencida,
  EntradaAuditoria,
  EntradaAuditoriaInstalacion,
  EntradaAuditoriaInstalacionNueva,
  EntradaAuditoriaNueva,
  FichaMunicipalidad,
  FiltrosAuditoriaInstalacion,
  MunicipalidadOperacion,
  NivelConfiguracion,
  NuevaAdministradora,
  NuevaMunicipalidad,
  NuevoOperador,
  OperadorPanel,
  PaginaAuditoriaInstalacion,
  ParametroResueltoPanel,
  PlazoConservacion,
  RepositorioConfiguracion,
  RepositorioConservacion,
  RepositorioOperacion,
  RepositorioReducidas,
  ResultadoAltaOperador,
  ResultadoBajaOperador,
  ResultadoCrearMunicipalidad,
  ResultadoFijar,
  ResultadoMarcaDemostracion,
  ResultadoPrimeraAdministradora,
} from '@obravecina/ports';
import type { SiembraConservacion, SiembraOperacion } from './operacion.contrato.js';

/**
 * Repositorios de 009 en memoria (T045), para las pruebas y el desarrollo sin nube. Una sola clase
 * comparte el estado de los tres puertos, como la base comparte las tablas: operadores,
 * municipalidades, valores de configuración y capturas. Sigue la semántica de la base:
 * disparadores de último operador y de conjuntos disjuntos, validación de cada escritura contra
 * el nivel de arriba (D-140), versión por valor y plazos de conservación del dominio (D-143).
 */

const NIVEL_A_INDICE = new Map<NivelResolucion, number>(
  NIVELES_RESOLUCION.map((n, i) => [n, i] as const),
);
const ANIOS_AUDITORIA = 'auditoria.conservacion_anios';

interface FilaOperador {
  id: string;
  correo: string;
  nombre: string;
  estado: 'invitado' | 'activo' | 'de_baja';
  factorConfirmadoEn: Date | null;
  invitadoPor: string | null;
  creadoEn: Date;
  bajaEn: Date | null;
}

interface FilaAdministradora {
  id: string;
  municipalidadId: string;
  nombre: string;
  correo: string;
  estado: 'invitado' | 'activo' | 'de_baja';
}

interface FilaValor {
  nivel: NivelConfiguracion;
  municipalidadId: string | null;
  obraId: string | null;
  puntoId: string | null;
  clave: string;
  valor: number | string;
  rangoAbajo: { min: number; max: number } | null;
  version: string;
}

interface FilaCaptura {
  id: string;
  puntoId: string;
  estado: 'en_cuarentena' | 'aprobada';
  enviadaEn: Date;
  objeto: string;
}

interface FilaObra {
  municipalidadId: string;
  estado: 'activa' | 'terminada';
  terminadaEn: Date | null;
}

export interface OpcionesMemoriaOperacion {
  readonly almacen: AlmacenFotos;
  readonly reducidas: RepositorioReducidas;
  /** Países con perfil (`paises`). Por defecto, solo Perú. */
  readonly paises?: readonly string[];
}

export class MemoriaOperacion
  implements RepositorioOperacion, RepositorioConfiguracion, RepositorioConservacion
{
  readonly #operadores = new Map<string, FilaOperador>();
  readonly #avisos: (AvisoOperador & { id: string })[] = [];
  readonly #mapas = new Map<string, EstadoMapa>();
  readonly #areas: { id: string; estado: EstadoObra; area: unknown }[] = [];
  readonly #municipalidades = new Map<string, MunicipalidadOperacion>();
  readonly #administradoras = new Map<string, FilaAdministradora>();
  readonly #auditoriaInstalacion: EntradaAuditoriaInstalacion[] = [];
  readonly #auditoriaMunicipal: EntradaAuditoria[] = [];
  readonly #valores = new Map<string, FilaValor>();
  readonly #obras = new Map<string, FilaObra>();
  readonly #puntos = new Map<string, string>();
  readonly #capturas = new Map<string, FilaCaptura>();
  readonly #almacen: AlmacenFotos;
  readonly #reducidas: RepositorioReducidas;
  readonly #paises: readonly string[];
  #version = 0;
  /** Los borrados por plazo que se registraron (para las pruebas). */
  readonly borrados: {
    obraId: string;
    plazo: PlazoConservacion;
    cantidad: number;
    ejecutadoEn: Date;
  }[] = [];

  constructor(opciones: OpcionesMemoriaOperacion) {
    this.#almacen = opciones.almacen;
    this.#reducidas = opciones.reducidas;
    this.#paises = opciones.paises ?? ['pe'];
  }

  // --- Operadores ---

  async listarOperadores(): Promise<readonly OperadorPanel[]> {
    return [...this.#operadores.values()]
      .sort((a, b) => a.creadoEn.getTime() - b.creadoEn.getTime())
      .map((o) => ({ ...o }));
  }

  async operador(id: string): Promise<OperadorPanel | undefined> {
    const o = this.#operadores.get(id);
    return o && { ...o };
  }

  async crearOperador(nuevo: NuevoOperador): Promise<ResultadoAltaOperador> {
    if (this.#administradoras.has(nuevo.id)) return 'es_funcionaria';
    if (this.#operadores.has(nuevo.id)) return 'id_repetido';
    const correo = nuevo.correo.toLowerCase();
    for (const o of this.#operadores.values()) {
      if (o.correo.toLowerCase() === correo) return 'correo_repetido';
    }
    this.#operadores.set(nuevo.id, {
      id: nuevo.id,
      correo: nuevo.correo,
      nombre: nuevo.nombre,
      estado: 'invitado',
      factorConfirmadoEn: null,
      invitadoPor: nuevo.invitadoPor,
      creadoEn: nuevo.creadoEn,
      bajaEn: null,
    });
    return 'ok';
  }

  async activarOperador(id: string): Promise<boolean> {
    const o = this.#operadores.get(id);
    if (!o || o.estado !== 'invitado') return false;
    o.estado = 'activo';
    return true;
  }

  async confirmarFactor(id: string, en: Date | null): Promise<boolean> {
    const o = this.#operadores.get(id);
    if (!o) return false;
    // Como `operadores_invitado_sin_factor`: un invitado no tiene el factor confirmado.
    if (en !== null && o.estado === 'invitado') return false;
    o.factorConfirmadoEn = en;
    return true;
  }

  async darDeBajaOperador(id: string, ahora: Date): Promise<ResultadoBajaOperador> {
    const o = this.#operadores.get(id);
    if (!o) return 'no_encontrado';
    if (o.estado === 'de_baja') return 'ya_de_baja';
    if (o.estado === 'activo') {
      const otros = [...this.#operadores.values()].filter(
        (x) => x.estado === 'activo' && x.id !== id,
      );
      if (otros.length === 0) return 'ultimo_operador';
    }
    o.estado = 'de_baja';
    o.bajaEn = ahora;
    return 'ok';
  }

  // --- Avisos ---

  async avisarAltaOperador(operadorNuevoId: string, ahora: Date): Promise<number> {
    const nuevo = this.#operadores.get(operadorNuevoId);
    if (!nuevo) return 0;
    let creados = 0;
    for (const o of this.#operadores.values()) {
      if (o.estado !== 'activo' || o.id === operadorNuevoId) continue;
      this.#avisos.push({
        id: crypto.randomUUID(),
        destinatarioId: o.id,
        operadorNuevoId,
        operadorNuevoNombre: nuevo.nombre,
        creadoEn: ahora,
        vistoEn: null,
      });
      creados += 1;
    }
    return creados;
  }

  async avisosPendientes(operadorId: string): Promise<readonly AvisoOperador[]> {
    return this.#avisos
      .filter((a) => a.destinatarioId === operadorId && a.vistoEn === null)
      .map((a) => ({ ...a }));
  }

  async marcarAvisoVisto(operadorId: string, avisoId: string, ahora: Date): Promise<boolean> {
    const i = this.#avisos.findIndex((a) => a.id === avisoId && a.destinatarioId === operadorId);
    const aviso = this.#avisos[i];
    if (!aviso || aviso.vistoEn !== null) return false;
    this.#avisos[i] = { ...aviso, vistoEn: ahora };
    return true;
  }

  // --- Municipalidades y administradoras ---

  async crearMunicipalidad(
    datos: NuevaMunicipalidad,
    operador: { readonly id: string; readonly nombre: string },
    ahora: Date,
  ): Promise<ResultadoCrearMunicipalidad> {
    if (!this.#paises.includes(datos.pais)) return { tipo: 'pais_desconocido' };
    if (datos.demostracion && [...this.#municipalidades.values()].some((m) => m.esDemostracion)) {
      return { tipo: 'demostracion_existente' };
    }
    const municipalidad: MunicipalidadOperacion = {
      id: crypto.randomUUID(),
      nombre: datos.nombre,
      pais: datos.pais,
      esDemostracion: datos.demostracion,
    };
    this.#municipalidades.set(municipalidad.id, municipalidad);
    const detalle = { nombre: datos.nombre, pais: datos.pais, demostracion: datos.demostracion };
    const anonimizarEn = this.#fechaDeAnonimizar(ahora);
    await this.agregarAuditoriaInstalacion({
      operadorId: operador.id,
      operadorNombre: operador.nombre,
      accion: 'municipalidad.creada',
      municipalidadId: municipalidad.id,
      objetivoTipo: 'municipalidad',
      objetivoId: municipalidad.id,
      detalle,
      creadaEn: ahora,
      anonimizarEn,
    });
    await this.auditarMunicipal({
      municipalidad_id: municipalidad.id,
      persona_id: operador.id,
      persona_nombre: operador.nombre,
      accion: 'municipalidad.creada',
      elemento_tipo: 'municipalidad',
      elemento_id: municipalidad.id,
      detalle,
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn.toISOString(),
    });
    return { tipo: 'creada', municipalidad: { ...municipalidad } };
  }

  #fechaDeAnonimizar(desde: Date): Date {
    const anios = numeroVigente(ANIOS_AUDITORIA);
    const fecha = new Date(desde);
    fecha.setUTCFullYear(fecha.getUTCFullYear() + anios);
    return fecha;
  }

  async mapaMunicipalidad(id: string) {
    if (!this.#municipalidades.has(id)) return undefined;
    return this.#mapas.get(id) ?? { mapa: null, version: 0 };
  }

  async vincularMapa(id: string, datos: DatosMapa) {
    if (!this.#municipalidades.has(id)) return undefined;
    const version = (this.#mapas.get(id)?.version ?? 0) + 1;
    this.#mapas.set(id, { mapa: datos, version });
    return { ...datos, version };
  }

  async quitarMapa(id: string) {
    if (!this.#municipalidades.has(id)) return false;
    this.#mapas.set(id, { mapa: null, version: (this.#mapas.get(id)?.version ?? 0) + 1 });
    return true;
  }

  async zonasMapa() {
    return [...this.#municipalidades.values()].flatMap(({ id, nombre }) => {
      const actual = this.#mapas.get(id);
      return actual?.mapa
        ? [{ municipalidadId: id, nombre, ...actual.mapa, version: actual.version }]
        : [];
    });
  }

  async areasDeObras(id: string) {
    return this.#areas
      .filter((o) => o.id === id && o.estado !== 'inactiva' && o.area != null)
      .map((o) => o.area);
  }

  async listarMunicipalidades(): Promise<readonly MunicipalidadOperacion[]> {
    return [...this.#municipalidades.values()].map((m) => ({ ...m }));
  }

  async fichaMunicipalidad(id: string): Promise<FichaMunicipalidad | undefined> {
    const m = this.#municipalidades.get(id);
    if (!m) return undefined;
    const administradoras = [...this.#administradoras.values()]
      .filter((a) => a.municipalidadId === id)
      .map((a) => ({ ...a }));
    return { ...m, administradoras };
  }

  async cambiarMarcaDemostracion(
    municipalidadId: string,
    esDemostracion: boolean,
  ): Promise<ResultadoMarcaDemostracion> {
    const m = this.#municipalidades.get(municipalidadId);
    if (!m) return 'no_encontrada';
    return m.esDemostracion === esDemostracion ? 'sin_cambio' : 'rechazada';
  }

  async crearPrimeraAdministradora(
    municipalidadId: string,
    datos: NuevaAdministradora,
  ): Promise<ResultadoPrimeraAdministradora> {
    if (!this.#municipalidades.has(municipalidadId)) return 'municipalidad_no_encontrada';
    const correo = datos.correo.toLowerCase();
    for (const o of this.#operadores.values()) {
      if (o.id === datos.id || o.correo.toLowerCase() === correo) return 'correo_de_operador';
    }
    if ((await this.contarAdministradorasActivas(municipalidadId)) > 0) {
      return 'ya_tiene_administradora';
    }
    this.#administradoras.set(datos.id, {
      id: datos.id,
      municipalidadId,
      nombre: datos.nombre,
      correo: datos.correo,
      estado: 'invitado',
    });
    return 'ok';
  }

  async contarAdministradorasActivas(municipalidadId: string): Promise<number> {
    return [...this.#administradoras.values()].filter(
      (a) => a.municipalidadId === municipalidadId && a.estado === 'activo',
    ).length;
  }

  // --- Auditoría ---

  async agregarAuditoriaInstalacion(entrada: EntradaAuditoriaInstalacionNueva): Promise<void> {
    this.#auditoriaInstalacion.push({
      ...entrada,
      id: crypto.randomUUID(),
      municipalidadId: entrada.municipalidadId ?? null,
      motivo: entrada.motivo ?? null,
      canalVerificacion: entrada.canalVerificacion ?? null,
      detalle: entrada.detalle ?? {},
    });
  }

  async paginaAuditoriaInstalacion(
    filtros: FiltrosAuditoriaInstalacion,
    cursor: string | null,
    limite: number,
  ): Promise<PaginaAuditoriaInstalacion> {
    const todas = this.#auditoriaInstalacion
      .map((e, orden) => ({ e, orden }))
      .filter(
        ({ e }) =>
          (filtros.accion === undefined || e.accion === filtros.accion) &&
          (filtros.municipalidadId === undefined || e.municipalidadId === filtros.municipalidadId),
      )
      .sort((a, b) => b.e.creadaEn.getTime() - a.e.creadaEn.getTime() || b.orden - a.orden);
    const desde = cursor === null ? 0 : Number(cursor);
    const pagina = todas.slice(desde, desde + limite).map(({ e }) => e);
    const siguiente = desde + limite < todas.length ? String(desde + limite) : null;
    return { entradas: pagina, siguiente };
  }

  async auditoriaMunicipalPropia(
    operadorId: string,
    municipalidadId: string,
  ): Promise<readonly EntradaAuditoria[]> {
    return this.#auditoriaMunicipal.filter(
      (e) => e.personaId === operadorId && this.#municipalidadDe(e) === municipalidadId,
    );
  }

  readonly #municipalidadDeEntrada = new WeakMap<EntradaAuditoria, string>();
  #municipalidadDe(e: EntradaAuditoria): string | undefined {
    return this.#municipalidadDeEntrada.get(e);
  }

  async auditarMunicipal(entrada: EntradaAuditoriaNueva): Promise<void> {
    const e: EntradaAuditoria = {
      id: crypto.randomUUID(),
      personaId: entrada.persona_id,
      personaNombre: entrada.persona_nombre,
      accion: entrada.accion,
      elementoTipo: entrada.elemento_tipo,
      elementoId: entrada.elemento_id,
      motivo: entrada.motivo ?? null,
      notaInterna: entrada.nota_interna ?? null,
      creadaEn: new Date(entrada.creada_en),
    };
    this.#municipalidadDeEntrada.set(e, entrada.municipalidad_id);
    this.#auditoriaMunicipal.push(e);
  }

  // --- Configuración ---

  #clave(nivel: NivelConfiguracion, ambito: AmbitoConfiguracion, clave: string): string {
    const id =
      nivel === 'instalacion'
        ? ''
        : nivel === 'municipalidad'
          ? ambito.municipalidadId
          : nivel === 'obra'
            ? ambito.obraId
            : ambito.puntoId;
    return `${nivel}|${id ?? ''}|${clave}`;
  }

  /** Completa el ámbito: la obra de un punto y la municipalidad de una obra. */
  #ambitoCompleto(nivel: NivelConfiguracion, ambito: AmbitoConfiguracion): AmbitoConfiguracion {
    let { municipalidadId, obraId } = ambito;
    const { puntoId } = ambito;
    if (nivel === 'punto' && puntoId && !obraId) obraId = this.#puntos.get(puntoId);
    if (obraId && !municipalidadId) municipalidadId = this.#obras.get(obraId)?.municipalidadId;
    return {
      ...(municipalidadId !== undefined && { municipalidadId }),
      ...(obraId !== undefined && { obraId }),
      ...(puntoId !== undefined && { puntoId }),
    };
  }

  /** Los valores de los niveles de arriba (y, con `incluir`, el propio) para resolver. */
  #niveles(
    clave: string,
    nivel: NivelConfiguracion,
    ambito: AmbitoConfiguracion,
    incluir: boolean,
  ): ValoresPorNivel {
    const lleno = this.#ambitoCompleto(nivel, ambito);
    const hasta = NIVEL_A_INDICE.get(nivel) ?? 0;
    const niveles: Partial<
      Record<NivelResolucion, { valor: number | string; rangoAbajo?: { min: number; max: number } }>
    > = {};
    for (const n of NIVELES_RESOLUCION) {
      const i = NIVEL_A_INDICE.get(n) ?? 0;
      if (n === 'pais' || i > hasta || (!incluir && i === hasta)) continue;
      const fila = this.#valores.get(this.#clave(n, lleno, clave));
      if (fila) {
        niveles[n] = { valor: fila.valor, ...(fila.rangoAbajo && { rangoAbajo: fila.rangoAbajo }) };
      }
    }
    return niveles;
  }

  #puedeEscribir(
    actor: ActorOperacion,
    nivel: NivelConfiguracion,
    ambito: AmbitoConfiguracion,
  ): boolean {
    if (nivel === 'instalacion') {
      const o = this.#operadores.get(actor.id);
      return o !== undefined && o.estado === 'activo' && o.factorConfirmadoEn !== null;
    }
    const lleno = this.#ambitoCompleto(nivel, ambito);
    const a = this.#administradoras.get(actor.id);
    return a !== undefined && lleno.municipalidadId === a.municipalidadId;
  }

  async resueltos(
    _actor: ActorOperacion,
    nivel: NivelConfiguracion,
    ambito: AmbitoConfiguracion,
  ): Promise<readonly ParametroResueltoPanel[]> {
    const lleno = this.#ambitoCompleto(nivel, ambito);
    return catalogo.map((p) => {
      const r = resolverParametro(p.clave, this.#niveles(p.clave, nivel, lleno, true));
      const propia = this.#valores.get(this.#clave(nivel, lleno, p.clave));
      const rango =
        p.tipo === 'texto'
          ? { permitidos: p.permitidos }
          : (r.rangoParaNivel(nivel) ?? { min: p.min, max: p.max });
      const tope = indiceMasBajoPermitido(p.cambiaDesde);
      return {
        clave: p.clave,
        tipo: p.tipo,
        unidad: p.unidad,
        vigente: r.vigente,
        origen: r.origen,
        valorPropio: propia?.valor ?? null,
        rango,
        rangoAbajo: propia?.rangoAbajo ?? null,
        privacidad: p.privacidad ?? null,
        cambiaDesde: p.cambiaDesde,
        puedeCambiar: tope >= (NIVEL_A_INDICE.get(nivel) ?? 0),
        ajustado: r.ajustado,
        version: propia?.version ?? null,
      };
    });
  }

  async fijar(
    actor: ActorOperacion,
    nivel: NivelConfiguracion,
    ambito: AmbitoConfiguracion,
    clave: string,
    valor: number | string,
    rangoAbajo?: { readonly min: number; readonly max: number },
    version?: string | null,
  ): Promise<ResultadoFijar> {
    if (!catalogo.some((p) => p.clave === clave)) return { ok: false, motivo: 'clave_desconocida' };
    const p = parametro(clave);
    const lleno = this.#ambitoCompleto(nivel, ambito);
    const arriba = resolverParametro(clave, this.#niveles(clave, nivel, lleno, false));
    const rangoArriba = arriba.rangoParaNivel(nivel) ?? undefined;
    const v = validarValor(clave, valor, nivel as NivelConfigurable, arriba.vigente, rangoArriba);
    if (!v.ok) {
      return {
        ok: false,
        motivo: v.motivo as Extract<ResultadoFijar, { ok: false }>['motivo'],
        ...(v.motivo === 'fuera_de_rango' && rangoArriba && { rango: rangoArriba }),
      };
    }
    if (rangoAbajo) {
      const r = validarRangoAbajo(clave, valor, rangoAbajo, rangoArriba);
      if (!r.ok) {
        return { ok: false, motivo: 'fuera_de_rango', ...(rangoArriba && { rango: rangoArriba }) };
      }
    }
    if (!this.#puedeEscribir(actor, nivel, lleno)) return { ok: false, motivo: 'sin_permiso' };

    const llave = this.#clave(nivel, lleno, clave);
    const existente = this.#valores.get(llave);
    if (version !== undefined && (existente?.version ?? null) !== version) {
      return { ok: false, motivo: 'version_cambiada' };
    }
    this.#version += 1;
    const nueva = String(this.#version);
    this.#valores.set(llave, {
      nivel,
      municipalidadId: lleno.municipalidadId ?? null,
      obraId: lleno.obraId ?? null,
      puntoId: lleno.puntoId ?? null,
      clave,
      valor,
      rangoAbajo:
        p.tipo === 'texto' || !rangoAbajo ? null : { min: rangoAbajo.min, max: rangoAbajo.max },
      version: nueva,
    });
    return { ok: true, version: nueva };
  }

  async volverAlHeredado(
    actor: ActorOperacion,
    nivel: NivelConfiguracion,
    ambito: AmbitoConfiguracion,
    clave: string,
    version?: string | null,
  ): Promise<ResultadoFijar> {
    const lleno = this.#ambitoCompleto(nivel, ambito);
    if (!this.#puedeEscribir(actor, nivel, lleno)) return { ok: false, motivo: 'sin_permiso' };
    const llave = this.#clave(nivel, lleno, clave);
    const existente = this.#valores.get(llave);
    if (version !== undefined && (existente?.version ?? null) !== version) {
      return { ok: false, motivo: 'version_cambiada' };
    }
    this.#valores.delete(llave);
    return { ok: true, version: null };
  }

  async afectadasPorEstrechamiento(
    clave: string,
    nivel: NivelConfiguracion,
  ): Promise<readonly AfectadaPorEstrechamiento[]> {
    const tope = NIVEL_A_INDICE.get(nivel) ?? 0;
    const afectadas: AfectadaPorEstrechamiento[] = [];
    for (const fila of this.#valores.values()) {
      if (fila.clave !== clave || (NIVEL_A_INDICE.get(fila.nivel) ?? 0) <= tope) continue;
      const ambito = {
        ...(fila.municipalidadId && { municipalidadId: fila.municipalidadId }),
        ...(fila.obraId && { obraId: fila.obraId }),
        ...(fila.puntoId && { puntoId: fila.puntoId }),
      };
      const r = resolverParametro(clave, this.#niveles(clave, fila.nivel, ambito, true));
      if (r.origen === fila.nivel && r.ajustado) {
        afectadas.push({
          municipalidadId: this.#ambitoCompleto(fila.nivel, ambito).municipalidadId ?? '',
          nivel: fila.nivel,
          obraId: fila.obraId,
          puntoId: fila.puntoId,
          valorPropio: fila.valor,
          vigente: r.vigente,
        });
      }
    }
    return afectadas;
  }

  // --- Conservación ---

  #plazos(obraId: string, puntoId: string) {
    const obra = this.#obras.get(obraId);
    const ambito = { municipalidadId: obra?.municipalidadId ?? '', obraId, puntoId };
    const vigente = (clave: string): number => {
      const r = resolverParametro(clave, this.#niveles(clave, 'punto', ambito, true));
      return r.vigente as number;
    };
    return {
      cuarentenaMaxDias: vigente('fotos.cuarentena_max_dias'),
      aprobadasTrasCierreDias: vigente('fotos.aprobadas_tras_cierre_dias'),
    };
  }

  async vencidas(ahora: Date, limite: number): Promise<readonly CapturaVencida[]> {
    const vencidas: { desde: Date; v: CapturaVencida }[] = [];
    for (const c of this.#capturas.values()) {
      const obraId = this.#puntos.get(c.puntoId);
      const obra = obraId === undefined ? undefined : this.#obras.get(obraId);
      if (obraId === undefined || !obra) continue;
      const vence = venceEn(
        { estado: c.estado, enviadaEn: c.enviadaEn },
        { terminadaEn: obra.estado === 'terminada' ? obra.terminadaEn : null },
        this.#plazos(obraId, c.puntoId),
      );
      if (vence === null || vence.getTime() > ahora.getTime()) continue;
      const cuarentena = c.estado !== 'aprobada';
      vencidas.push({
        desde: cuarentena ? c.enviadaEn : (obra.terminadaEn ?? c.enviadaEn),
        v: {
          capturaId: c.id,
          obraId,
          municipalidadId: obra.municipalidadId,
          plazo: cuarentena ? 'cuarentena' : 'tras_cierre',
          objeto: c.objeto,
        },
      });
    }
    return vencidas
      .sort(
        (a, b) =>
          a.desde.getTime() - b.desde.getTime() || a.v.capturaId.localeCompare(b.v.capturaId),
      )
      .slice(0, Math.max(limite, 0))
      .map((x) => x.v);
  }

  async borrarCaptura(capturaId: string): Promise<boolean> {
    const c = this.#capturas.get(capturaId);
    const version = await this.#reducidas.deCaptura(capturaId);
    if (version) {
      for (const ancho of version.anchos)
        await this.#almacen.borrar(objetoReducido(version.clave, ancho));
    }
    await this.#reducidas.borrar(capturaId);
    if (!c) return false;
    for (const objeto of objetosDeCaptura(c.objeto)) await this.#almacen.borrar(objeto);
    this.#capturas.delete(capturaId);
    return true;
  }

  async registrarBorrado(
    obraId: string,
    plazo: PlazoConservacion,
    cantidad: number,
    ahora: Date,
  ): Promise<void> {
    if (cantidad <= 0) throw new Error('La cantidad borrada debe ser mayor que cero');
    this.borrados.push({ obraId, plazo, cantidad, ejecutadoEn: ahora });
  }

  // --- Siembra para las pruebas ---

  readonly siembra: SiembraOperacion = {
    obraConArea: async (id, estado, area) => {
      this.#areas.push({ id, estado, area });
    },
    activarAdministradora: async (id) => {
      const a = this.#administradoras.get(id);
      if (a) a.estado = 'activo';
    },
  };

  readonly siembraConservacion: SiembraConservacion = {
    obraConPunto: async (municipalidadId) => {
      const obraId = crypto.randomUUID();
      const puntoId = crypto.randomUUID();
      this.#obras.set(obraId, { municipalidadId, estado: 'activa', terminadaEn: null });
      this.#puntos.set(puntoId, obraId);
      return { obraId, puntoId };
    },
    captura: async (puntoId, estado, enviadaEn, objeto) => {
      const id = crypto.randomUUID();
      await this.#almacen.guardar(objeto, new Uint8Array([1, 2, 3]), 'image/webp');
      this.#capturas.set(id, { id, puntoId, estado, enviadaEn, objeto });
      return id;
    },
    estadoObra: async (obraId, estado, terminadaEn) => {
      const obra = this.#obras.get(obraId);
      if (!obra) throw new Error('La obra no existe');
      obra.estado = estado;
      obra.terminadaEn = estado === 'terminada' ? (terminadaEn ?? new Date()) : null;
    },
    existeCaptura: async (id) => this.#capturas.has(id),
  };
}

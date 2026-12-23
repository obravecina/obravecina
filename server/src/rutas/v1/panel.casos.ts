import type { Context, Hono } from 'hono';
import {
  armarPedidoBorrador,
  costoEstimadoUsd,
  LISTA_POR_DEFECTO,
  numeroVigente,
  plegar,
  periodoDia,
  puedeAprobarRespuesta,
  puedeArchivarCaso,
  puedeGestionarCanales,
  puedeVerCasoSensible,
  topeAlcanzado,
  validarBorrador,
  ZONA_HORARIA_PAIS,
} from '@obravecina/domain';
import {
  ErrorLlm,
  type ActorPanel,
  type BorradorCaso,
  type CasoPanel,
  type LlmProvider,
  type MotivoArchivoCaso,
  type NuevoCanalCaso,
  type TemaCanalCaso,
  type TipoCanalCaso,
  type PerfilPanel,
  type Reloj,
  type RepositorioCasos,
  type RepositorioCasosPanel,
  type RepositorioPanel,
  type SesionFuncionario,
} from '@obravecina/ports';
import type { VariablesPanel } from '../../middleware/segundo-factor.js';
import { problema } from '../../problema.js';
import { esUuid } from './validacion.js';

/**
 * Cola, borrador de la IA, respuesta y archivo de los casos en el panel (006 US2;
 * contracts/casos.openapi.yaml). El borrador se prepara al abrir el caso, nunca al enviarlo
 * (D-77), y lo aprueba una persona (FR-006). La auditoría guarda ids y motivos, nunca el texto de
 * la pregunta, del borrador ni de la respuesta (FR-029).
 */
export interface OpcionesRutasCasosPanel {
  readonly datos: Pick<RepositorioPanel, 'auditar'>;
  readonly casos: RepositorioCasosPanel;
  /** Gasto de IA del mes (D-79). Sin él no hay tope que revisar ni gasto que sumar. */
  readonly consumoIa?: Pick<RepositorioCasos, 'consumoIaMes' | 'sumarConsumoIa'>;
  readonly traductor?: { readonly llm: LlmProvider; readonly modelo: string };
  readonly reloj: Reloj;
}

const TIPOS_CANAL: readonly TipoCanalCaso[] = [
  'emergencia',
  'denuncia',
  'tema_sensible',
  'general',
];
const TEMAS_CANAL: readonly TemaCanalCaso[] = [
  'corrupcion',
  'acoso_violencia',
  'legal',
  'salud',
  'danos_propiedad',
];
const CLAVES_CANAL = [
  'id',
  'tipo',
  'tema',
  'nombreEs',
  'nombreEn',
  'telefono',
  'enlace',
  'orden',
  'activo',
];
const CLAVES_PALABRA = ['termino', 'idioma', 'tipo'];

const MOTIVOS: readonly MotivoArchivoCaso[] = ['abusiva', 'spam', 'fuera_de_tema', 'otro'];
const PROMPT_VERSION = 'borrador-caso-1';

const PROHIBIDO = (c: Context) => problema(c, 403, 'prohibido', 'Forbidden');
const NO_ENCONTRADO = (c: Context) => problema(c, 404, 'no_encontrado', 'Not Found');
const INVALIDO = (c: Context) => problema(c, 400, 'pedido_invalido', 'Bad Request');

async function leerCuerpo(c: Context): Promise<Record<string, unknown> | undefined> {
  if (c.req.header('content-type')?.split(';')[0] !== 'application/json') return undefined;
  const cuerpo: unknown = await c.req.json().catch(() => undefined);
  return cuerpo !== null && typeof cuerpo === 'object' && !Array.isArray(cuerpo)
    ? (cuerpo as Record<string, unknown>)
    : undefined;
}

export function anonimizarEn(ahora: Date, perfil: PerfilPanel): string {
  const fin = new Date(ahora);
  fin.setUTCFullYear(
    fin.getUTCFullYear() +
      numeroVigente('auditoria.conservacion_anios', { municipalidad: perfil.conservacionAnios }),
  );
  return fin.toISOString();
}

export const actorActual = (perfil: PerfilPanel, sesion: SesionFuncionario): ActorPanel => ({
  funcionarioId: perfil.id,
  ...(sesion.credencial && { credencial: sesion.credencial }),
});

function estadoBorrador(k: CasoPanel) {
  if (!admiteBorrador(k)) return 'sin';
  if (k.ultimoBorrador !== null) return 'listo';
  return k.tieneFicha ? 'ficha_disponible' : 'sin';
}

const vistaCola = (k: CasoPanel) => ({
  id: k.id,
  via: k.via,
  marca: k.marca,
  barrera: k.barrera,
  estado: k.estado,
  idioma: k.idioma,
  idiomaNoSoportado: k.idioma === 'otro',
  requierePersona: k.requierePersona,
  vencido: k.vencido,
  venceEn: k.venceEn?.toISOString() ?? null,
  borrador: estadoBorrador(k),
  prioridad: k.prioridad,
  pregunta: k.pregunta,
  creadoEn: k.creadoEn.toISOString(),
});

const vistaBorrador = (b: BorradorCaso, idiomaNoSoportado: boolean) => ({
  id: b.id,
  texto: b.texto,
  idioma: b.idioma,
  fueraDeTema: b.fueraDeTema,
  idiomaNoSoportado,
  modelo: b.modelo,
  creadoEn: b.creadoEn.toISOString(),
});

/** Un caso admite borrador si es una consulta sin marca ni atención personal (FR-019, M4). */
const admiteBorrador = (k: CasoPanel): boolean =>
  !k.requierePersona &&
  k.marca === null &&
  k.via === 'consulta' &&
  (k.estado === 'abierto' || k.estado === 'en_revision');

const textoCorto = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= max;

/** Un canal del cuerpo: `undefined` si algo no vale (FR-019, `canales_oficiales`). */
function leerCanal(v: unknown): (NuevoCanalCaso & { id?: string }) | undefined {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const k = v as Record<string, unknown>;
  if (Object.keys(k).some((x) => !CLAVES_CANAL.includes(x))) return undefined;
  if (typeof k['tipo'] !== 'string' || !TIPOS_CANAL.includes(k['tipo'] as TipoCanalCaso)) {
    return undefined;
  }
  const tema = k['tema'] ?? null;
  if (tema !== null && !TEMAS_CANAL.includes(tema as TemaCanalCaso)) return undefined;
  if (!textoCorto(k['nombreEs'], 120) || !textoCorto(k['nombreEn'], 120)) return undefined;
  const telefono = k['telefono'] ?? null;
  const enlace = k['enlace'] ?? null;
  if (telefono !== null && !textoCorto(telefono, 30)) return undefined;
  if (enlace !== null && (!textoCorto(enlace, 300) || !enlace.startsWith('https://'))) {
    return undefined;
  }
  if (telefono === null && enlace === null) return undefined;
  const orden = k['orden'] ?? 0;
  if (typeof orden !== 'number' || !Number.isInteger(orden) || orden < 0 || orden > 99) {
    return undefined;
  }
  const activo = k['activo'] ?? true;
  if (typeof activo !== 'boolean') return undefined;
  const id = k['id'];
  if (id !== undefined && (typeof id !== 'string' || !esUuid(id))) return undefined;
  return {
    tipo: k['tipo'] as TipoCanalCaso,
    tema: tema as TemaCanalCaso | null,
    nombreEs: (k['nombreEs'] as string).trim(),
    nombreEn: (k['nombreEn'] as string).trim(),
    telefono: telefono === null ? null : (telefono as string).trim(),
    enlace: enlace === null ? null : (enlace as string).trim(),
    orden,
    activo,
    ...(id !== undefined && { id: id as string }),
  };
}

export function registrarRutasCasosPanel(app: Hono<VariablesPanel>, o: OpcionesRutasCasosPanel) {
  const { datos, casos, reloj } = o;

  const auditar = async (
    perfil: PerfilPanel,
    accion: string,
    casoId: string,
    detalle: Readonly<Record<string, unknown>>,
    elementoTipo: 'caso' | 'canal' | 'palabra_clave' = 'caso',
  ) => {
    const ahora = reloj.ahora();
    await datos.auditar({
      municipalidad_id: perfil.municipalidadId,
      persona_id: perfil.id,
      persona_nombre: perfil.nombre,
      accion,
      elemento_tipo: elementoTipo,
      elemento_id: casoId,
      detalle,
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn(ahora, perfil),
    });
  };

  app.get('/obras/:obraId/casos', async (c) => {
    const perfil = c.get('perfil');
    const obraId = c.req.param('obraId');
    if (!esUuid(obraId)) return NO_ENCONTRADO(c);
    const estado = c.req.query('estado');
    const cola = await casos.cola(perfil.municipalidadId, obraId, puedeVerCasoSensible(perfil.rol));
    return c.json(cola.filter((k) => !estado || k.estado === estado).map(vistaCola));
  });

  app.get('/obras/:obraId/casos/totales', async (c) => {
    const perfil = c.get('perfil');
    const obraId = c.req.param('obraId');
    if (!esUuid(obraId)) return NO_ENCONTRADO(c);
    const filas = await casos.totales(perfil.municipalidadId, obraId);
    const suma = (clave: (f: (typeof filas)[number]) => string | null) => {
      const salida: Record<string, number> = {};
      for (const f of filas) {
        const k = clave(f);
        if (k !== null) salida[k] = (salida[k] ?? 0) + f.total;
      }
      return salida;
    };
    const barrera = suma((f) => f.barrera);
    // Solo números: nunca texto ni ids (FR-022, FR-028). Los vencidos se cuentan en la cola.
    const cola = await casos.cola(perfil.municipalidadId, obraId, true);
    return c.json({
      porEstado: suma((f) => f.estado),
      porVia: suma((f) => f.via),
      derivadosPorBarrera: {
        boton: barrera['boton'] ?? 0,
        lista: barrera['lista'] ?? 0,
        indeterminado: barrera['indeterminado'] ?? 0,
      },
      vencidos: cola.filter((k) => k.vencido).length,
    });
  });

  app.get('/casos/:casoId', async (c) => {
    const perfil = c.get('perfil');
    const id = c.req.param('casoId');
    if (!esUuid(id)) return NO_ENCONTRADO(c);
    const k = await casos.detalle(perfil.municipalidadId, id, puedeVerCasoSensible(perfil.rol));
    if (!k) return NO_ENCONTRADO(c);
    const [borrador, respuestas, ficha] = await Promise.all([
      casos.borradorVigente(k.id),
      casos.respuestasDeCaso(k.id),
      casos.fichaDeObra(k.obraId),
    ]);
    return c.json({
      ...vistaCola(k),
      borrador: borrador ? vistaBorrador(borrador, k.idioma === 'otro') : null,
      respuestas: respuestas.map((r) => ({
        id: r.id,
        texto: r.texto,
        origen: r.origen,
        aprobadaPor: r.aprobadaPor,
        aprobadaEn: r.aprobadaEn.toISOString(),
        reaccion: r.reaccion,
      })),
      ficha: ficha ? { ...ficha, datosAl: ficha.datosAl.toISOString() } : null,
      puedeBorrador: admiteBorrador(k),
      puedePublicarFrecuente:
        k.estado === 'respondido' && k.via === 'consulta' && k.marca === null && !k.requierePersona,
    });
  });

  app.post('/casos/:casoId/borrador', async (c) => {
    const perfil = c.get('perfil');
    if (!puedeAprobarRespuesta(perfil.rol)) return PROHIBIDO(c);
    const id = c.req.param('casoId');
    if (!esUuid(id)) return NO_ENCONTRADO(c);
    const k = await casos.detalle(perfil.municipalidadId, id, true);
    if (!k) return NO_ENCONTRADO(c);
    if (!admiteBorrador(k)) return problema(c, 409, 'borrador_no_permitido', 'Conflict');
    const sinSoporte = k.idioma === 'otro';

    // Una sola vez por caso: abrirlo otra vez no vuelve a llamar a la IA ni a gastar (D-77).
    const previo = await casos.borradorVigente(k.id);
    if (previo) return c.json({ borrador: vistaBorrador(previo, sinSoporte) });

    const sin = (motivo: 'ia_fallo' | 'ia_tiempo' | 'ia_tope' | 'invalido') =>
      c.json({ borrador: null, sinBorradorPor: motivo });
    const { traductor, consumoIa } = o;
    if (!traductor || !consumoIa) return sin('ia_fallo');

    const ahora = reloj.ahora();
    const mes = `${periodoDia(ahora, ZONA_HORARIA_PAIS).slice(0, 7)}-01`;
    if (
      topeAlcanzado(
        await consumoIa.consumoIaMes(perfil.municipalidadId, mes),
        numeroVigente('ia.tope_mensual_usd'),
      )
    ) {
      return sin('ia_tope');
    }

    const idiomaRespuesta = k.idioma === 'en' ? 'en' : 'es';
    const [ficha, frecuentes, canales] = await Promise.all([
      casos.fichaDeObra(k.obraId),
      casos.frecuentesDeObra(k.obraId),
      casos.canales(perfil.municipalidadId),
    ]);
    const pedido = armarPedidoBorrador({
      pregunta: k.pregunta,
      idiomaRespuesta,
      ficha: ficha ? { ...ficha, datosAl: ficha.datosAl.toISOString() } : null,
      frecuentes: frecuentes
        .filter((f) => f.estado === 'publicada')
        .map((f) => ({ id: f.id, preguntaEs: f.preguntaEs, respuestaEs: f.respuestaEs })),
    });
    let crudo: string;
    try {
      const r = await traductor.llm.completar({
        modelo: traductor.modelo,
        instrucciones: pedido.instrucciones,
        datos: pedido.datos,
        esquemaJson: pedido.esquemaJson,
        maxTokensSalida: pedido.maxTokensSalida,
        limiteMs: numeroVigente('ia.tiempo_max_s') * 1000,
      });
      crudo = r.texto;
      const usd = costoEstimadoUsd(r.modelo, { entrada: r.tokensEntrada, salida: r.tokensSalida });
      if (Number.isFinite(usd)) await consumoIa.sumarConsumoIa(perfil.municipalidadId, mes, usd);
    } catch (error) {
      if (!(error instanceof ErrorLlm)) throw error;
      return sin(error.tipo === 'tiempo' ? 'ia_tiempo' : 'ia_fallo');
    }
    const valido = validarBorrador(crudo, {
      idiomaEsperado: idiomaRespuesta,
      maxCaracteres: numeroVigente('panel.respuesta_max_caracteres'),
      telefonosOficiales: canales.flatMap((x) => (x.telefono ? [x.telefono] : [])),
      enlacesOficiales: canales.flatMap((x) => (x.enlace ? [x.enlace] : [])),
    });
    if (!valido.ok) return sin('invalido');
    const guardado = await casos.guardarBorrador(k.id, {
      texto: valido.texto,
      idioma: idiomaRespuesta,
      fueraDeTema: valido.fueraDeTema,
      modelo: traductor.modelo,
      promptVersion: PROMPT_VERSION,
      fuentes: pedido.fuentes,
    });
    if (guardado === 'no_permitido') return problema(c, 409, 'borrador_no_permitido', 'Conflict');
    await auditar(perfil, 'caso.borrador_preparado', k.id, {
      obraId: k.obraId,
      fueraDeTema: valido.fueraDeTema,
    });
    return c.json({ borrador: vistaBorrador(guardado, sinSoporte) });
  });

  app.post('/casos/:casoId/responder', async (c) => {
    const perfil = c.get('perfil');
    const sesion = c.get('sesion');
    if (!puedeAprobarRespuesta(perfil.rol)) return PROHIBIDO(c);
    const id = c.req.param('casoId');
    if (!esUuid(id)) return NO_ENCONTRADO(c);
    const cuerpo = await leerCuerpo(c);
    if (!cuerpo || Object.keys(cuerpo).some((x) => x !== 'texto' && x !== 'borradorId')) {
      return INVALIDO(c);
    }
    const texto = typeof cuerpo['texto'] === 'string' ? cuerpo['texto'].trim() : '';
    const borradorId = cuerpo['borradorId'];
    if (
      texto.length === 0 ||
      texto.length > numeroVigente('panel.respuesta_max_caracteres') ||
      (borradorId !== undefined && (typeof borradorId !== 'string' || !esUuid(borradorId)))
    ) {
      return INVALIDO(c);
    }
    const k = await casos.detalle(perfil.municipalidadId, id, true);
    if (!k) return NO_ENCONTRADO(c);
    let idioma: 'es' | 'en' = k.idioma === 'en' ? 'en' : 'es';
    if (typeof borradorId === 'string') {
      const b = await casos.borradorVigente(k.id);
      if (k.requierePersona || !b || b.id !== borradorId) {
        return problema(c, 409, 'borrador_no_permitido', 'Conflict');
      }
      idioma = b.idioma;
    }
    const r = await casos.responder(actorActual(perfil, sesion), k.id, {
      texto,
      idioma,
      origen: typeof borradorId === 'string' ? 'borrador' : 'persona',
      borradorId: typeof borradorId === 'string' ? borradorId : null,
    });
    if (r === 'no_encontrado') return NO_ENCONTRADO(c);
    if (r === 'estado_invalido') return problema(c, 409, 'ya_moderado', 'Conflict');
    if (r === 'no_permitido') return problema(c, 409, 'borrador_no_permitido', 'Conflict');
    await auditar(perfil, 'caso.respondido', k.id, {
      obraId: k.obraId,
      origen: typeof borradorId === 'string' ? 'borrador' : 'persona',
    });
    return c.json({ estado: 'respondido' });
  });

  app.post('/casos/:casoId/archivar', async (c) => {
    const perfil = c.get('perfil');
    const sesion = c.get('sesion');
    if (!puedeArchivarCaso(perfil.rol)) return PROHIBIDO(c);
    const id = c.req.param('casoId');
    if (!esUuid(id)) return NO_ENCONTRADO(c);
    const cuerpo = await leerCuerpo(c);
    if (!cuerpo || Object.keys(cuerpo).some((x) => x !== 'motivo' && x !== 'notaInterna')) {
      return INVALIDO(c);
    }
    const motivo = cuerpo['motivo'];
    const nota = cuerpo['notaInterna'];
    if (typeof motivo !== 'string' || !MOTIVOS.includes(motivo as MotivoArchivoCaso)) {
      return INVALIDO(c);
    }
    if (
      nota !== undefined &&
      (typeof nota !== 'string' || nota.length > numeroVigente('panel.nota_rechazo_max_caracteres'))
    ) {
      return INVALIDO(c);
    }
    const k = await casos.detalle(perfil.municipalidadId, id, true);
    if (!k) return NO_ENCONTRADO(c);
    const r = await casos.archivar(
      actorActual(perfil, sesion),
      k.id,
      motivo as MotivoArchivoCaso,
      typeof nota === 'string' && nota.trim() ? nota.trim() : null,
    );
    if (r === 'no_encontrado') return NO_ENCONTRADO(c);
    if (r === 'estado_invalido') return problema(c, 409, 'ya_moderado', 'Conflict');
    await auditar(perfil, 'caso.archivado', k.id, { obraId: k.obraId, motivo });
    return c.json({ estado: 'archivado' });
  });

  // --- Palabras clave y canales de la municipalidad (006 US4; solo administración) ---------
  app.get('/municipalidad/palabras-clave', async (c) => {
    const perfil = c.get('perfil');
    if (!puedeGestionarCanales(perfil.rol)) return PROHIBIDO(c);
    const agregadas = await casos.palabrasClave(perfil.municipalidadId);
    return c.json({
      // La lista del dominio es de solo lectura: la municipalidad solo agrega (D-75).
      porDefecto: LISTA_POR_DEFECTO.map((p) => ({
        termino: p.termino,
        idioma: p.idioma ?? 'es',
        tipo: p.tipo,
      })),
      agregadas: agregadas.map((p) => ({
        id: p.id,
        termino: p.termino,
        idioma: p.idioma,
        tipo: p.tipo,
      })),
    });
  });

  app.post('/municipalidad/palabras-clave', async (c) => {
    const perfil = c.get('perfil');
    const sesion = c.get('sesion');
    if (!puedeGestionarCanales(perfil.rol)) return PROHIBIDO(c);
    const cuerpo = await leerCuerpo(c);
    if (!cuerpo || Object.keys(cuerpo).some((x) => !CLAVES_PALABRA.includes(x))) return INVALIDO(c);
    const { termino, idioma, tipo } = cuerpo;
    if (
      typeof termino !== 'string' ||
      termino.trim().length < 2 ||
      termino.trim().length > 60 ||
      (idioma !== 'es' && idioma !== 'en') ||
      (tipo !== 'sensible' && tipo !== 'peligro')
    ) {
      return INVALIDO(c);
    }
    const nueva = await casos.agregarPalabraClave(
      actorActual(perfil, sesion),
      perfil.municipalidadId,
      {
        termino: termino.trim(),
        idioma,
        tipo,
      },
    );
    await auditar(perfil, 'palabra_clave.agregada', nueva.id, { idioma, tipo }, 'palabra_clave');
    return c.json(nueva, 201);
  });

  app.post('/municipalidad/palabras-clave/:id/retirar', async (c) => {
    const perfil = c.get('perfil');
    const sesion = c.get('sesion');
    if (!puedeGestionarCanales(perfil.rol)) return PROHIBIDO(c);
    const id = c.req.param('id');
    if (!esUuid(id)) {
      // Las palabras del dominio no tienen id: se reconocen por el término (D-75).
      const buscada = plegar(id);
      return LISTA_POR_DEFECTO.some((p) => plegar(p.termino) === buscada)
        ? problema(c, 409, 'palabra_del_dominio', 'Conflict')
        : NO_ENCONTRADO(c);
    }
    const ok = await casos.retirarPalabraClave(
      actorActual(perfil, sesion),
      perfil.municipalidadId,
      id,
    );
    if (!ok) return NO_ENCONTRADO(c);
    await auditar(perfil, 'palabra_clave.retirada', id, {}, 'palabra_clave');
    return c.json({ retirada: true });
  });

  app.get('/municipalidad/canales', async (c) => {
    const perfil = c.get('perfil');
    if (!puedeGestionarCanales(perfil.rol)) return PROHIBIDO(c);
    return c.json(await casos.canales(perfil.municipalidadId));
  });

  app.put('/municipalidad/canales', async (c) => {
    const perfil = c.get('perfil');
    const sesion = c.get('sesion');
    if (!puedeGestionarCanales(perfil.rol)) return PROHIBIDO(c);
    if (c.req.header('content-type')?.split(';')[0] !== 'application/json') return INVALIDO(c);
    const cuerpo: unknown = await c.req.json().catch(() => undefined);
    if (!Array.isArray(cuerpo) || cuerpo.length > 20) return INVALIDO(c);
    const canales = cuerpo.map(leerCanal);
    if (canales.some((x) => x === undefined)) return INVALIDO(c);
    const guardados = [];
    for (const canal of canales as (NuevoCanalCaso & { id?: string })[]) {
      const { id, ...datosCanal } = canal;
      const g = await casos.guardarCanal(
        actorActual(perfil, sesion),
        perfil.municipalidadId,
        datosCanal,
        id,
      );
      if (!g) return NO_ENCONTRADO(c);
      guardados.push(g);
    }
    // La auditoría guarda cuántos y de qué tipo, no los nombres, teléfonos ni enlaces.
    await auditar(
      perfil,
      'canales.configurados',
      perfil.municipalidadId,
      { cantidad: guardados.length, tipos: [...new Set(guardados.map((g) => g.tipo))] },
      'canal',
    );
    return c.json(guardados);
  });
}

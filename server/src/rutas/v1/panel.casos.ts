import type { Context, Hono } from 'hono';
import {
  armarPedidoBorrador,
  costoEstimadoUsd,
  numeroVigente,
  periodoDia,
  puedeAprobarRespuesta,
  puedeArchivarCaso,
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

function anonimizarEn(ahora: Date, perfil: PerfilPanel): string {
  const fin = new Date(ahora);
  fin.setUTCFullYear(
    fin.getUTCFullYear() +
      numeroVigente('auditoria.conservacion_anios', { municipalidad: perfil.conservacionAnios }),
  );
  return fin.toISOString();
}

const actorActual = (perfil: PerfilPanel, sesion: SesionFuncionario): ActorPanel => ({
  funcionarioId: perfil.id,
  ...(sesion.credencial && { credencial: sesion.credencial }),
});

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

export function registrarRutasCasosPanel(app: Hono<VariablesPanel>, o: OpcionesRutasCasosPanel) {
  const { datos, casos, reloj } = o;

  const auditar = async (
    perfil: PerfilPanel,
    accion: string,
    casoId: string,
    detalle: Readonly<Record<string, unknown>>,
  ) => {
    const ahora = reloj.ahora();
    await datos.auditar({
      municipalidad_id: perfil.municipalidadId,
      persona_id: perfil.id,
      persona_nombre: perfil.nombre,
      accion,
      elemento_tipo: 'caso',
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
}

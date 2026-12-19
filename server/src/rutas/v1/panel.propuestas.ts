import { randomUUID } from 'node:crypto';
import type { Context, Hono } from 'hono';
import {
  aplicarAjuste,
  areaNoCumple,
  compararCola,
  distanciaAlBordeM,
  dentroDelArea,
  esMotivoRechazoPropuesta,
  filtrarComentario,
  generarCodigoPunto,
  motivoSugeridoPorArea,
  nombrePublicoValido,
  numeroVigente,
  plazoFoto,
  propuestaAtrasada,
  puedeCambiarMaximoPuntos,
  puedeDecidirPropuesta,
  validarMaximoPuntos,
  type AjusteSolicitado,
  type AreaGeoJson,
} from '@obravecina/domain';
import type {
  ActorPanel,
  AlmacenFotos,
  PerfilPanel,
  PropuestaPanel,
  Reloj,
  RepositorioPaginaPublica,
  RepositorioPanel,
  RepositorioPropuestasPanel,
  SesionFuncionario,
} from '@obravecina/ports';
import type { VariablesPanel } from '../../middleware/segundo-factor.js';
import { problema } from '../../problema.js';
import { regenerarInstantanea } from '../../publica/regenerar.js';
import { esUuid } from './validacion.js';

/**
 * Cola y decisiones de las propuestas de punto en el panel (005 US3; contracts/propuestas.openapi.yaml).
 * Las cuatro decisiones corren con la credencial del funcionario (D-64); el servidor solo borra el
 * objeto, escribe la auditoría y genera el código del QR. La auditoría nunca guarda el motivo del
 * vecino ni la ubicación de la propuesta (FR-015).
 */
export interface OpcionesRutasPropuestasPanel {
  readonly datos: Pick<RepositorioPanel, 'auditar'>;
  readonly propuestas: RepositorioPropuestasPanel;
  readonly almacen?: AlmacenFotos;
  readonly reloj: Reloj;
  /** 007: si está, aprobar una propuesta o cambiar un punto regenera la instantánea (D-94). */
  readonly paginaPublica?: RepositorioPaginaPublica;
}

const NO_PERMISO = (c: Context) => problema(c, 403, 'sin_permiso', 'Forbidden');
const NO_PROPUESTA = (c: Context) => problema(c, 404, 'propuesta_no_encontrada', 'Not Found');
const YA_DECIDIDA = (c: Context) => problema(c, 409, 'ya_decidida', 'Conflict');
const INVALIDO = (c: Context) => problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');

function actorActual(perfil: PerfilPanel, sesion: SesionFuncionario): ActorPanel {
  return {
    funcionarioId: perfil.id,
    ...(sesion.credencial && { credencial: sesion.credencial }),
  };
}

function anonimizarEn(ahora: Date, perfil: PerfilPanel): string {
  const fin = new Date(ahora);
  fin.setUTCFullYear(
    fin.getUTCFullYear() +
      numeroVigente('auditoria.conservacion_anios', { municipalidad: perfil.conservacionAnios }),
  );
  return fin.toISOString();
}

async function leerCuerpo(c: Context): Promise<Record<string, unknown> | undefined> {
  if (c.req.header('content-type')?.split(';')[0] !== 'application/json') return undefined;
  const cuerpo: unknown = await c.req.json().catch(() => undefined);
  return cuerpo !== null && typeof cuerpo === 'object' && !Array.isArray(cuerpo)
    ? (cuerpo as Record<string, unknown>)
    : undefined;
}

function numeroEn(valor: unknown, min: number, max: number, entero = false): number | undefined {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return undefined;
  if (valor < min || valor > max) return undefined;
  if (entero && !Number.isInteger(valor)) return undefined;
  return valor;
}

/** `null` si `ajuste` no es un objeto válido con al menos un campo (contrato: `minProperties: 1`). */
function leerAjuste(valor: unknown): AjusteSolicitado | null {
  if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) return null;
  const crudo = valor as Record<string, unknown>;
  const claves = Object.keys(crudo);
  if (claves.length === 0 || claves.some((k) => !['lat', 'lng', 'rumbo'].includes(k))) return null;
  const lat = crudo['lat'] === undefined ? undefined : numeroEn(crudo['lat'], -90, 90);
  const lng = crudo['lng'] === undefined ? undefined : numeroEn(crudo['lng'], -180, 180);
  const rumbo = crudo['rumbo'] === undefined ? undefined : numeroEn(crudo['rumbo'], 0, 359, true);
  if (
    (crudo['lat'] !== undefined && lat === undefined) ||
    (crudo['lng'] !== undefined && lng === undefined) ||
    (crudo['rumbo'] !== undefined && rumbo === undefined)
  )
    return null;
  return {
    ...(lat !== undefined && { lat }),
    ...(lng !== undefined && { lng }),
    ...(rumbo !== undefined && { rumbo }),
  };
}

export function registrarRutasPropuestasPanel(
  app: Hono<VariablesPanel>,
  opciones: OpcionesRutasPropuestasPanel,
): void {
  const { datos, propuestas, reloj, paginaPublica } = opciones;
  const regenerar = async (obraId: string | undefined) => {
    if (paginaPublica && obraId) await regenerarInstantanea({ paginaPublica, reloj }, obraId);
  };

  const auditar = async (
    actor: PerfilPanel,
    accion: string,
    propuestaId: string,
    extra: {
      motivo?: string;
      notaInterna?: string | null;
      detalle: Readonly<Record<string, unknown>>;
    },
  ) => {
    const ahora = reloj.ahora();
    await datos.auditar({
      municipalidad_id: actor.municipalidadId,
      persona_id: actor.id,
      persona_nombre: actor.nombre,
      accion,
      elemento_tipo: 'propuesta',
      elemento_id: propuestaId,
      ...(extra.motivo !== undefined && { motivo: extra.motivo }),
      ...(extra.notaInterna !== undefined && { nota_interna: extra.notaInterna }),
      detalle: extra.detalle,
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn(ahora, actor),
    });
  };

  /** La foto revisada de la propuesta entra a la moderación como captura del punto (D-59, D-70). */
  const enviarFotoAModeracion = async (
    actor: ActorPanel,
    p: PropuestaPanel,
    puntoId: string,
  ): Promise<string | undefined> => {
    if (p.fotoEstado !== 'revisada' || !p.objeto) return undefined;
    const id = randomUUID();
    await propuestas.crearCapturaDePropuesta(actor, {
      id,
      puntoId,
      propuestaId: p.id,
      capturadaEn: p.capturadaEn,
      objeto: p.objeto,
      enviadaEn: reloj.ahora(),
      revisadaEn: reloj.ahora(),
    });
    return id;
  };

  app.get('/obras/:obraId/propuestas', async (c) => {
    const perfil = c.get('perfil');
    const obraId = c.req.param('obraId');
    if (!esUuid(obraId)) return problema(c, 404, 'obra_no_encontrada', 'Not Found');
    const contexto = await propuestas.contextoObra(perfil.municipalidadId, obraId);
    if (!contexto) return problema(c, 404, 'obra_no_encontrada', 'Not Found');
    const ahora = reloj.ahora();
    const area = (contexto.area ?? null) as AreaGeoJson | null;
    const cuarentenaDias = numeroVigente('fotos.cuarentena_max_dias');
    const avisoDias = numeroVigente('fotos.aviso_por_vencer_dias');

    const elementos = [];
    for (const p of await propuestas.colaPropuestas(perfil.municipalidadId, obraId)) {
      if (p.lat === null || p.lng === null || p.rumbo === null) continue;
      const ubicacion = { lat: p.lat, lng: p.lng };
      // FR-024, D-68: con el área cambiada se recalcula al vuelo y se guarda la marca. Solo
      // marca: la propuesta sigue en la cola y decide una persona.
      let marca = p.areaNoCumple;
      if (p.areaRevisar) {
        marca = area ? areaNoCumple(ubicacion, area, contexto.distanciaMaxM) : null;
        await propuestas.fijarAreaNoCumple(p.id, marca);
      }
      const pendiente = p.fotoEstado === 'en_cuarentena' || p.fotoEstado === 'revisada';
      const plazo = plazoFoto(p.capturadaEn, cuarentenaDias, avisoDias, ahora);
      const porVencer = pendiente && plazo.porVencer;
      const atrasada = propuestaAtrasada(p.creadaEn, p.atrasadaDias, ahora);
      const sugerido = motivoSugeridoPorArea(marca);
      elementos.push({
        orden: { id: p.id, porVencer, atrasada, creadaEn: p.creadaEn },
        vista: {
          id: p.id,
          lat: p.lat,
          lng: p.lng,
          rumbo: p.rumbo,
          rumboOrigen: p.rumboOrigen,
          motivo: p.motivoVecino ?? '',
          ...(p.fotoEstado === 'revisada' &&
            p.objeto && { fotoUrl: `/api/v1/panel/propuestas/${p.id}/foto` }),
          creadaEn: p.creadaEn.toISOString(),
          ...(p.duplicadoPuntoId
            ? { duplicadoDe: { tipo: 'punto', id: p.duplicadoPuntoId } }
            : p.duplicadoPropuestaId
              ? { duplicadoDe: { tipo: 'propuesta', id: p.duplicadoPropuestaId } }
              : {}),
          ...(marca && { areaNoCumple: marca }),
          ...(sugerido && { motivoSugerido: sugerido }),
          atrasada,
          ...(porVencer && { porVencer: plazo.borrarEn.toISOString().slice(0, 10) }),
          fotoVencida: p.fotoEstado === 'vencida' || p.fotoEstado === 'borrada',
          // Alternativa en texto del mapa: distancia al borde y si cae dentro.
          ...(area && {
            distanciaBordeM: Math.round(distanciaAlBordeM(ubicacion, area)),
            dentroDeLaObra: dentroDelArea(ubicacion, area),
          }),
        },
      });
    }
    elementos.sort((a, b) => compararCola(a.orden, b.orden));

    const limite = await propuestas.maximoPuntos(perfil.municipalidadId, obraId);
    const activos = contexto.puntos.filter((x) => x.estado === 'activo');
    return c.json({
      maximo: limite?.maximo ?? numeroVigente('obra.puntos_max_activos'),
      puntosActivos: activos.map((x) => ({
        id: x.id,
        codigo: x.codigo,
        nombrePublico: x.nombrePublico,
        lat: x.lat,
        lng: x.lng,
        rumbo: x.rumbo,
      })),
      // Para reactivar (FR-022): fuera del contrato base, aditivo.
      puntosInactivos: contexto.puntos
        .filter((x) => x.estado === 'inactivo')
        .map((x) => ({ id: x.id, codigo: x.codigo, nombrePublico: x.nombrePublico })),
      ...(contexto.area ? { area: contexto.area } : {}),
      propuestas: elementos.map((e) => e.vista),
    });
  });

  app.get('/propuestas/:propuestaId/foto', async (c) => {
    const perfil = c.get('perfil');
    const id = c.req.param('propuestaId');
    if (!esUuid(id) || !opciones.almacen) return NO_PROPUESTA(c);
    const p = await propuestas.propuestaParaDecidir(perfil.municipalidadId, id);
    if (!p || p.fotoEstado !== 'revisada' || !p.objeto) return NO_PROPUESTA(c);
    const bytes = await opciones.almacen.leer(p.objeto);
    if (!bytes) return NO_PROPUESTA(c);
    return new Response(Buffer.from(bytes), {
      status: 200,
      headers: {
        'Content-Type': /\.jpe?g$/i.test(p.objeto) ? 'image/jpeg' : 'image/webp',
        'Cache-Control': 'no-store',
      },
    });
  });

  app.post('/propuestas/:propuestaId/aprobar', async (c) => {
    const perfil = c.get('perfil');
    if (!puedeDecidirPropuesta(perfil.rol)) return NO_PERMISO(c);
    const id = c.req.param('propuestaId');
    if (!esUuid(id)) return NO_PROPUESTA(c);
    const cuerpo = await leerCuerpo(c);
    if (!cuerpo || typeof cuerpo['nombrePublico'] !== 'string') return INVALIDO(c);
    const ajuste = cuerpo['ajuste'] === undefined ? undefined : leerAjuste(cuerpo['ajuste']);
    if (ajuste === null) return INVALIDO(c);

    const p = await propuestas.propuestaParaDecidir(perfil.municipalidadId, id);
    if (!p) return NO_PROPUESTA(c);
    if (p.estado !== 'en_revision') return YA_DECIDIDA(c);
    if (p.lat === null || p.lng === null || p.rumbo === null) return YA_DECIDIDA(c);

    // FR-018 y D-64: el nombre es público, así que pasa por el filtro de datos personales.
    const nombre = nombrePublicoValido(
      cuerpo['nombrePublico'],
      (texto) => filtrarComentario(texto, 'es').comentario,
    );
    if (nombre === null) return problema(c, 422, 'nombre_invalido', 'Unprocessable Entity');

    let { lat, lng, rumbo } = { lat: p.lat, lng: p.lng, rumbo: p.rumbo };
    if (ajuste) {
      const contexto = await propuestas.contextoObra(perfil.municipalidadId, p.obraId);
      if (!contexto?.area) return INVALIDO(c);
      const r = aplicarAjuste(
        { lat, lng, rumbo },
        ajuste,
        contexto.area as AreaGeoJson,
        contexto.distanciaMaxM,
      );
      if (!r.ok) return problema(c, 422, r.codigo, 'Unprocessable Entity');
      ({ lat, lng, rumbo } = r);
    }

    const actor = actorActual(perfil, c.get('sesion'));
    const puntoId = randomUUID();
    const alta = await propuestas.crearPunto(actor, {
      id: puntoId,
      obraId: p.obraId,
      codigo: generarCodigoPunto(),
      nombrePublico: nombre,
      lat,
      lng,
      radioM: numeroVigente('captura.radio_validacion_m'),
      rumboRef: rumbo,
      inclinacionRef: p.inclinacion ?? 0,
    });
    if (alta === 'obra_en_maximo') return problema(c, 409, 'obra_en_maximo', 'Conflict');

    const ajustada = ajuste !== undefined;
    const decidida = await propuestas.decidirPropuesta(actor, id, {
      estado: ajustada ? 'ajustada' : 'aprobada',
      decididaEn: reloj.ahora(),
      puntoId,
      ...(ajustada && { ajuste: { lat, lng, rumbo } }),
    });
    if (!decidida) {
      // Otra persona decidió entre la lectura y el alta: el punto huérfano no queda activo.
      await propuestas.cambiarEstadoPunto(actor, puntoId, 'inactivo');
      return YA_DECIDIDA(c);
    }
    const capturaId = await enviarFotoAModeracion(actor, p, puntoId);
    await regenerar(p.obraId);
    await auditar(perfil, ajustada ? 'propuesta.ajustada' : 'propuesta.aprobada', id, {
      detalle: {
        obraId: p.obraId,
        puntoId,
        nombrePublico: nombre,
        ...(ajustada && {
          corregido: [
            ...(ajuste.lat !== undefined || ajuste.lng !== undefined ? ['ubicacion'] : []),
            ...(ajuste.rumbo !== undefined ? ['rumbo'] : []),
          ],
        }),
      },
    });
    return c.json({
      estado: ajustada ? 'ajustada' : 'aprobada',
      puntoId,
      ...(capturaId && { capturaId }),
    });
  });

  app.post('/propuestas/:propuestaId/fusionar', async (c) => {
    const perfil = c.get('perfil');
    if (!puedeDecidirPropuesta(perfil.rol)) return NO_PERMISO(c);
    const id = c.req.param('propuestaId');
    if (!esUuid(id)) return NO_PROPUESTA(c);
    const cuerpo = await leerCuerpo(c);
    const puntoId = cuerpo?.['puntoId'];
    if (typeof puntoId !== 'string' || !esUuid(puntoId)) return INVALIDO(c);

    const p = await propuestas.propuestaParaDecidir(perfil.municipalidadId, id);
    if (!p) return NO_PROPUESTA(c);
    if (p.estado !== 'en_revision') return YA_DECIDIDA(c);

    // FR-023: si el parecido es otra propuesta que sigue pendiente, se decide esa primero.
    if (p.duplicadoPropuestaId) {
      const otra = await propuestas.propuestaParaDecidir(
        perfil.municipalidadId,
        p.duplicadoPropuestaId,
      );
      if (otra?.estado === 'en_revision')
        return problema(c, 409, 'decidir_duplicado_primero', 'Conflict');
    }
    const contexto = await propuestas.contextoObra(perfil.municipalidadId, p.obraId);
    const punto = contexto?.puntos.find((x) => x.id === puntoId);
    if (!punto) return problema(c, 404, 'punto_no_encontrado', 'Not Found');
    if (punto.estado !== 'activo') return problema(c, 409, 'punto_inactivo', 'Conflict');

    const actor = actorActual(perfil, c.get('sesion'));
    const decidida = await propuestas.decidirPropuesta(actor, id, {
      estado: 'fusionada',
      decididaEn: reloj.ahora(),
      puntoId,
    });
    if (!decidida) return YA_DECIDIDA(c);
    const capturaId = await enviarFotoAModeracion(actor, p, puntoId);
    await auditar(perfil, 'propuesta.fusionada', id, { detalle: { obraId: p.obraId, puntoId } });
    return c.json({ estado: 'fusionada', puntoId, ...(capturaId && { capturaId }) });
  });

  app.post('/propuestas/:propuestaId/rechazar', async (c) => {
    const perfil = c.get('perfil');
    if (!puedeDecidirPropuesta(perfil.rol)) return NO_PERMISO(c);
    const id = c.req.param('propuestaId');
    if (!esUuid(id)) return NO_PROPUESTA(c);
    const cuerpo = await leerCuerpo(c);
    const motivo = cuerpo?.['motivo'];
    if (typeof motivo !== 'string' || !esMotivoRechazoPropuesta(motivo)) return INVALIDO(c);
    const notaCruda = cuerpo?.['nota'];
    if (notaCruda !== undefined && notaCruda !== null && typeof notaCruda !== 'string')
      return INVALIDO(c);

    const p = await propuestas.propuestaParaDecidir(perfil.municipalidadId, id);
    if (!p) return NO_PROPUESTA(c);
    if (p.estado !== 'en_revision') return YA_DECIDIDA(c);
    const nota = typeof notaCruda === 'string' && notaCruda.length > 0 ? notaCruda : null;
    const maxNota = numeroVigente('panel.nota_rechazo_max_caracteres', {
      municipalidad: p.notaRechazoMax,
    });
    if (nota !== null && nota.length > maxNota)
      return problema(c, 422, 'nota_muy_larga', 'Unprocessable Entity');

    // FR-009, como 004 D-52: la foto se borra antes de confirmar. Si falla, no hay cambio.
    if (p.objeto) {
      if (!opciones.almacen)
        return problema(c, 422, 'almacen_no_disponible', 'Unprocessable Entity');
      try {
        await opciones.almacen.borrar(p.objeto);
      } catch {
        return problema(c, 422, 'error_borrado', 'Unprocessable Entity');
      }
    }
    const actor = actorActual(perfil, c.get('sesion'));
    const decidida = await propuestas.decidirPropuesta(actor, id, {
      estado: 'rechazada',
      decididaEn: reloj.ahora(),
      motivoRechazo: motivo,
      notaInterna: nota,
    });
    if (!decidida) return YA_DECIDIDA(c);
    await auditar(perfil, 'propuesta.rechazada', id, {
      motivo,
      notaInterna: nota,
      detalle: { obraId: p.obraId },
    });
    return c.json({ estado: 'rechazada' });
  });

  // FR-022, D-65: desactivar conserva las fotos y el QR deja de aceptar capturas; reactivar pasa
  // por el disparador del máximo. Las dos son idempotentes.
  const cambiarEstado = (estado: 'activo' | 'inactivo') => async (c: Context) => {
    const perfil = (c as Context<VariablesPanel>).get('perfil');
    const sesion = (c as Context<VariablesPanel>).get('sesion');
    if (!puedeDecidirPropuesta(perfil.rol)) return NO_PERMISO(c);
    const puntoId = c.req.param('puntoId') ?? '';
    if (!esUuid(puntoId)) return problema(c, 404, 'punto_no_encontrado', 'Not Found');
    const r = await propuestas.cambiarEstadoPunto(actorActual(perfil, sesion), puntoId, estado);
    if (r === 'no_encontrado') return problema(c, 404, 'punto_no_encontrado', 'Not Found');
    if (r === 'obra_en_maximo') return problema(c, 409, 'obra_en_maximo', 'Conflict');
    await regenerar(await paginaPublica?.obraDePunto(puntoId).catch(() => undefined));
    const ahora = reloj.ahora();
    await datos.auditar({
      municipalidad_id: perfil.municipalidadId,
      persona_id: perfil.id,
      persona_nombre: perfil.nombre,
      accion: estado === 'inactivo' ? 'punto.desactivado' : 'punto.reactivado',
      elemento_tipo: 'punto',
      elemento_id: puntoId,
      detalle: {},
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn(ahora, perfil),
    });
    return c.body(null, 204);
  };
  app.post('/puntos/:puntoId/desactivar', cambiarEstado('inactivo'));
  app.post('/puntos/:puntoId/reactivar', cambiarEstado('activo'));

  // FR-026, D-66: solo administración; con el valor anterior y el nuevo en la auditoría.
  app.put('/obras/:obraId/puntos-max-activos', async (c) => {
    const perfil = c.get('perfil');
    const sesion = c.get('sesion');
    if (!puedeCambiarMaximoPuntos(perfil.rol) || perfil.cuentaDemo || perfil.funcionarioPrueba)
      return NO_PERMISO(c);
    const obraId = c.req.param('obraId');
    if (!esUuid(obraId)) return problema(c, 404, 'obra_no_encontrada', 'Not Found');
    const cuerpo = await leerCuerpo(c);
    const valor = cuerpo?.['valor'];
    if (typeof valor !== 'number') return INVALIDO(c);
    const actual = await propuestas.maximoPuntos(perfil.municipalidadId, obraId);
    if (!actual) return problema(c, 404, 'obra_no_encontrada', 'Not Found');
    const veredicto = validarMaximoPuntos(valor, actual.activos);
    if (veredicto === 'fuera_de_rango') return problema(c, 422, 'fuera_de_rango', 'Unprocessable');
    if (veredicto === 'maximo_bajo_activos')
      return problema(c, 409, 'maximo_bajo_activos', 'Conflict');
    const r = await propuestas.cambiarMaximoPuntos(
      actorActual(perfil, sesion),
      perfil.municipalidadId,
      obraId,
      valor,
    );
    if (r === 'fuera_de_rango') return problema(c, 422, 'fuera_de_rango', 'Unprocessable');
    if (r === 'maximo_bajo_activos') return problema(c, 409, 'maximo_bajo_activos', 'Conflict');
    const ahora = reloj.ahora();
    await datos.auditar({
      municipalidad_id: perfil.municipalidadId,
      persona_id: perfil.id,
      persona_nombre: perfil.nombre,
      accion: 'configuracion.cambiada',
      elemento_tipo: 'configuracion',
      elemento_id: obraId,
      detalle: { clave: 'obra.puntos_max_activos', anterior: actual.maximo, nuevo: valor, obraId },
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn(ahora, perfil),
    });
    return c.json({ valor, activos: actual.activos });
  });
}

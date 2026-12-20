import { caducada } from '../middleware/segundo-factor.js';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import {
  areaNoCumple,
  cuerpoEvento,
  lunesSemanaLima,
  numeroVigente,
  periodoDia,
  periodoSemana,
  ZONA_HORARIA_PAIS,
  RESERVA_VENCE_MS,
  semanaLimiteCupos,
  type AreaGeoJson,
} from '@obravecina/domain';
import type {
  ColaDeEnvios,
  IdentidadFuncionarios,
  RepositorioPanel,
  AlmacenFotos,
  ProveedorClaves,
  RegistroCron,
  Reloj,
  RepositorioCapturas,
  RepositorioCasos,
  RepositorioConservacion,
  RepositorioDetectores,
  RepositorioEventosProgramados,
  RepositorioHuellas,
  RepositorioPaginaPublica,
  RepositorioPropuestas,
  PlazoConservacion,
  RepositorioReducidas,
  ReductorImagenes,
} from '@obravecina/ports';
import { revisarCaptura, revisarPropuesta } from '../difuminado/revision.js';
import { problema } from '../problema.js';
import { regenerarInstantanea } from '../publica/regenerar.js';
import { borrarObjetosReducidos, reducirFoto } from '../publica/reducir.js';
import { origenDelPedido } from '../publica/origen.js';

/**
 * `POST /api/cron` (ADR 0009; research.md D-11; T027). Lo llama el workflow `cron.yml` cada
 * `cron.intervalo_horas`. Se protege solo:
 *
 * - compara `X-Cron-Secret` con `CRON_SECRET` en tiempo constante (sobre resúmenes SHA-256, para
 *   no revelar tampoco la longitud), antes de tocar la base;
 * - es idempotente: cada tarea corre una vez por ventana, aunque la app tenga varias instancias;
 * - tiene un límite de `cron.llamadas_max_ventana` llamadas por ventana.
 *
 * Si una tarea falla, suelta su reserva para que la próxima llamada la reintente, y la respuesta
 * es 500 para que el workflow lo muestre. Nunca devuelve el mensaje del error.
 */
export interface TareaCron {
  /** Identificador en minúsculas, único entre las tareas (`cron_tareas.tarea`). */
  readonly nombre: string;
  /**
   * Hace el trabajo de la ventana y dice cuántos elementos procesó. `contexto.origen` es el origen
   * público con el que se llamó al cron: las tareas que arman enlaces lo usan.
   */
  correr(ahora: Date, contexto?: ContextoCron): Promise<number>;
}

export interface ContextoCron {
  /** `https://host` sin ruta ni barra final. */
  readonly origen: string;
}

export interface OpcionesCron {
  /** `CRON_SECRET`. */
  readonly secreto: string;
  readonly reloj: Reloj;
  readonly registro: RegistroCron;
  readonly tareas: readonly TareaCron[];
}

type ResultadoTarea =
  | { readonly tarea: string; readonly estado: 'hecha'; readonly cantidad: number }
  | { readonly tarea: string; readonly estado: 'ya_hecha' | 'fallida' };

const HORA_MS = 3_600_000;
const DIA_MS = 86_400_000;

function resumen(texto: string): Buffer {
  return createHash('sha256').update(texto, 'utf8').digest();
}

export function tareaSesionesVencidas(
  identidad: IdentidadFuncionarios,
  datos: RepositorioPanel,
): TareaCron {
  return {
    nombre: 'sesiones_vencidas',
    correr: (ahora) =>
      identidad.purgarSesionesVencidas(ahora, async (id, inicio) => {
        const perfil = await datos.perfil(id);
        // La identidad también aloja cuentas ajenas al panel. Solo el servicio
        // determina el vencimiento de las que no son de funcionarios.
        if (!perfil) return false;
        return caducada(datos, perfil, inicio, ahora);
      }),
  };
}

/**
 * Reinicia la municipalidad de demostración cada `demo.reinicio_horas` (FR-026, FR-038). Con
 * `publica` (007 D-107), antes borra los objetos `reducidas/v-*` de la demostración: después del
 * reinicio la base vuelve a sembrar sus claves fijas y `pnpm demo:fotos` regenera las imágenes.
 */
export function tareaReinicioDemostracion(
  datos: Pick<RepositorioPanel, 'reiniciarDemostracion'>,
  publica?: {
    readonly reducidas: Pick<RepositorioReducidas, 'clavesDeDemostracion'>;
    readonly almacen: Pick<AlmacenFotos, 'borrar'>;
  },
): TareaCron {
  return {
    nombre: 'reinicio_demostracion',
    correr: async () => {
      if (publica) {
        for (const version of await publica.reducidas.clavesDeDemostracion()) {
          // Un objeto que no se pueda borrar no frena el reinicio: queda huérfano, sin fila que lo sirva.
          await borrarObjetosReducidos(publica.almacen, version).catch(() => {});
        }
      }
      return datos.reiniciarDemostracion();
    },
  };
}

/**
 * Regenera las instantáneas públicas que están `sucias` o que tienen más de `cron.intervalo_horas`
 * horas (D-94 camino 3; son las de la semana nueva de las metas). Idempotente, y una obra que
 * falla no frena a las demás. Devuelve cuántas obras se regeneraron.
 */
export function tareaPaginaPublica(deps: {
  readonly paginaPublica: RepositorioPaginaPublica;
  readonly reloj: Reloj;
}): TareaCron {
  return {
    nombre: 'pagina_publica',
    correr: async (ahora) => {
      const obras = await deps.paginaPublica.porRegenerar(
        ahora,
        numeroVigente('cron.intervalo_horas'),
      );
      let regeneradas = 0;
      for (const obraId of obras) {
        const r = await regenerarInstantanea(deps, obraId);
        if (r.estado === 'regenerada') regeneradas++;
      }
      return regeneradas;
    },
  };
}

/**
 * Genera las versiones livianas que faltan de fotos aprobadas antes de la 007 (D-96, FR-018), de a
 * `publica.reducidas_por_corrida` por ventana, y regenera la instantánea de cada obra tocada una
 * sola vez. Es idempotente: sin pendientes devuelve 0. Una foto cuyo objeto falta o cuyo
 * reductor falla no frena a las demás.
 */
export function tareaReducidas(deps: {
  readonly reducidas: RepositorioReducidas;
  readonly paginaPublica: RepositorioPaginaPublica;
  readonly almacen: AlmacenFotos;
  readonly reductor: ReductorImagenes;
  readonly reloj: Reloj;
}): TareaCron {
  return {
    nombre: 'reducidas',
    correr: async () => {
      const pendientes = await deps.reducidas.aprobadasSinReducida(
        numeroVigente('publica.reducidas_por_corrida'),
      );
      const obras = new Set<string>();
      let procesadas = 0;
      for (const { capturaId, objeto } of pendientes) {
        try {
          const r = await reducirFoto(deps, capturaId, objeto);
          if (r.estado !== 'creada') continue;
          procesadas++;
          const obraId = await deps.paginaPublica.obraDeCaptura(capturaId);
          if (obraId) obras.add(obraId);
        } catch {
          // La siguiente corrida la reintenta.
        }
      }
      for (const obraId of obras) await regenerarInstantanea(deps, obraId);
      return procesadas;
    },
  };
}

export interface OpcionesFotosConservacion {
  readonly conservacion: RepositorioConservacion;
  readonly paginaPublica: Pick<RepositorioPaginaPublica, 'marcarSucia'>;
  readonly datos: Pick<RepositorioPanel, 'auditar'>;
  readonly reloj: Reloj;
}

/**
 * Borra las fotos que cumplieron su plazo (009 D-143, FR-019): las sin moderar tras
 * `fotos.cuarentena_max_dias` y las aprobadas de obras terminadas tras
 * `fotos.aprobadas_tras_cierre_dias` (las obras activas o reabiertas no entran). Por obra y plazo
 * deja una entrada `fotos.borradas_por_plazo` (solo la cantidad, FR-020) y una fila en
 * `borrados_por_plazo` para el aviso del time-lapse, y marca sucia la instantánea pública. Va de
 * a `publica.reducidas_por_corrida` capturas; una que falla no frena a las demás y la siguiente
 * corrida la retoma (cada paso del borrado es idempotente).
 */
export function tareaFotosConservacion(opciones: OpcionesFotosConservacion): TareaCron {
  return {
    nombre: 'fotos_conservacion',
    async correr(ahora) {
      const vencidas = await opciones.conservacion.vencidas(
        ahora,
        numeroVigente('publica.reducidas_por_corrida'),
      );
      const grupos = new Map<
        string,
        { obraId: string; municipalidadId: string; plazo: PlazoConservacion; cantidad: number }
      >();
      let borradas = 0;
      for (const v of vencidas) {
        try {
          if (!(await opciones.conservacion.borrarCaptura(v.capturaId))) continue;
        } catch {
          continue;
        }
        borradas++;
        const clave = `${v.obraId}|${v.plazo}`;
        const previo = grupos.get(clave);
        grupos.set(clave, {
          obraId: v.obraId,
          municipalidadId: v.municipalidadId,
          plazo: v.plazo,
          cantidad: (previo?.cantidad ?? 0) + 1,
        });
      }
      const fin = new Date(ahora);
      fin.setUTCFullYear(fin.getUTCFullYear() + numeroVigente('auditoria.conservacion_anios'));
      const sucias = new Set<string>();
      for (const g of grupos.values()) {
        await opciones.conservacion.registrarBorrado(g.obraId, g.plazo, g.cantidad, ahora);
        await opciones.datos.auditar({
          municipalidad_id: g.municipalidadId,
          persona_id: 'sistema',
          persona_nombre: 'Sistema',
          accion: 'fotos.borradas_por_plazo',
          elemento_tipo: 'foto',
          elemento_id: g.obraId,
          detalle: { obraId: g.obraId, plazo: g.plazo, cantidad: g.cantidad },
          creada_en: ahora.toISOString(),
          anonimizar_en: fin.toISOString(),
        });
        sucias.add(g.obraId);
      }
      for (const obraId of sucias) await opciones.paginaPublica.marcarSucia(obraId, ahora);
      return borradas;
    },
  };
}

/** Anula persona_id y persona_nombre de entradas de auditoría vencidas (FR-032, SC-009). */
export function tareaAnonimizarAuditoria(
  datos: Pick<RepositorioPanel, 'anonimizarAuditoria'>,
): TareaCron {
  return {
    nombre: 'anonimizar_auditoria',
    correr: (ahora) => datos.anonimizarAuditoria(ahora),
  };
}

/** Borra las claves de los identificadores anónimos cuyo plazo pasó (D-07; FR-017). */
export function tareaClavesVencidas(claves: ProveedorClaves): TareaCron {
  return { nombre: 'claves_vencidas', correr: (ahora) => claves.borrarVencidas(ahora) };
}

/**
 * Borra huellas y, junto con `claves_vencidas`, las claves `huella_red_dia` cuyo plazo
 * `opinion.huella_red_horas` ya pasó (FR-019).
 */
export function tareaHuellasVencidas(
  huellas: RepositorioHuellas,
  claves: ProveedorClaves,
): TareaCron {
  return {
    nombre: 'huellas_vencidas',
    async correr(ahora) {
      const borradas = await huellas.borrarVencidas(ahora);
      await claves.borrarVencidas(ahora);
      return borradas;
    },
  };
}

/**
 * Pasa a `vencida` las reservas que no recibieron su archivo a los 15 min (T047; data-model.md,
 * transiciones de `capturas`). Como el cron corre cada `cron.intervalo_horas`, una reserva puede
 * seguir `reservada` hasta ese intervalo más 15 min; mientras tanto el teléfono puede reintentar.
 */
export function tareaReservasVencidas(capturas: RepositorioCapturas): TareaCron {
  return {
    nombre: 'reservas_vencidas',
    correr: (ahora) => capturas.vencerReservas(new Date(ahora.getTime() - RESERVA_VENCE_MS)),
  };
}

/** Lote máximo de la revisión pendiente (D-38). El pedido de Amplify corta a los 60 s. */
export const LIMITE_REVISION_MS = 50_000;

export interface OpcionesRevisionesPendientes {
  readonly capturas: RepositorioCapturas;
  readonly almacen: AlmacenFotos;
  readonly reloj: Reloj;
  readonly detectores?: RepositorioDetectores;
  /** En las pruebas, sustituye la revisión real y puede avanzar el reloj. */
  readonly revisar?: (id: string) => Promise<void>;
}

/**
 * Reintenta las capturas que quedaron en cuarentena sin revisar (T036; D-38; FR-009).
 * El lote se detiene antes de empezar otra foto cuando ya pasaron 50 s.
 */
export function tareaRevisionesPendientes(opciones: OpcionesRevisionesPendientes): TareaCron {
  return {
    nombre: 'revisiones_pendientes',
    async correr(ahora) {
      const limite = ahora.getTime() + LIMITE_REVISION_MS;
      const pendientes = await opciones.capturas.pendientesRevision();
      let hechas = 0;
      for (const captura of pendientes) {
        if (opciones.reloj.ahora().getTime() >= limite) break;
        if (opciones.revisar) await opciones.revisar(captura.id);
        else await revisarCaptura(captura.id, opciones);
        const despues = await opciones.capturas.obtener(captura.id);
        if (despues?.estado === 'revisada') hechas++;
      }
      return hechas;
    },
  };
}

/**
 * Borra las reservas de propuesta que no se confirmaron en `RESERVA_VENCE_MS`, con su foto de la
 * cuarentena (005 D-67). Una reserva no gastó cupo, así que borrarla no cambia nada para nadie.
 * Idempotente: lo ya borrado no vuelve a aparecer.
 */
export function tareaPropuestasVencidas(
  propuestas: RepositorioPropuestas,
  almacen: AlmacenFotos,
): TareaCron {
  return {
    nombre: 'propuestas_vencidas',
    async correr(ahora) {
      const objetos = await propuestas.vencerReservas(new Date(ahora.getTime() - RESERVA_VENCE_MS));
      for (const objeto of objetos) await almacen.borrar(objeto);
      return objetos.length;
    },
  };
}

/**
 * Borra los cupos semanales más viejos que `propuesta.cupo_retencion_semanas` (005 D-61, FR-019).
 * Idempotente: una segunda pasada no encuentra nada que borrar.
 */
export function tareaCuposPropuestaVencidos(propuestas: RepositorioPropuestas): TareaCron {
  return {
    nombre: 'cupos_propuesta_vencidos',
    correr: (ahora) =>
      propuestas.borrarCuposAnteriores(
        semanaLimiteCupos(ahora, numeroVigente('propuesta.cupo_retencion_semanas')),
      ),
  };
}

/**
 * Mantenimiento de los casos (006 FR-012, FR-014, FR-026): cierra los `respondido` sin reacción tras
 * `caso.cierre_sin_reaccion_dias` (el cierre fija `borrar_en` con `caso.retencion_dias`), borra en
 * cascada los casos con `borrar_en` vencido y los cupos de días anteriores. Las preguntas frecuentes
 * no dependen del caso y siguen. Idempotente: una segunda pasada no encuentra nada que hacer.
 */
export function tareaCasos(casos: RepositorioCasos): TareaCron {
  return {
    nombre: 'casos',
    async correr(ahora) {
      const cerrados = await casos.cerrarSinReaccion(
        new Date(ahora.getTime() - numeroVigente('caso.cierre_sin_reaccion_dias') * DIA_MS),
      );
      const borrados = await casos.borrarVencidos(ahora);
      const cupos = await casos.borrarCuposAnteriores(periodoDia(ahora, ZONA_HORARIA_PAIS));
      return cerrados + borrados + cupos;
    },
  };
}

/**
 * Recalcula `area_no_cumple` de las propuestas que marcó el cambio de área de su obra, sin
 * rechazarlas (005 FR-024, D-68). Idempotente: al recalcular baja `area_revisar`.
 */
export function tareaAreaPropuestas(propuestas: RepositorioPropuestas): TareaCron {
  return {
    nombre: 'propuestas_area_revisada',
    async correr() {
      const pendientes = await propuestas.areaPorRevisar();
      for (const p of pendientes) {
        const resultado = p.area
          ? areaNoCumple({ lat: p.lat, lng: p.lng }, p.area as AreaGeoJson, p.distanciaMaxM)
          : null;
        await propuestas.fijarAreaNoCumple(p.id, resultado);
      }
      return pendientes.length;
    },
  };
}

/**
 * Archiva las propuestas decididas hace más de `propuesta.codigo_consulta_dias` días: anula
 * ubicación, rumbo, inclinación y motivo del vecino y fija `archivada_en` (005 D-69, FR-025). El
 * estado y el enlace al punto se conservan para que el código siga respondiendo. Idempotente: las
 * ya archivadas no vuelven a entrar.
 */
export function tareaPropuestasArchivadas(propuestas: RepositorioPropuestas): TareaCron {
  return {
    nombre: 'propuestas_archivadas',
    correr: (ahora) =>
      propuestas.archivarDecididas(
        new Date(ahora.getTime() - numeroVigente('propuesta.codigo_consulta_dias') * DIA_MS),
        ahora,
      ),
  };
}

export interface OpcionesFotosPropuestaVencidas {
  readonly propuestas: RepositorioPropuestas;
  readonly almacen: AlmacenFotos;
  readonly datos: Pick<RepositorioPanel, 'auditar'>;
}

/**
 * Borra la foto de la propuesta que pasó `fotos.cuarentena_max_dias` sin decisión (005 D-70,
 * 009 FR-019). La propuesta sigue en revisión, con «Foto vencida». Deja una fila de auditoría
 * `fotos.borradas_por_plazo` por obra. Idempotente: la foto marcada no vuelve a aparecer.
 */
export function tareaFotosPropuestaVencidas(opciones: OpcionesFotosPropuestaVencidas): TareaCron {
  return {
    nombre: 'fotos_propuesta_vencidas',
    async correr(ahora) {
      const antesDe = new Date(
        ahora.getTime() - numeroVigente('fotos.cuarentena_max_dias') * DIA_MS,
      );
      const porObra = new Map<string, { municipalidadId: string; cantidad: number }>();
      let borradas = 0;
      for (const f of await opciones.propuestas.fotosPorVencer(antesDe)) {
        await opciones.almacen.borrar(f.objeto);
        await opciones.propuestas.marcarFotoVencida(f.id);
        borradas++;
        const previo = porObra.get(f.obraId);
        porObra.set(f.obraId, {
          municipalidadId: f.municipalidadId,
          cantidad: (previo?.cantidad ?? 0) + 1,
        });
      }
      const fin = new Date(ahora);
      fin.setUTCFullYear(fin.getUTCFullYear() + numeroVigente('auditoria.conservacion_anios'));
      for (const [obraId, { municipalidadId, cantidad }] of porObra) {
        await opciones.datos.auditar({
          municipalidad_id: municipalidadId,
          persona_id: 'sistema',
          persona_nombre: 'Sistema',
          accion: 'fotos.borradas_por_plazo',
          elemento_tipo: 'foto',
          elemento_id: obraId,
          detalle: { obraId, cantidad, origen: 'propuesta' },
          creada_en: ahora.toISOString(),
          anonimizar_en: fin.toISOString(),
        });
      }
      return borradas;
    },
  };
}

export interface OpcionesRevisionesPropuestas {
  readonly propuestas: RepositorioPropuestas;
  readonly almacen: AlmacenFotos;
  readonly reloj: Reloj;
  readonly detectores?: RepositorioDetectores;
  /** En las pruebas, sustituye la revisión real. */
  readonly revisar?: (id: string, objeto: string) => Promise<boolean>;
}

/** Reintenta la revisión de las fotos de propuesta que quedaron en la cuarentena (005 FR-002). */
export function tareaRevisionesPropuestas(opciones: OpcionesRevisionesPropuestas): TareaCron {
  return {
    nombre: 'revisiones_propuestas',
    async correr(ahora) {
      const limite = ahora.getTime() + LIMITE_REVISION_MS;
      let hechas = 0;
      for (const p of await opciones.propuestas.pendientesRevision()) {
        if (opciones.reloj.ahora().getTime() >= limite) break;
        const ok = opciones.revisar
          ? await opciones.revisar(p.id, p.objeto)
          : await revisarPropuesta(p.id, p.objeto, opciones);
        if (ok) hechas++;
      }
      return hechas;
    },
  };
}

/**
 * Reintentos de webhooks y limpieza de límites (008 FR-011, FR-021; D-129). Drena los envíos
 * vencidos con la cola de la nube y borra los contadores de límites de más de un día. Sin cola
 * (webhooks no montados) solo limpia. Va después de las tareas que emiten eventos, para que los
 * que acaban de nacer salgan en la misma corrida.
 */
export function tareaWebhooks(deps: {
  readonly cola?: Pick<ColaDeEnvios, 'drenar'>;
  readonly programados: Pick<RepositorioEventosProgramados, 'limpiarContadores'>;
}): TareaCron {
  return {
    nombre: 'webhooks',
    correr: async (ahora) => {
      const cerrados = deps.cola ? await deps.cola.drenar(ahora) : 0;
      const borrados = await deps.programados.limpiarContadores(new Date(ahora.getTime() - DIA_MS));
      return cerrados + borrados;
    },
  };
}

const sinBarra = (origen: string) => origen.replace(/\/+$/, '');

/**
 * `punto.sin_fotos` (008 FR-012; D-129): un evento por punto activo que cumple
 * `panel.punto_sin_fotos_dias` días sin fotos aprobadas (o sin ninguna desde que existe). Una vez:
 * el aviso queda guardado hasta que se apruebe otra foto, y el número del aviso entra en la clave
 * (`punto:<id>:sin_fotos:<n>`), así que repetir la corrida no duplica nada.
 */
export function tareaWebhooksPuntoSinFotos(deps: {
  readonly programados: Pick<RepositorioEventosProgramados, 'puntosActivos' | 'emitir'>;
  /** Origen para los enlaces cuando el cron no lo trae. */
  readonly origen?: string;
}): TareaCron {
  return {
    nombre: 'webhooks_punto_sin_fotos',
    correr: async (ahora, contexto) => {
      const origen = sinBarra(contexto?.origen ?? deps.origen ?? '');
      const limiteDias = numeroVigente('panel.punto_sin_fotos_dias');
      let emitidos = 0;
      for (const p of await deps.programados.puntosActivos()) {
        if (p.avisado) continue;
        const referencia = p.ultimaFotoEn ?? p.creadoEn;
        const dias = Math.floor((ahora.getTime() - referencia.getTime()) / DIA_MS);
        if (dias < limiteDias) continue;
        const n = p.avisosEmitidos + 1;
        const cuerpo = cuerpoEvento('punto.sin_fotos', {
          id: randomUUID(),
          creadoEn: ahora.toISOString(),
          cui: p.cui,
          enlace: `${origen}/api/v1/obras/${encodeURIComponent(p.cui)}/puntos/${p.codigo}/time-lapse`,
          punto: { codigo: p.codigo, nombre_publico: p.nombrePublico },
          dias_sin_fotos: dias,
          ultima_foto_en: p.ultimaFotoEn ? p.ultimaFotoEn.toISOString() : null,
        });
        const id = await deps.programados.emitir({
          municipalidadId: p.municipalidadId,
          tipo: 'punto.sin_fotos',
          clave: `punto:${p.puntoId}:sin_fotos:${n}`,
          cuerpo: { ...cuerpo },
          obraId: p.obraId,
          puntoId: p.puntoId,
          nAviso: n,
        });
        if (id !== null) emitidos++;
      }
      return emitidos;
    },
  };
}

const MS_SEMANA = 7 * DIA_MS;

/**
 * `resumen.semanal` (008 FR-013; D-129): en la primera corrida desde el lunes 00:00 (zona del país)
 * deja un evento por obra visible con la semana anterior. La clave
 * (`resumen:<obra>:<año>-W<semana>`) hace idempotente la tarea: las demás corridas de la semana no
 * escriben nada. Las cifras salen de la instantánea pública (nunca de datos privados) y el ánimo
 * respeta `opinion.minimo_publicar`.
 */
export function tareaWebhooksResumenSemanal(deps: {
  readonly programados: Pick<RepositorioEventosProgramados, 'obrasVisibles' | 'emitir'>;
  readonly paginaPublica: RepositorioPaginaPublica;
  readonly reloj: Reloj;
  readonly origen?: string;
}): TareaCron {
  return {
    nombre: 'webhooks_resumen_semanal',
    correr: async (ahora, contexto) => {
      const origen = sinBarra(contexto?.origen ?? deps.origen ?? '');
      const lunesActual = Date.parse(`${lunesSemanaLima(ahora)}T12:00:00Z`);
      const desde = new Date(lunesActual - MS_SEMANA).toISOString().slice(0, 10);
      const hasta = new Date(lunesActual - DIA_MS).toISOString().slice(0, 10);
      const semana = periodoSemana(new Date(`${desde}T12:00:00Z`), ZONA_HORARIA_PAIS);
      const enSemana = (iso: string) => {
        const dia = periodoDia(new Date(iso), ZONA_HORARIA_PAIS);
        return dia >= desde && dia <= hasta;
      };
      const minimoPublicar = numeroVigente('opinion.minimo_publicar');

      let emitidos = 0;
      for (const obra of await deps.programados.obrasVisibles()) {
        const fila =
          (await deps.paginaPublica.leer(obra.cui)) ??
          (await regenerarInstantanea(deps, obra.obraId)).fila;
        if (!fila) continue;
        const inst = fila.datos;
        const r = inst.resultado;
        const cuerpo = cuerpoEvento('resumen.semanal', {
          id: randomUUID(),
          creadoEn: ahora.toISOString(),
          cui: obra.cui,
          enlace: `${origen}/api/v1/obras/${encodeURIComponent(obra.cui)}/resumen`,
          semana,
          desde,
          hasta,
          animo: { base: r.base, promedio: r.promedio, distribucion: r.distribucion },
          minimoPublicar,
          fotos_aprobadas: inst.puntos.reduce(
            (n, p) => n + p.cuadros.filter((c) => enSemana(c.capturadaEn)).length,
            0,
          ),
          respuestas_publicadas: inst.respuestas.filter((x) => enSemana(x.publicadaEn)).length,
        });
        const id = await deps.programados.emitir({
          municipalidadId: obra.municipalidadId,
          tipo: 'resumen.semanal',
          clave: `resumen:${obra.obraId}:${semana}`,
          cuerpo: { ...cuerpo },
          obraId: obra.obraId,
          puntoId: null,
        });
        if (id !== null) emitidos++;
      }
      return emitidos;
    },
  };
}

export function crearRutaCron(opciones: OpcionesCron) {
  if (!opciones.secreto) throw new Error('Falta CRON_SECRET');
  const esperado = resumen(opciones.secreto);
  const intervaloMs = numeroVigente('cron.intervalo_horas') * HORA_MS;
  const maxLlamadas = numeroVigente('cron.llamadas_max_ventana');

  return new Hono().post('/', async (c) => {
    const dado = c.req.header('X-Cron-Secret') ?? '';
    if (!timingSafeEqual(resumen(dado), esperado) || dado === '') {
      return problema(c, 401, 'sin_secreto', 'Unauthorized');
    }

    const ahora = opciones.reloj.ahora();
    const inicio = Math.floor(ahora.getTime() / intervaloMs) * intervaloMs;
    const ventana = new Date(inicio);

    const llamadas = await opciones.registro.registrarLlamada(ventana);
    if (llamadas > maxLlamadas) {
      c.header('Retry-After', String(Math.ceil((inicio + intervaloMs - ahora.getTime()) / 1000)));
      return problema(c, 429, 'limite_cron', 'Too Many Requests');
    }
    await opciones.registro.borrarAnteriores(ventana);

    const resultados: ResultadoTarea[] = [];
    for (const tarea of opciones.tareas) {
      if (!(await opciones.registro.reservarTarea(tarea.nombre, ventana))) {
        resultados.push({ tarea: tarea.nombre, estado: 'ya_hecha' });
        continue;
      }
      try {
        const cantidad = await tarea.correr(ahora, { origen: origenDelPedido(c.req.raw) });
        resultados.push({ tarea: tarea.nombre, estado: 'hecha', cantidad });
      } catch {
        await opciones.registro.liberarTarea(tarea.nombre, ventana);
        resultados.push({ tarea: tarea.nombre, estado: 'fallida' });
      }
    }

    const fallo = resultados.some((r) => r.estado === 'fallida');
    return c.json({ ventana: ventana.toISOString(), tareas: resultados }, fallo ? 500 : 200);
  });
}

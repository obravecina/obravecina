import { randomUUID } from 'node:crypto';
import type { Context, Hono } from 'hono';
import {
  ALCANCES,
  CUI_PATRON_DEMO,
  CUI_PATRON_PE,
  TAMANO_TRAMO_CSV,
  filaAObra,
  generarClaveCliente,
  hashClave,
  leerCsvObras,
  numeroVigente,
  prefijoClave,
  problema as armarProblema,
  puedeAdministrar,
  rechazoDeFila,
  tramo,
  type ErrorCampo,
  type IdiomaProblema,
} from '@obravecina/domain';
import type {
  AlcanceClaveApi,
  CargaCsvDatos,
  ClaveApiDatos,
  ColaDeEnvios,
  FilaLoteObras,
  PerfilPanel,
  RechazoFilaCsv,
  Reloj,
  RepositorioCargasCsv,
  RepositorioClavesApi,
  RepositorioPanel,
  RepositorioWebhooks,
  SuscripcionWebhookDatos,
} from '@obravecina/ports';
import { catalogo } from '../../i18n/index.js';
import type { VariablesPanel } from '../../middleware/segundo-factor.js';
import { idiomaDe, problema } from '../../problema.js';
import { actorActual, anonimizarEn } from './panel.casos.js';
import { esUuid } from './validacion.js';

/**
 * Claves de cliente de la API en el panel (008 US1; FR-021, FR-023, FR-025). Solo administración.
 * La clave en claro sale una sola vez, en la respuesta que la crea o la rota; después solo se ve
 * el `prefijo`. Revocar desactiva las suscripciones que creó la clave (data-model.md
 * `suscripciones_webhook.estado`). La auditoría usa `elemento_tipo = configuracion`: es el tipo
 * existente más cercano y no pide migración.
 */
export interface OpcionesRutasIntegracionPanel {
  readonly datos: Pick<RepositorioPanel, 'auditar'>;
  readonly claves: RepositorioClavesApi;
  /**
   * Suscripciones y envíos. Con solo `desactivarDeClave` (revocar una clave) no hay pantalla de
   * envíos; con el repositorio completo, sí.
   */
  readonly webhooks?: Pick<RepositorioWebhooks, 'desactivarDeClave'> &
    Partial<
      Pick<
        RepositorioWebhooks,
        'listarSuscripciones' | 'desactivarSuscripcion' | 'fallidos' | 'reintentar'
      >
    >;
  /** Cargas del CSV de obras (US4; FR-016, FR-017). Sin esto no hay rutas de carga. */
  readonly cargasCsv?: RepositorioCargasCsv;
  /** Contenido de `plantilla-obras.csv` (va dentro del bundle, como `htmlInsertar`). */
  readonly plantillaCsv?: string;
  /** Para sacar enseguida el envío que una administradora reintenta a mano. */
  readonly cola?: Pick<ColaDeEnvios, 'avisar'>;
  readonly reloj: Reloj;
}

const PROHIBIDO = (c: Context) => problema(c, 403, 'prohibido', 'Forbidden');
const NO_ENCONTRADO = (c: Context) => problema(c, 404, 'no_encontrado', 'Not Found');
const INVALIDO = (c: Context) => problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');

const NOMBRE_MAX = 80;
/** Tope del archivo CSV (FR-016): holgado para unos miles de obras con su polígono. */
const CSV_MAX_BYTES = 5 * 1024 * 1024;
/** Cuántos envíos fallidos muestra la pantalla: los más recientes. */
const FALLIDOS_MAX = 100;

const vistaSuscripcion = (s: SuscripcionWebhookDatos, ahora: Date) => ({
  id: s.id,
  url: s.url,
  tipos: s.tipos,
  estado: s.estado,
  creadaEn: s.creadaEn.toISOString(),
  rotacionHasta:
    s.secretoAnteriorHasta && s.secretoAnteriorHasta.getTime() > ahora.getTime()
      ? s.secretoAnteriorHasta.toISOString()
      : null,
});

const vista = (k: ClaveApiDatos) => ({
  id: k.id,
  nombre: k.nombre,
  prefijo: k.prefijo,
  alcances: k.alcances,
  estado: k.estado,
  creadaEn: k.creadaEn.toISOString(),
  revocadaEn: k.revocadaEn ? k.revocadaEn.toISOString() : null,
  reemplazadaPor: k.reemplazadaPor,
  ultimoUsoEn: k.ultimoUsoEn ? k.ultimoUsoEn.toISOString() : null,
});

const puede = (p: PerfilPanel) => puedeAdministrar(p.rol) && !p.funcionarioPrueba;

/** Una clave nueva con su prefijo y su hash; la clave en claro no se guarda en ningún lado. */
async function nuevaClave(perfil: PerfilPanel) {
  const entorno = perfil.cuentaDemo || perfil.municipioDemo ? 'demo' : 'prod';
  const clave = generarClaveCliente(entorno);
  const prefijo = prefijoClave(clave);
  if (prefijo === null) throw new Error('La clave generada no tiene prefijo');
  const hashHex = Buffer.from(await hashClave(clave)).toString('hex');
  return { clave, prefijo, hashHex };
}

export function registrarRutasIntegracionPanel(
  app: Hono<VariablesPanel>,
  o: OpcionesRutasIntegracionPanel,
) {
  const { datos, claves, webhooks, cola, cargasCsv, plantillaCsv, reloj } = o;

  const auditar = (perfil: PerfilPanel, accion: string, claveId: string, detalle: object) => {
    const ahora = reloj.ahora();
    return datos.auditar({
      municipalidad_id: perfil.municipalidadId,
      persona_id: perfil.id,
      persona_nombre: perfil.nombre,
      accion,
      elemento_tipo: 'configuracion',
      elemento_id: claveId,
      detalle: detalle as Readonly<Record<string, unknown>>,
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn(ahora, perfil),
    });
  };

  app.get('/integracion/claves', async (c) => {
    const perfil = c.get('perfil');
    if (!puede(perfil)) return PROHIBIDO(c);
    return c.json((await claves.listar(perfil.municipalidadId)).map(vista));
  });

  app.post('/integracion/claves', async (c) => {
    const perfil = c.get('perfil');
    if (!puede(perfil)) return PROHIBIDO(c);
    if (c.req.header('content-type')?.split(';')[0] !== 'application/json') return INVALIDO(c);
    const cuerpo: unknown = await c.req.json().catch(() => null);
    if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) return INVALIDO(c);
    const { nombre: nombreRaw, alcances: alcancesRaw } = cuerpo as Record<string, unknown>;
    const nombre = typeof nombreRaw === 'string' ? nombreRaw.trim() : '';
    if (nombre.length < 1 || nombre.length > NOMBRE_MAX) return INVALIDO(c);
    if (
      !Array.isArray(alcancesRaw) ||
      alcancesRaw.length < 1 ||
      !alcancesRaw.every(
        (a) => typeof a === 'string' && (ALCANCES as readonly string[]).includes(a),
      )
    )
      return INVALIDO(c);
    const alcances = [...new Set(alcancesRaw as AlcanceClaveApi[])];

    const { clave, prefijo, hashHex } = await nuevaClave(perfil);
    const creada = await claves.crear({
      municipalidadId: perfil.municipalidadId,
      nombre,
      prefijo,
      hashHex,
      alcances,
      creadaPor: perfil.id,
      creadaEn: reloj.ahora(),
    });
    await auditar(perfil, 'clave_api.creada', creada.id, { nombre, alcances, prefijo });
    return c.json({ ...vista(creada), clave }, 201);
  });

  app.post('/integracion/claves/:id/rotar', async (c) => {
    const perfil = c.get('perfil');
    if (!puede(perfil)) return PROHIBIDO(c);
    const id = c.req.param('id');
    if (!esUuid(id)) return NO_ENCONTRADO(c);
    const actual = (await claves.listar(perfil.municipalidadId)).find((k) => k.id === id);
    if (!actual || actual.estado !== 'activa') return NO_ENCONTRADO(c);

    const { clave, prefijo, hashHex } = await nuevaClave(perfil);
    const nueva = await claves.rotar(perfil.municipalidadId, id, {
      nombre: actual.nombre,
      prefijo,
      hashHex,
      creadaPor: perfil.id,
      creadaEn: reloj.ahora(),
    });
    if (!nueva) return NO_ENCONTRADO(c);
    await auditar(perfil, 'clave_api.rotada', id, {
      nombre: nueva.nombre,
      prefijo,
      reemplazadaPor: nueva.id,
    });
    return c.json({ ...vista(nueva), clave });
  });

  app.post('/integracion/claves/:id/revocar', async (c) => {
    const perfil = c.get('perfil');
    if (!puede(perfil)) return PROHIBIDO(c);
    const id = c.req.param('id');
    if (!esUuid(id)) return NO_ENCONTRADO(c);
    const actual = (await claves.listar(perfil.municipalidadId)).find((k) => k.id === id);
    if (!actual || !(await claves.revocar(perfil.municipalidadId, id, reloj.ahora())))
      return NO_ENCONTRADO(c);
    const desactivadas = webhooks ? await webhooks.desactivarDeClave(id) : 0;
    await auditar(perfil, 'clave_api.revocada', id, {
      nombre: actual.nombre,
      prefijo: actual.prefijo,
      suscripcionesDesactivadas: desactivadas,
    });
    return c.body(null, 204);
  });
  // Suscripciones y envíos fallidos (US3; FR-011, FR-021, FR-022). Solo administración; nunca
  // devuelven secretos ni cuerpos de eventos.
  if (webhooks?.listarSuscripciones && webhooks.desactivarSuscripcion) {
    const listar = webhooks.listarSuscripciones.bind(webhooks);
    const desactivar = webhooks.desactivarSuscripcion.bind(webhooks);

    app.get('/integracion/suscripciones', async (c) => {
      const perfil = c.get('perfil');
      if (!puede(perfil)) return PROHIBIDO(c);
      const ahora = reloj.ahora();
      const lista = await listar(perfil.municipalidadId);
      return c.json(lista.map((x) => vistaSuscripcion(x, ahora)));
    });

    app.post('/integracion/suscripciones/:id/desactivar', async (c) => {
      const perfil = c.get('perfil');
      if (!puede(perfil)) return PROHIBIDO(c);
      const id = c.req.param('id');
      if (!esUuid(id)) return NO_ENCONTRADO(c);
      if (!(await desactivar(perfil.municipalidadId, id))) return NO_ENCONTRADO(c);
      await auditar(perfil, 'suscripcion.desactivada', id, { origen: 'panel' });
      return c.body(null, 204);
    });
  }

  if (webhooks?.fallidos && webhooks.reintentar) {
    const fallidos = webhooks.fallidos.bind(webhooks);
    const reintentar = webhooks.reintentar.bind(webhooks);

    app.get('/integracion/envios-fallidos', async (c) => {
      const perfil = c.get('perfil');
      if (!puede(perfil)) return PROHIBIDO(c);
      const lista = await fallidos(perfil.municipalidadId, FALLIDOS_MAX);
      return c.json(
        lista.map((e) => ({
          id: e.id,
          eventoId: e.eventoId,
          suscripcionId: e.suscripcionId,
          tipo: e.tipo,
          intentos: e.intentos,
          ultimoCodigo: e.ultimoCodigo,
          ultimoMotivo: e.ultimoMotivo,
          creadoEn: e.creadoEn.toISOString(),
        })),
      );
    });

    app.post('/integracion/envios/:id/reintentar', async (c) => {
      const perfil = c.get('perfil');
      if (!puede(perfil)) return PROHIBIDO(c);
      const id = c.req.param('id');
      if (!esUuid(id)) return NO_ENCONTRADO(c);
      const envio = (await fallidos(perfil.municipalidadId, FALLIDOS_MAX)).find((e) => e.id === id);
      if (!envio || !(await reintentar(perfil.municipalidadId, id, reloj.ahora())))
        return NO_ENCONTRADO(c);
      await auditar(perfil, 'envio.reintentado', id, {
        eventoId: envio.eventoId,
        tipo: envio.tipo,
      });
      // Sacarlo ya; si la cola falla, el envío queda pendiente y lo toma el cron.
      if (cola) await cola.avisar([envio.eventoId]).catch(() => undefined);
      return c.body(null, 204);
    });
  }

  if (cargasCsv)
    registrarCargasCsv(app, {
      cargas: cargasCsv,
      reloj,
      auditar,
      ...(plantillaCsv !== undefined && { plantillaCsv }),
    });
}

interface OpcionesCargasCsv {
  readonly cargas: RepositorioCargasCsv;
  readonly reloj: Reloj;
  readonly plantillaCsv?: string;
  readonly auditar: (
    perfil: PerfilPanel,
    accion: string,
    elementoId: string,
    detalle: object,
  ) => Promise<unknown>;
}

/** Lo que ve el panel: el avance y los rechazos, cada uno un problema RFC 9457 con su `fila`. */
const informe = (k: CargaCsvDatos) => ({
  id: k.id,
  estado: k.estado,
  nombre_archivo: k.nombreArchivo,
  filas_total: k.filasTotal,
  filas_procesadas: k.filasProcesadas,
  aceptadas: k.aceptadas,
  sin_cambios: k.sinCambios,
  rechazos: k.rechazos.map((r) => r.problema),
});

const rechazo = (fila: number, problemaBase: object): RechazoFilaCsv => ({
  fila,
  problema: { ...problemaBase, fila },
});

/**
 * Carga de obras por CSV (US4; D-125, FR-016, FR-017, FR-021, FR-022). El panel sube el archivo, el
 * servidor lo guarda y procesa `TAMANO_TRAMO_CSV` filas por pedido; el panel llama a `continuar`
 * hasta que la carga termina. Cada tramo aplica sus filas válidas con un solo `guardar_obras_lote`
 * como la funcionaria (su credencial), así que las reglas de la base valen igual que en la API.
 */
function registrarCargasCsv(app: Hono<VariablesPanel>, o: OpcionesCargasCsv) {
  const { cargas, reloj, auditar, plantillaCsv } = o;
  const RUTA = '/integracion/cargas-csv';

  async function procesarTramo(c: Context<VariablesPanel>, carga: CargaCsvDatos) {
    const perfil = c.get('perfil');
    const idioma: IdiomaProblema = idiomaDe(c);
    const campos = catalogo(idioma).campos;
    const traducir = (errores: readonly ErrorCampo[]) =>
      errores.map((e) => ({ ...e, detalle: campos[e.codigo] ?? e.detalle }));

    const texto = await cargas.contenido(perfil.municipalidadId, carga.id);
    const lectura = texto === null ? null : leerCsvObras(texto);
    if (!lectura?.ok) {
      await cargas.terminar(perfil.municipalidadId, carga.id, 'fallida', reloj.ahora());
      return (await cargas.obtener(perfil.municipalidadId, carga.id)) ?? carga;
    }

    const demo = perfil.cuentaDemo || perfil.municipioDemo;
    const opciones = {
      cuiPatron: demo ? CUI_PATRON_DEMO : CUI_PATRON_PE,
      limitesArea: {
        maxVertices: numeroVigente('obra.area_max_vertices'),
        maxKm2: numeroVigente('obra.area_max_km2'),
      },
    };
    const lote = tramo(lectura.filas, Math.floor(carga.filasProcesadas / TAMANO_TRAMO_CSV));
    const rechazos: RechazoFilaCsv[] = [];
    const validas: { fila: number; entrada: FilaLoteObras }[] = [];
    for (const f of lote) {
      const r = filaAObra(f, opciones);
      if (r.ok)
        validas.push({
          fila: f.fila,
          entrada: { cui: r.cui, datos: r.obra as unknown as Readonly<Record<string, unknown>> },
        });
      else rechazos.push(rechazo(f.fila, rechazoDeFila(f.fila, traducir(r.errores), idioma)));
    }

    let aceptadas = 0;
    let sinCambios = 0;
    if (validas.length > 0) {
      const sesion = c.get('sesion');
      const resultados = await cargas.guardarLote(
        actorActual(perfil, sesion),
        perfil.municipalidadId,
        validas.map((v) => v.entrada),
      );
      validas.forEach((v, i) => {
        const r = resultados[i];
        switch (r?.resultado) {
          case 'creada':
          case 'actualizada':
            aceptadas += 1;
            break;
          case 'sin_cambios':
            sinCambios += 1;
            break;
          // Un CUI de otra municipalidad se rechaza sin revelar que existe (D-113.6).
          case 'ajena':
            rechazos.push(rechazo(v.fila, armarProblema('no_encontrado', 404, idioma)));
            break;
          case 'version_distinta':
            rechazos.push(rechazo(v.fila, armarProblema('version_distinta', 412, idioma)));
            break;
          case 'sin_permiso':
            rechazos.push(rechazo(v.fila, armarProblema('prohibido', 403, idioma)));
            break;
          default:
            rechazos.push(
              rechazo(
                v.fila,
                armarProblema(
                  'error_guardado',
                  500,
                  idioma,
                  r?.resultado === 'error' ? r.codigo : undefined,
                ),
              ),
            );
        }
      });
    }
    rechazos.sort((a, b) => a.fila - b.fila);

    const avanzo = await cargas.avanzar(perfil.municipalidadId, carga.id, {
      filasProcesadas: lote.length,
      aceptadas,
      sinCambios,
      rechazos,
    });
    if (!avanzo) return (await cargas.obtener(perfil.municipalidadId, carga.id)) ?? carga;

    if (carga.filasProcesadas + lote.length >= carga.filasTotal) {
      await cargas.terminar(perfil.municipalidadId, carga.id, 'terminada', reloj.ahora());
      const final = (await cargas.obtener(perfil.municipalidadId, carga.id)) ?? carga;
      await auditar(perfil, 'carga_csv.terminada', carga.id, {
        nombreArchivo: final.nombreArchivo,
        filas: final.filasTotal,
        aceptadas: final.aceptadas,
        sinCambios: final.sinCambios,
        rechazadas: final.rechazos.length,
      });
      return final;
    }
    return (await cargas.obtener(perfil.municipalidadId, carga.id)) ?? carga;
  }

  app.get(`${RUTA}/plantilla`, (c) => {
    if (!puede(c.get('perfil'))) return PROHIBIDO(c);
    if (plantillaCsv === undefined) return NO_ENCONTRADO(c);
    return c.body(plantillaCsv, 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="plantilla-obras.csv"',
    });
  });

  app.post(RUTA, async (c) => {
    const perfil = c.get('perfil');
    if (!puede(perfil)) return PROHIBIDO(c);
    if (c.req.header('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'text/csv')
      return problema(c, 415, 'tipo_no_admitido', 'Unsupported Media Type');
    const declarado = Number(c.req.header('content-length') ?? 0);
    if (declarado > CSV_MAX_BYTES)
      return problema(c, 413, 'archivo_demasiado_grande', 'Payload Too Large');
    const texto = await c.req.text();
    if (texto.length > CSV_MAX_BYTES)
      return problema(c, 413, 'archivo_demasiado_grande', 'Payload Too Large');

    const lectura = leerCsvObras(texto);
    if (!lectura.ok) return problema(c, 400, 'cabecera_invalida', 'Bad Request');
    if (lectura.filas.length === 0) return INVALIDO(c);

    const nombre = (c.req.query('nombre') ?? '').trim().slice(0, 200) || 'obras.csv';
    const carga = await cargas.crear({
      id: randomUUID(),
      municipalidadId: perfil.municipalidadId,
      creadaPor: perfil.id,
      nombreArchivo: nombre,
      contenido: texto,
      filasTotal: lectura.filas.length,
      creadaEn: reloj.ahora(),
    });
    return c.json(informe(await procesarTramo(c, carga)), 201);
  });

  app.post(`${RUTA}/:id/continuar`, async (c) => {
    const perfil = c.get('perfil');
    if (!puede(perfil)) return PROHIBIDO(c);
    const id = c.req.param('id');
    if (!esUuid(id)) return NO_ENCONTRADO(c);
    const carga = await cargas.obtener(perfil.municipalidadId, id);
    if (!carga) return NO_ENCONTRADO(c);
    // Una carga que ya terminó devuelve su informe: llamar de nuevo no procesa nada.
    if (carga.estado !== 'procesando') return c.json(informe(carga));
    return c.json(informe(await procesarTramo(c, carga)));
  });

  app.get(`${RUTA}/:id`, async (c) => {
    const perfil = c.get('perfil');
    if (!puede(perfil)) return PROHIBIDO(c);
    const id = c.req.param('id');
    if (!esUuid(id)) return NO_ENCONTRADO(c);
    const carga = await cargas.obtener(perfil.municipalidadId, id);
    return carga ? c.json(informe(carga)) : NO_ENCONTRADO(c);
  });
}

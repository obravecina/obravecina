import type { Context, Hono } from 'hono';
import {
  ALCANCES,
  generarClaveCliente,
  hashClave,
  prefijoClave,
  puedeAdministrar,
} from '@obravecina/domain';
import type {
  AlcanceClaveApi,
  ClaveApiDatos,
  ColaDeEnvios,
  PerfilPanel,
  Reloj,
  RepositorioClavesApi,
  RepositorioPanel,
  RepositorioWebhooks,
  SuscripcionWebhookDatos,
} from '@obravecina/ports';
import type { VariablesPanel } from '../../middleware/segundo-factor.js';
import { problema } from '../../problema.js';
import { anonimizarEn } from './panel.casos.js';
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
  /** Para sacar enseguida el envío que una administradora reintenta a mano. */
  readonly cola?: Pick<ColaDeEnvios, 'avisar'>;
  readonly reloj: Reloj;
}

const PROHIBIDO = (c: Context) => problema(c, 403, 'prohibido', 'Forbidden');
const NO_ENCONTRADO = (c: Context) => problema(c, 404, 'no_encontrado', 'Not Found');
const INVALIDO = (c: Context) => problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');

const NOMBRE_MAX = 80;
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
  const { datos, claves, webhooks, cola, reloj } = o;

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
}

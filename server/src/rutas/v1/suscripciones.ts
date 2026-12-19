import { randomUUID } from 'node:crypto';
import { Hono, type Context } from 'hono';
import {
  TIPOS_EVENTO,
  cifrarSecreto,
  clasificarIp,
  generarSecretoWebhook,
  numeroVigente,
  validarUrlReceptor,
  type ErrorCampo,
} from '@obravecina/domain';
import type { SuscripcionWebhookDatos, TipoEventoSalida } from '@obravecina/ports';
import { exigirClave, type VariablesClave } from '../../middleware/clave-cliente.js';
import { limitesApi } from '../../middleware/limites-api.js';
import { problemaApi, problemaValidacionApi } from '../../problema.js';
import type { DependenciasV1 } from './dependencias.js';
import { esUuid } from './validacion.js';

/**
 * `/api/v1/suscripciones` (008 US3; FR-010, FR-015, FR-020, FR-023, FR-025; D-114, D-115).
 * Registrar, listar, leer, cambiar y rotar el secreto de los receptores de eventos de la
 * municipalidad de la clave. Reglas que no se pueden apagar:
 *
 * - la URL es `https`, no trae credenciales y su nombre se resuelve **aquí** y otra vez en cada
 *   envío: si alguna dirección no es pública se responde `422 destino_no_permitido`;
 * - el secreto (`whsec_…`) se devuelve **una sola vez** (al crear y al rotar) y se guarda cifrado
 *   con `OBRAVECINA_CIFRADO_WEBHOOKS`: ninguna lectura lo trae;
 * - una suscripción de otra municipalidad responde 404, igual que una que no existe.
 */

const MERGE_PATCH = 'application/merge-patch+json';
const HORA_MS = 3_600_000;

const vista = (s: SuscripcionWebhookDatos, ahora: Date) => ({
  id: s.id,
  url: s.url,
  tipos: s.tipos,
  estado: s.estado,
  creada_en: s.creadaEn.toISOString(),
  // Solo mientras dura la rotación: después se firma únicamente con el secreto vigente.
  rotacion_hasta:
    s.secretoAnteriorHasta && s.secretoAnteriorHasta.getTime() > ahora.getTime()
      ? s.secretoAnteriorHasta.toISOString()
      : null,
});

const esTipo = (x: unknown): x is TipoEventoSalida =>
  typeof x === 'string' && (TIPOS_EVENTO as readonly string[]).includes(x);

function validarTipos(valor: unknown, puntero: string): TipoEventoSalida[] | ErrorCampo[] {
  const mal = (codigo: string, detalle: string): ErrorCampo[] => [{ puntero, codigo, detalle }];
  if (!Array.isArray(valor) || valor.length === 0)
    return mal('requerido', 'Elige al menos un tipo de evento.');
  if (!valor.every(esTipo) || new Set(valor).size !== valor.length)
    return mal('formato', 'Los tipos deben ser eventos conocidos y no repetirse.');
  return [...valor];
}

const esErrores = (x: TipoEventoSalida[] | ErrorCampo[]): x is ErrorCampo[] =>
  x.length > 0 && typeof x[0] === 'object';

export function crearRutasSuscripciones(d: DependenciasV1) {
  const app = new Hono<{ Variables: VariablesClave }>();
  const { clavesApi, webhooks, claveCifradoWebhooks, contadorLimites, origen, dns } = d;
  if (!clavesApi || !webhooks || !claveCifradoWebhooks || !contadorLimites || !origen || !dns)
    return app;

  const clave = exigirClave({ claves: clavesApi, reloj: d.reloj }, 'webhooks:suscribir');
  const limites = limitesApi({
    contador: contadorLimites,
    claves: d.claves,
    reloj: d.reloj,
    origen,
  });

  /** `true` si la URL es pública hoy: `https`, sin credenciales y todas sus direcciones públicas. */
  async function destinoPermitido(url: string): Promise<boolean> {
    const v = validarUrlReceptor(url);
    if (!v.ok) return false;
    if (v.ip !== null) return true;
    if (!dns) return false;
    try {
      const direcciones = await dns.resolver(v.host);
      return direcciones.length > 0 && direcciones.every((ip) => clasificarIp(ip) === 'publica');
    } catch {
      // Un nombre que no resuelve no se puede validar: no se acepta.
      return false;
    }
  }

  async function auditar(
    c: Context<{ Variables: VariablesClave }>,
    accion: string,
    suscripcionId: string,
    detalle: Readonly<Record<string, unknown>>,
  ) {
    const contexto = c.get('claveApi');
    if (!d.auditar || !contexto) return;
    const ahora = d.reloj.ahora();
    const fin = new Date(ahora);
    fin.setUTCFullYear(fin.getUTCFullYear() + numeroVigente('auditoria.conservacion_anios'));
    await d.auditar({
      municipalidad_id: contexto.municipalidadId,
      persona_id: `clave:${contexto.claveId}`,
      persona_nombre: 'Clave de la API',
      accion,
      elemento_tipo: 'configuracion',
      elemento_id: suscripcionId,
      detalle,
      creada_en: ahora.toISOString(),
      anonimizar_en: fin.toISOString(),
    });
  }

  async function leerJson(
    c: Context,
    tipoMedio: string[],
  ): Promise<Record<string, unknown> | null> {
    const medio = c.req.header('content-type')?.split(';')[0]?.trim().toLowerCase() ?? '';
    if (!tipoMedio.includes(medio)) return null;
    const cuerpo: unknown = await c.req.json().catch(() => undefined);
    return cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo)
      ? (cuerpo as Record<string, unknown>)
      : null;
  }

  app.get('/', clave, limites, async (c) => {
    const contexto = c.get('claveApi');
    if (!contexto) return problemaApi(c, 401, 'sin_credencial');
    const ahora = d.reloj.ahora();
    const lista = await webhooks.listarSuscripciones(contexto.municipalidadId);
    return c.json({ suscripciones: lista.map((s) => vista(s, ahora)) });
  });

  app.post('/', clave, limites, async (c) => {
    const contexto = c.get('claveApi');
    if (!contexto) return problemaApi(c, 401, 'sin_credencial');
    const cuerpo = await leerJson(c, ['application/json']);
    if (cuerpo === null) {
      return c.req.header('content-type')?.toLowerCase().startsWith('application/json')
        ? problemaValidacionApi(c, [
            { puntero: '', codigo: 'formato', detalle: 'El cuerpo debe ser un objeto JSON.' },
          ])
        : problemaApi(c, 415, 'tipo_no_admitido');
    }

    const errores: ErrorCampo[] = [];
    for (const k of Object.keys(cuerpo)) {
      if (k !== 'url' && k !== 'tipos')
        errores.push({ puntero: `/${k}`, codigo: 'formato', detalle: 'Campo no admitido.' });
    }
    const url = cuerpo['url'];
    if (typeof url !== 'string' || url === '')
      errores.push({ puntero: '/url', codigo: 'requerido', detalle: 'Falta la URL.' });
    const tipos = validarTipos(cuerpo['tipos'], '/tipos');
    if (esErrores(tipos)) errores.push(...tipos);
    if (errores.length > 0 || typeof url !== 'string' || esErrores(tipos))
      return problemaValidacionApi(c, errores);

    if (!(await destinoPermitido(url))) return problemaApi(c, 422, 'destino_no_permitido');

    const id = randomUUID();
    const secreto = generarSecretoWebhook();
    const ahora = d.reloj.ahora();
    const creada = await webhooks.crearSuscripcion({
      id,
      municipalidadId: contexto.municipalidadId,
      claveId: contexto.claveId,
      url,
      tipos,
      secretoCifrado: await cifrarSecreto(claveCifradoWebhooks, id, secreto),
      creadaEn: ahora,
    });
    await auditar(c, 'suscripcion.creada', id, { url, tipos });
    return c.json({ ...vista(creada, ahora), secreto }, 201, {
      Location: `/api/v1/suscripciones/${id}`,
    });
  });

  app.get('/:id', clave, limites, async (c) => {
    const contexto = c.get('claveApi');
    if (!contexto) return problemaApi(c, 401, 'sin_credencial');
    const id = c.req.param('id');
    if (!esUuid(id)) return problemaApi(c, 404, 'no_encontrado');
    const s = await webhooks.obtenerSuscripcion(contexto.municipalidadId, id);
    return s ? c.json(vista(s, d.reloj.ahora())) : problemaApi(c, 404, 'no_encontrado');
  });

  app.patch('/:id', clave, limites, async (c) => {
    const contexto = c.get('claveApi');
    if (!contexto) return problemaApi(c, 401, 'sin_credencial');
    const id = c.req.param('id');
    if (!esUuid(id)) return problemaApi(c, 404, 'no_encontrado');
    const actual = await webhooks.obtenerSuscripcion(contexto.municipalidadId, id);
    if (!actual) return problemaApi(c, 404, 'no_encontrado');
    const cuerpo = await leerJson(c, [MERGE_PATCH, 'application/json']);
    if (cuerpo === null) return problemaApi(c, 415, 'tipo_no_admitido');

    const errores: ErrorCampo[] = [];
    const cambios: {
      url?: string;
      tipos?: TipoEventoSalida[];
      estado?: 'activa' | 'desactivada';
    } = {};
    if (Object.keys(cuerpo).length === 0)
      errores.push({ puntero: '', codigo: 'requerido', detalle: 'No hay nada que cambiar.' });
    for (const [k, v] of Object.entries(cuerpo)) {
      if (k === 'url') {
        if (typeof v === 'string' && v !== '') cambios.url = v;
        else errores.push({ puntero: '/url', codigo: 'formato', detalle: 'La URL no es válida.' });
      } else if (k === 'tipos') {
        const t = validarTipos(v, '/tipos');
        if (esErrores(t)) errores.push(...t);
        else cambios.tipos = t;
      } else if (k === 'estado') {
        if (v === 'activa' || v === 'desactivada') cambios.estado = v;
        else errores.push({ puntero: '/estado', codigo: 'formato', detalle: 'Estado inválido.' });
      } else {
        errores.push({ puntero: `/${k}`, codigo: 'formato', detalle: 'Campo no admitido.' });
      }
    }
    if (errores.length > 0) return problemaValidacionApi(c, errores);
    // La URL se revalida con el DNS de hoy; quedarse con la misma URL también la revalida.
    if (cambios.url !== undefined && !(await destinoPermitido(cambios.url)))
      return problemaApi(c, 422, 'destino_no_permitido');
    if (cambios.estado === 'activa' && actual.estado === 'desactivada') {
      if (!(await destinoPermitido(cambios.url ?? actual.url)))
        return problemaApi(c, 422, 'destino_no_permitido');
    }

    const nueva = await webhooks.cambiarSuscripcion(contexto.municipalidadId, id, cambios);
    if (!nueva) return problemaApi(c, 404, 'no_encontrado');
    if (cambios.estado === 'desactivada' && actual.estado === 'activa')
      await auditar(c, 'suscripcion.desactivada', id, {});
    if (cambios.url !== undefined || cambios.tipos !== undefined || cambios.estado === 'activa') {
      await auditar(c, 'suscripcion.cambiada', id, {
        ...(cambios.url !== undefined && { url: cambios.url }),
        ...(cambios.tipos !== undefined && { tipos: cambios.tipos }),
        ...(cambios.estado === 'activa' && { estado: 'activa' }),
      });
    }
    return c.json(vista(nueva, d.reloj.ahora()));
  });

  app.post('/:id/rotar-secreto', clave, limites, async (c) => {
    const contexto = c.get('claveApi');
    if (!contexto) return problemaApi(c, 401, 'sin_credencial');
    const id = c.req.param('id');
    if (!esUuid(id)) return problemaApi(c, 404, 'no_encontrado');
    const secreto = generarSecretoWebhook();
    const ahora = d.reloj.ahora();
    const hasta = new Date(
      ahora.getTime() + numeroVigente('webhook.rotacion_secreto_horas') * HORA_MS,
    );
    const ok = await webhooks.rotarSecreto(
      contexto.municipalidadId,
      id,
      await cifrarSecreto(claveCifradoWebhooks, id, secreto),
      hasta,
    );
    if (!ok) return problemaApi(c, 404, 'no_encontrado');
    const s = await webhooks.obtenerSuscripcion(contexto.municipalidadId, id);
    if (!s) return problemaApi(c, 404, 'no_encontrado');
    await auditar(c, 'suscripcion.secreto_rotado', id, { rotacionHasta: hasta.toISOString() });
    return c.json({ ...vista(s, ahora), secreto });
  });

  return app;
}

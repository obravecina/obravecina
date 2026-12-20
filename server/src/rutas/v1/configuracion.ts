import type { Context, Hono } from 'hono';
import { problema as armarProblema } from '@obravecina/domain';
import type {
  ActorOperacion,
  AmbitoConfiguracion,
  NivelConfiguracion,
  RepositorioConfiguracion,
  RepositorioOperacion,
  RepositorioPanel,
  Reloj,
} from '@obravecina/ports';
import {
  afectadasPorEstrechamiento,
  cambiarParametro,
  leerConfiguracion,
  restablecerParametro,
  type CambioAuditado,
  type Destino,
  type ErrorConfiguracion,
  type RangoNumerico,
} from '../../configuracion/casos-uso.js';
import { catalogo as catalogoDeTextos } from '../../i18n/index.js';
import { anonimizarEn as anonimizarEnInstalacion } from '../../middleware/sesion-operador.js';
import type { VariablesOperador } from '../../middleware/sesion-operador.js';
import type { VariablesPanel } from '../../middleware/segundo-factor.js';
import { idiomaDe, problema } from '../../problema.js';
import { actorActual, anonimizarEn } from './panel.casos.js';
import { esUuid } from './validacion.js';

/**
 * Rutas de configuración (009 US5; contracts/configuracion.openapi.yaml). Las del panel municipal
 * (`/v1/panel/configuracion`, niveles municipalidad, obra y punto) y las de la instalación
 * (`/v1/operacion/configuracion`) comparten los casos de uso y la forma de los errores. Ninguna
 * guarda valores entre pedidos (FR-011).
 */

const TIPO_PROBLEMA = 'application/problem+json; charset=utf-8';
const CLAVE = /^[a-z]+\.[a-z0-9_]+$/;

/** RFC 9457 con el código estable y, en `fuera_de_rango`, el rango que la pantalla dice (US5-3). */
function responderError(c: Context, e: ErrorConfiguracion) {
  const idioma = idiomaDe(c);
  const detalle = catalogoDeTextos(idioma).problemas[e.codigo]?.detalle;
  const cuerpo = {
    ...armarProblema(e.codigo, e.estado, idioma, detalle),
    ...(e.rango && { rango: e.rango }),
  };
  return c.body(JSON.stringify(cuerpo), e.estado, { 'Content-Type': TIPO_PROBLEMA });
}

/** `If-Match` con la versión del valor, con o sin comillas y sin `W/`. */
function versionDe(c: Context): string | undefined {
  const crudo = c.req.header('If-Match');
  if (crudo === undefined) return undefined;
  return crudo.replace(/^W\//, '').replace(/^"(.*)"$/, '$1');
}

async function leerObjeto(c: Context): Promise<Record<string, unknown> | undefined> {
  if (c.req.header('content-type')?.split(';')[0] !== 'application/json') return undefined;
  const cuerpo: unknown = await c.req.json().catch(() => undefined);
  return cuerpo !== null && typeof cuerpo === 'object' && !Array.isArray(cuerpo)
    ? (cuerpo as Record<string, unknown>)
    : undefined;
}

function esRango(valor: unknown): valor is RangoNumerico {
  if (valor === null || typeof valor !== 'object') return false;
  const { min, max, ...resto } = valor as Record<string, unknown>;
  return (
    Object.keys(resto).length === 0 &&
    typeof min === 'number' &&
    typeof max === 'number' &&
    Number.isFinite(min) &&
    Number.isFinite(max)
  );
}

type Valor = number | string;
type CambioLeido =
  { readonly valor: Valor; readonly rangoAbajo?: RangoNumerico } | { readonly invalido: true };

/** `{ valor, rangoAbajo? }` más los campos de ámbito que el llamador permite. */
function leerCambio(
  cuerpo: Record<string, unknown> | undefined,
  extras: readonly string[],
): CambioLeido {
  if (!cuerpo) return { invalido: true };
  const permitidos = new Set(['valor', 'rangoAbajo', ...extras]);
  if (Object.keys(cuerpo).some((k) => !permitidos.has(k))) return { invalido: true };
  const { valor, rangoAbajo } = cuerpo;
  if (typeof valor !== 'number' && typeof valor !== 'string') return { invalido: true };
  if (rangoAbajo !== undefined && !esRango(rangoAbajo)) return { invalido: true };
  return { valor, ...(rangoAbajo !== undefined && { rangoAbajo }) };
}

const TIPO_INVALIDO: ErrorConfiguracion = { ok: false, estado: 422, codigo: 'tipo' };

// ---------------------------------------------------------------------------------------------
// Panel municipal

export interface OpcionesConfiguracionPanel {
  readonly datos: Pick<RepositorioPanel, 'auditar' | 'obra'>;
  readonly configuracion: RepositorioConfiguracion;
  readonly reloj: Reloj;
}

type NivelPanel = 'municipalidad' | 'obra' | 'punto';
const NIVELES_PANEL: ReadonlySet<string> = new Set<NivelPanel>(['municipalidad', 'obra', 'punto']);

interface PedidoPanel {
  readonly nivel: NivelPanel;
  readonly obraId?: string;
  readonly puntoId?: string;
}

function leerPedidoPanel(origen: {
  nivel?: unknown;
  obraId?: unknown;
  puntoId?: unknown;
}): PedidoPanel | undefined {
  const { nivel, obraId, puntoId } = origen;
  if (typeof nivel !== 'string' || !NIVELES_PANEL.has(nivel)) return undefined;
  const n = nivel as NivelPanel;
  const idObra = typeof obraId === 'string' ? obraId : undefined;
  const idPunto = typeof puntoId === 'string' ? puntoId : undefined;
  if (
    (obraId !== undefined && !(idObra && esUuid(idObra))) ||
    (puntoId !== undefined && !(idPunto && esUuid(idPunto)))
  )
    return undefined;
  if (n !== 'municipalidad' && !idObra) return undefined;
  if (n === 'punto' && !idPunto) return undefined;
  return {
    nivel: n,
    ...(idObra && n !== 'municipalidad' && { obraId: idObra }),
    ...(idPunto && n === 'punto' && { puntoId: idPunto }),
  };
}

export function registrarRutasConfiguracionPanel(
  app: Hono<VariablesPanel>,
  { datos, configuracion, reloj }: OpcionesConfiguracionPanel,
) {
  /** El ámbito del pedido, si la obra y el punto son de la municipalidad de quien pide. */
  async function destinoDe(
    c: Context<VariablesPanel>,
    pedido: PedidoPanel,
  ): Promise<Destino | undefined> {
    const perfil = c.get('perfil');
    const ambito: AmbitoConfiguracion = { municipalidadId: perfil.municipalidadId };
    if (pedido.nivel !== 'municipalidad' && pedido.obraId) {
      const info = await datos.obra(perfil.municipalidadId, pedido.obraId, false);
      if (!info) return undefined;
      if (pedido.nivel === 'punto' && !info.puntos.some((p) => p.id === pedido.puntoId))
        return undefined;
    }
    return {
      actor: actorDe(c),
      nivel: pedido.nivel,
      ambito: {
        ...ambito,
        ...(pedido.obraId && { obraId: pedido.obraId }),
        ...(pedido.puntoId && { puntoId: pedido.puntoId }),
      },
      puedeEscribir: perfil.rol === 'administracion',
    };
  }
  const actorDe = (c: Context<VariablesPanel>): ActorOperacion => {
    const { funcionarioId, credencial } = actorActual(c.get('perfil'), c.get('sesion'));
    return { id: funcionarioId, ...(credencial && { credencial }) };
  };

  const auditar =
    (c: Context<VariablesPanel>, destino: Destino) => async (cambio: CambioAuditado) => {
      const perfil = c.get('perfil');
      const ahora = reloj.ahora();
      const { municipalidadId, obraId, puntoId } = destino.ambito;
      await datos.auditar({
        municipalidad_id: perfil.municipalidadId,
        persona_id: perfil.id,
        persona_nombre: perfil.nombre,
        accion: cambio.accion,
        elemento_tipo: 'configuracion',
        elemento_id: puntoId ?? obraId ?? municipalidadId ?? perfil.municipalidadId,
        detalle: {
          clave: cambio.clave,
          nivel: destino.nivel,
          anterior: cambio.anterior,
          nuevo: cambio.nuevo,
          ...(obraId && { obraId }),
          ...(puntoId && { puntoId }),
        },
        creada_en: ahora.toISOString(),
        anonimizar_en: anonimizarEn(ahora, perfil),
      });
    };

  app.get('/configuracion', async (c) => {
    const pedido = leerPedidoPanel(c.req.query());
    if (!pedido) return problema(c, 400, 'pedido_invalido', 'Bad Request');
    const destino = await destinoDe(c, pedido);
    if (!destino) return problema(c, 404, 'no_encontrado', 'Not Found');
    return c.json({
      nivel: pedido.nivel,
      parametros: await leerConfiguracion(configuracion, destino),
    });
  });

  app.put('/configuracion/:clave', async (c) => {
    const clave = c.req.param('clave');
    if (c.get('perfil').rol !== 'administracion')
      return responderError(c, { ok: false, estado: 403, codigo: 'sin_permiso' });
    const cuerpo = await leerObjeto(c);
    const pedido = leerPedidoPanel(cuerpo ?? {});
    if (!pedido) return problema(c, 400, 'pedido_invalido', 'Bad Request');
    if (!CLAVE.test(clave) || clave.length > 80)
      return problema(c, 404, 'no_encontrado', 'Not Found');
    const cambio = leerCambio(cuerpo, ['nivel', 'obraId', 'puntoId']);
    if ('invalido' in cambio) return responderError(c, TIPO_INVALIDO);
    const destino = await destinoDe(c, pedido);
    if (!destino) return responderError(c, { ok: false, estado: 403, codigo: 'sin_permiso' });
    const version = versionDe(c);
    const r = await cambiarParametro(
      { repo: configuracion, auditar: auditar(c, destino) },
      destino,
      {
        clave,
        valor: cambio.valor,
        ...(cambio.rangoAbajo && { rangoAbajo: cambio.rangoAbajo }),
        ...(version !== undefined && { version }),
      },
    );
    return r.ok ? c.json(r.parametro) : responderError(c, r);
  });

  app.delete('/configuracion/:clave', async (c) => {
    const clave = c.req.param('clave');
    if (c.get('perfil').rol !== 'administracion')
      return responderError(c, { ok: false, estado: 403, codigo: 'sin_permiso' });
    const pedido = leerPedidoPanel(c.req.query());
    if (!pedido) return problema(c, 400, 'pedido_invalido', 'Bad Request');
    if (!CLAVE.test(clave) || clave.length > 80)
      return problema(c, 404, 'no_encontrado', 'Not Found');
    const destino = await destinoDe(c, pedido);
    if (!destino) return responderError(c, { ok: false, estado: 403, codigo: 'sin_permiso' });
    const r = await restablecerParametro(
      { repo: configuracion, auditar: auditar(c, destino) },
      destino,
      clave,
      versionDe(c),
    );
    return r.ok ? c.json(r.parametro) : responderError(c, r);
  });
}

// ---------------------------------------------------------------------------------------------
// Instalación

export interface OpcionesConfiguracionOperacion {
  readonly operacion: RepositorioOperacion;
  readonly configuracion: RepositorioConfiguracion;
  readonly reloj: Reloj;
}

export function registrarRutasConfiguracionOperacion(
  app: Hono<VariablesOperador>,
  { operacion, configuracion, reloj }: OpcionesConfiguracionOperacion,
) {
  const actorDe = (c: Context<VariablesOperador>): ActorOperacion => {
    const { id } = c.get('operador');
    const { credencial } = c.get('sesion');
    return { id, ...(credencial && { credencial }) };
  };
  const instalacion = (c: Context<VariablesOperador>): Destino => ({
    actor: actorDe(c),
    nivel: 'instalacion' satisfies NivelConfiguracion,
    ambito: {},
    puedeEscribir: true,
  });

  app.get('/configuracion', async (c) => {
    const municipalidadId = c.req.query('municipalidadId');
    if (municipalidadId === undefined) {
      return c.json({
        nivel: 'instalacion',
        parametros: await leerConfiguracion(configuracion, instalacion(c)),
      });
    }
    if (!esUuid(municipalidadId) || !(await operacion.fichaMunicipalidad(municipalidadId)))
      return problema(c, 404, 'no_encontrado', 'Not Found');
    // Solo lectura: el operador ve lo que rige en esa municipalidad, sin cambiarlo (US3-2).
    const destino: Destino = {
      actor: actorDe(c),
      nivel: 'municipalidad',
      ambito: { municipalidadId },
      puedeEscribir: false,
    };
    return c.json({
      nivel: 'municipalidad',
      parametros: await leerConfiguracion(configuracion, destino),
    });
  });

  const auditarInstalacion = (c: Context<VariablesOperador>) => async (cambio: CambioAuditado) => {
    const operador = c.get('operador');
    const ahora = reloj.ahora();
    await operacion.agregarAuditoriaInstalacion({
      operadorId: operador.id,
      operadorNombre: operador.nombre,
      accion: cambio.accion,
      objetivoTipo: 'configuracion',
      objetivoId: cambio.clave,
      detalle: { clave: cambio.clave, anterior: cambio.anterior, nuevo: cambio.nuevo },
      creadaEn: ahora,
      anonimizarEn: anonimizarEnInstalacion(ahora),
    });
  };

  app.put('/configuracion/:clave', async (c) => {
    const clave = c.req.param('clave');
    if (!CLAVE.test(clave) || clave.length > 80)
      return problema(c, 404, 'no_encontrado', 'Not Found');
    const cambio = leerCambio(await leerObjeto(c), []);
    if ('invalido' in cambio) return responderError(c, TIPO_INVALIDO);
    const destino = instalacion(c);
    const antes = await configuracion.afectadasPorEstrechamiento(clave, 'instalacion');
    const version = versionDe(c);
    const r = await cambiarParametro(
      { repo: configuracion, auditar: auditarInstalacion(c) },
      destino,
      {
        clave,
        valor: cambio.valor,
        ...(cambio.rangoAbajo && { rangoAbajo: cambio.rangoAbajo }),
        ...(version !== undefined && { version }),
      },
    );
    if (!r.ok) return responderError(c, r);

    // FR-009: cada municipalidad cuyo valor quedó ajustado recibe su aviso en la auditoría.
    const nuevas = await afectadasPorEstrechamiento(configuracion, clave, 'instalacion', antes);
    const operador = c.get('operador');
    const ahora = reloj.ahora();
    const afectadas = [...new Set(nuevas.map((a) => a.municipalidadId))];
    for (const a of nuevas) {
      const detalle = { clave, nivel: a.nivel, valorPropio: a.valorPropio, vigente: a.vigente };
      await operacion.auditarMunicipal({
        municipalidad_id: a.municipalidadId,
        persona_id: operador.id,
        persona_nombre: operador.nombre,
        accion: 'configuracion.ajustada',
        elemento_tipo: 'configuracion',
        elemento_id: a.puntoId ?? a.obraId ?? a.municipalidadId,
        detalle,
        creada_en: ahora.toISOString(),
        anonimizar_en: anonimizarEnInstalacion(ahora).toISOString(),
      });
      await operacion.agregarAuditoriaInstalacion({
        operadorId: operador.id,
        operadorNombre: operador.nombre,
        accion: 'configuracion.ajustada',
        municipalidadId: a.municipalidadId,
        objetivoTipo: 'configuracion',
        objetivoId: clave,
        detalle,
        creadaEn: ahora,
        anonimizarEn: anonimizarEnInstalacion(ahora),
      });
    }
    return c.json({ ...r.parametro, afectadas });
  });

  app.delete('/configuracion/:clave', async (c) => {
    const clave = c.req.param('clave');
    if (!CLAVE.test(clave) || clave.length > 80)
      return problema(c, 404, 'no_encontrado', 'Not Found');
    const r = await restablecerParametro(
      { repo: configuracion, auditar: auditarInstalacion(c) },
      instalacion(c),
      clave,
      versionDe(c),
    );
    return r.ok ? c.json(r.parametro) : responderError(c, r);
  });
}

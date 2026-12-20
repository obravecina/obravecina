import { Hono } from 'hono';
import {
  CUI_PATRON_DEMO,
  CUI_PATRON_PE,
  interpretarIfMatch,
  numeroVigente,
  validarObraEntrada,
} from '@obravecina/domain';
import type { ContextoClaveApi } from '@obravecina/ports';
import { exigirClave, type VariablesClave } from '../../middleware/clave-cliente.js';
import { limitesApi } from '../../middleware/limites-api.js';
import { problemaApi, problemaValidacionApi } from '../../problema.js';
import { regenerarInstantanea } from '../../publica/regenerar.js';
import type { DependenciasV1 } from './dependencias.js';

/**
 * `PUT /api/v1/obras/{cui}` (008 US1; FR-002, FR-003, FR-008, FR-023 a FR-025). Alta o cambio de
 * una obra con una clave de cliente. La municipalidad sale de la clave, nunca del cuerpo. Un CUI
 * de otra municipalidad responde 404 genérico, igual que uno que no existe. La concurrencia es
 * optimista: `If-Match: "<versión>"` o `If-None-Match: *`.
 */

const PREFIJO_DEMO = 'ovk_demo_';

const etag = (version: number) => `"${version}"`;

export function crearRutasObrasApi(d: DependenciasV1) {
  const app = new Hono<{ Variables: VariablesClave }>();
  const { clavesApi, obrasApi, contadorLimites, origen } = d;
  if (!clavesApi || !obrasApi || !contadorLimites || !origen) return app;

  const clave = exigirClave({ claves: clavesApi, reloj: d.reloj }, 'obras:escribir');
  const limites = limitesApi({
    contador: contadorLimites,
    claves: d.claves,
    reloj: d.reloj,
    origen,
  });

  app.put('/:cui', clave, limites, async (c) => {
    const contexto = c.get('claveApi');
    if (!contexto) return problemaApi(c, 401, 'sin_credencial');
    const cui = c.req.param('cui');

    // La clave demo solo alcanza obras demo; la real, solo CUI del país.
    const patron = contexto.clave.startsWith(PREFIJO_DEMO) ? CUI_PATRON_DEMO : CUI_PATRON_PE;
    if (!new RegExp(patron).test(cui)) return problemaApi(c, 400, 'cui_invalido');

    if (c.req.header('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json')
      return problemaApi(c, 415, 'tipo_no_admitido');

    const ifMatch = c.req.header('If-Match');
    const ifNoneMatch = c.req.header('If-None-Match');
    let esperada: number | null = null;
    if (ifMatch !== undefined) {
      esperada = interpretarIfMatch(ifMatch);
      if (esperada === null || ifNoneMatch !== undefined)
        return problemaApi(c, 400, 'cabecera_invalida');
    } else if (ifNoneMatch !== undefined && ifNoneMatch.trim() !== '*') {
      return problemaApi(c, 400, 'cabecera_invalida');
    }

    const cuerpo: unknown = await c.req.json().catch(() => undefined);
    const validada = validarObraEntrada(cui, cuerpo, {
      cuiPatron: patron,
      limitesArea: {
        maxVertices: numeroVigente('obra.area_max_vertices'),
        maxKm2: numeroVigente('obra.area_max_km2'),
      },
    });
    if (!validada.ok) return problemaValidacionApi(c, validada.errores);

    const quien: ContextoClaveApi = {
      claveHash: contexto.claveHash,
      clave: contexto.clave,
      municipalidadId: contexto.municipalidadId,
    };
    const datos = validada.obra as unknown as Readonly<Record<string, unknown>>;

    // `If-None-Match: *`: la versión 0 nunca existe, así que una obra propia responde
    // `version_distinta` con su versión y una que no existe responde sin versión.
    if (ifMatch === undefined && ifNoneMatch !== undefined) {
      const sonda = await obrasApi.guardar(quien, cui, datos, 0);
      if (sonda.resultado === 'sin_permiso') return problemaApi(c, 401, 'clave_revocada');
      if (sonda.resultado === 'ajena') return problemaApi(c, 404, 'no_encontrado');
      if (sonda.resultado === 'version_distinta' && sonda.version > 0)
        return problemaApi(c, 412, 'version_distinta', { ETag: etag(sonda.version) });
    }

    const r = await obrasApi.guardar(quien, cui, datos, esperada);
    switch (r.resultado) {
      case 'sin_permiso':
        return problemaApi(c, 401, 'clave_revocada', { 'WWW-Authenticate': 'Bearer' });
      case 'ajena':
        return problemaApi(c, 404, 'no_encontrado');
      case 'version_distinta':
        return problemaApi(
          c,
          412,
          'version_distinta',
          r.version > 0 ? { ETag: etag(r.version) } : {},
        );
      default:
        break;
    }

    if (r.resultado !== 'sin_cambios' && d.paginaPublica) {
      // La instantánea es un extra: si falla, la obra ya quedó guardada y el pedido sigue bien.
      try {
        const obraId = await d.paginaPublica.obraDeCui(cui);
        if (obraId)
          await regenerarInstantanea({ paginaPublica: d.paginaPublica, reloj: d.reloj }, obraId);
      } catch {
        // Se reintenta con la tarea programada (007 D-94).
      }
    }

    const cuerpoRespuesta = { cui, resultado: r.resultado, version: r.version };
    if (r.resultado === 'creada') {
      return c.json(cuerpoRespuesta, 201, {
        ETag: etag(r.version),
        Location: `/api/v1/obras/${encodeURIComponent(cui)}`,
      });
    }
    return c.json(cuerpoRespuesta, 200, { ETag: etag(r.version) });
  });

  return app;
}

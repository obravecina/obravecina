import { Hono } from 'hono';
import { leerBbox, MAPA_PUNTOS_MAX, numeroVigente, VIGENCIA_SILUETA_S } from '@obravecina/domain';
import type { AlmacenFotos, FichaPunto } from '@obravecina/ports';
import { problema } from '../../problema.js';
import type { DependenciasV1 } from './dependencias.js';
import { esCodigoPunto } from './validacion.js';

/** Ficha pública del contrato, con la silueta firmada por poco tiempo (D-08). */
async function puntoPublico(ficha: FichaPunto, almacen: AlmacenFotos) {
  const siluetaUrl = ficha.siluetaObjeto
    ? await almacen.urlLectura(ficha.siluetaObjeto, VIGENCIA_SILUETA_S)
    : null;
  return {
    codigo: ficha.codigo,
    nombrePublico: ficha.nombrePublico,
    lat: ficha.lat,
    lng: ficha.lng,
    radioM: ficha.radioM,
    rumboRef: ficha.rumboRef,
    inclinacionRef: ficha.inclinacionRef,
    estado: ficha.estado,
    siluetaUrl,
    obra: {
      nombre: ficha.obraNombre,
      estado: ficha.obraEstado,
      ...(ficha.obraCui !== undefined && { cui: ficha.obraCui }),
    },
    ...(ficha.municipalidadId !== undefined && { municipalidadId: ficha.municipalidadId }),
    parametros: {
      esperaGpsS: numeroVigente('captura.espera_gps_s'),
      disparoManualTrasS: numeroVigente('captura.disparo_manual_tras_s'),
      toleranciaRumboGrados: numeroVigente('captura.tolerancia_rumbo_grados'),
      toleranciaInclinacionGrados: numeroVigente('captura.tolerancia_inclinacion_grados'),
      envioPendienteMaxHoras: numeroVigente('captura.envio_pendiente_max_horas'),
    },
  };
}

/**
 * `GET /api/v1/puntos/{codigo}` (T045; 001 FR-001 y FR-010). La ficha pública del punto que abre
 * el QR, desde `v_puntos_publicos`, con la silueta firmada por poco tiempo (D-08) y los valores
 * vigentes del catálogo que usa el teléfono (D-17). No recibe datos del vecino.
 */
export function crearRutasPuntos(d: Pick<DependenciasV1, 'puntos' | 'almacen'>) {
  return new Hono().get('/:codigo', async (c) => {
    const codigo = c.req.param('codigo');
    const ficha = esCodigoPunto(codigo) ? await d.puntos.fichaPublica(codigo) : undefined;
    if (!ficha) return problema(c, 404, 'punto_no_encontrado', 'Not Found');

    // La URL firmada vence: que nadie guarde la respuesta.
    c.header('Cache-Control', 'no-store');
    return c.json(await puntoPublico(ficha, d.almacen));
  });
}

/**
 * `GET /api/v1/mapa/puntos` (T061; historia 3). Puntos activos dentro del bbox, 500 como máximo.
 * El bbox es el rectángulo visible del mapa, no la ubicación del vecino (FR-004).
 */
export function crearRutasMapa(d: Pick<DependenciasV1, 'puntos' | 'almacen'>) {
  const app = new Hono();
  app.get('/zonas', async (c) => {
    const zonas = await d.puntos.zonasMapa();
    c.header('Cache-Control', 'public, max-age=300');
    return c.json(
      zonas.map(({ municipalidadId, nombre, pmtilesUrl, bbox, bytes, version }) => ({
        municipalidadId,
        nombre,
        pmtilesUrl,
        bbox,
        bytes,
        version,
      })),
    );
  });

  return app.get('/puntos', async (c) => {
    const bbox = leerBbox(c.req.query('bbox'));
    if (!bbox) return problema(c, 400, 'pedido_invalido', 'Bad Request');
    const fichas = await d.puntos.listarFichasEnBbox(bbox, MAPA_PUNTOS_MAX);
    const puntos = [];
    for (const ficha of fichas) {
      if (ficha.estado !== 'activo') continue;
      puntos.push(await puntoPublico(ficha, d.almacen));
      if (puntos.length === MAPA_PUNTOS_MAX) break;
    }
    c.header('Cache-Control', 'no-store');
    return c.json(puntos);
  });
}

import { Hono } from 'hono';
import { numeroVigente, VIGENCIA_SILUETA_S } from '@obravecina/domain';
import { problema } from '../../problema.js';
import type { DependenciasV1 } from './dependencias.js';
import { esCodigoPunto } from './validacion.js';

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

    const siluetaUrl = ficha.siluetaObjeto
      ? await d.almacen.urlLectura(ficha.siluetaObjeto, VIGENCIA_SILUETA_S)
      : null;
    // La URL firmada vence: que nadie guarde la respuesta.
    c.header('Cache-Control', 'no-store');
    return c.json({
      codigo: ficha.codigo,
      nombrePublico: ficha.nombrePublico,
      lat: ficha.lat,
      lng: ficha.lng,
      radioM: ficha.radioM,
      rumboRef: ficha.rumboRef,
      inclinacionRef: ficha.inclinacionRef,
      estado: ficha.estado,
      siluetaUrl,
      obra: { nombre: ficha.obraNombre, estado: ficha.obraEstado },
      parametros: {
        esperaGpsS: numeroVigente('captura.espera_gps_s'),
        disparoManualTrasS: numeroVigente('captura.disparo_manual_tras_s'),
        toleranciaRumboGrados: numeroVigente('captura.tolerancia_rumbo_grados'),
        toleranciaInclinacionGrados: numeroVigente('captura.tolerancia_inclinacion_grados'),
        envioPendienteMaxHoras: numeroVigente('captura.envio_pendiente_max_horas'),
      },
    });
  });
}

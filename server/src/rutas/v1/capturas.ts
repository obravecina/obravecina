import { Hono, type Context } from 'hono';
import {
  dentroDelRadio,
  finDeRetencionClaveDia,
  identificadorRotativo,
  numeroVigente,
  periodoDia,
  validarCapturadaEn,
  VIGENCIA_SUBIDA_S,
  ZONA_HORARIA_PAIS,
} from '@obravecina/domain';
import type { Captura, SubidaFirmada } from '@obravecina/ports';
import { revisarCaptura } from '../../difuminado/revision.js';
import { sinRegistroDeCuerpo } from '../../middleware/sin-registro-de-cuerpo.js';
import { problema } from '../../problema.js';
import { yaOpinoEstaSemana } from './opiniones.js';
import type { DependenciasV1 } from './dependencias.js';
import { esUuid, leerConfirmacion, leerDisponibilidad, leerPedidoCaptura } from './validacion.js';

/**
 * Rutas de la captura (T046; 001 FR-002 a FR-004, FR-017 y FR-018; contracts/captura.openapi.yaml).
 *
 * Reciben la ubicación y el token del teléfono, así que cada una lleva `sinRegistroDeCuerpo()` y
 * ninguna `conMensajeDeError()` (FR-004): lo verifica el recorrido de `app.test.ts`. La ubicación
 * se usa para validar el radio y se descarta; el token solo entra al HMAC del día (D-07). Ninguno
 * de los dos llega a la base, al registro ni a la respuesta.
 */

/** El id anónimo del teléfono en el día (`AAAA-MM-DD` en la zona del país) de la captura. */
async function idAnonimoDelDia(d: DependenciasV1, token: string, dia: string): Promise<string> {
  const clave = await d.claves.claveDelPeriodo(
    'captura_dia',
    dia,
    finDeRetencionClaveDia(dia, ZONA_HORARIA_PAIS),
  );
  return identificadorRotativo(clave, token, 'captura_dia', dia);
}

/** Lee el cuerpo JSON sin dejar que el error de parseo cite su contenido. */
async function cuerpoJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return undefined;
  }
}

const invalido = (c: Context) => problema(c, 400, 'pedido_invalido', 'Bad Request');
const sinPunto = (c: Context) => problema(c, 404, 'punto_no_encontrado', 'Not Found');

function reservada(c: Context, captura: Captura, subida: SubidaFirmada) {
  return c.json(
    {
      capturaId: captura.id,
      ubicacionImprecisa: captura.ubicacionImprecisa,
      expiraEn: subida.expiraEn.toISOString(),
      subida: { url: subida.url, campos: subida.campos },
    },
    201,
  );
}

export function crearRutasCapturas(d: DependenciasV1) {
  return new Hono()
    .post('/disponibilidad', sinRegistroDeCuerpo(), async (c) => {
      const pedido = leerDisponibilidad(await cuerpoJson(c));
      if (!pedido) return invalido(c);
      const punto = await d.puntos.porCodigo(pedido.puntoCodigo);
      if (!punto) return sinPunto(c);
      const yaOpino = await yaOpinoEstaSemana(
        d,
        pedido.tokenDispositivo,
        punto.id,
        d.reloj.ahora(),
      );
      if (punto.estado !== 'activo') {
        return c.json({ disponible: false, motivo: 'punto_inactivo', yaOpino });
      }

      const dia = periodoDia(d.reloj.ahora(), ZONA_HORARIA_PAIS);
      const id = await idAnonimoDelDia(d, pedido.tokenDispositivo, dia);
      const previa = await d.capturas.delIdAnonimo(punto.id, id);
      // Una reserva sin confirmar todavía se puede completar (el POST la vuelve a firmar).
      if (previa && previa.estado !== 'reservada') {
        return c.json({ disponible: false, motivo: 'ya_capturado_hoy', yaOpino });
      }
      return c.json({ disponible: true, yaOpino });
    })

    .post('/', sinRegistroDeCuerpo(), async (c) => {
      const pedido = leerPedidoCaptura(await cuerpoJson(c));
      if (!pedido) return invalido(c);
      const ahora = d.reloj.ahora();

      const vigencia = validarCapturadaEn(
        pedido.capturadaEn,
        ahora,
        numeroVigente('captura.envio_pendiente_max_horas'),
      );
      if (vigencia === 'futura') return invalido(c);

      const punto = await d.puntos.porCodigo(pedido.puntoCodigo);
      if (!punto) return sinPunto(c);
      if (punto.estado !== 'activo') return problema(c, 422, 'punto_inactivo', 'Unprocessable');
      if (vigencia === 'vencida') return problema(c, 422, 'captura_vencida', 'Unprocessable');

      const radio = dentroDelRadio(pedido.ubicacion, punto, punto.radioM);
      if (radio === 'fuera') return problema(c, 422, 'fuera_del_radio', 'Unprocessable');

      // FR-017: el día es el de la captura, igual que la unicidad de `capturas`.
      const dia = periodoDia(pedido.capturadaEn, ZONA_HORARIA_PAIS);
      const idAnonimoDia = await idAnonimoDelDia(d, pedido.tokenDispositivo, dia);
      const firmar = (objeto: string) =>
        d.almacen.prepararSubida({
          objeto,
          tipo: pedido.tipoMime,
          maxBytes: pedido.bytes,
          vigenciaS: VIGENCIA_SUBIDA_S,
        });

      const previa = await d.capturas.delIdAnonimo(punto.id, idAnonimoDia);
      if (previa) {
        // Un reintento (por ejemplo, desde la cola) de una reserva que no llegó a subir su archivo.
        if (previa.estado !== 'reservada') {
          return problema(c, 409, 'ya_capturado_hoy', 'Conflict');
        }
        return reservada(c, previa, await firmar(previa.objeto));
      }

      const vigentes = d.detectores ? await d.detectores.vigentes() : [];
      const placasBajoMeta = vigentes.some(
        (detector) => detector.nombre === 'placas' && detector.bajoMeta,
      );
      const resultado = await d.capturas.reservar({
        puntoId: punto.id,
        capturadaEn: pedido.capturadaEn,
        modoGuia: pedido.modoGuia,
        capturaManual: pedido.capturaManual,
        ubicacionImprecisa: radio === 'impreciso',
        idAnonimoDia,
        objeto: `cuarentena/${crypto.randomUUID()}`,
        enviadaDesdeCola: pedido.desdeCola,
        enviadaEn: ahora,
        ...(pedido.zonasAuto !== undefined && { zonasAuto: pedido.zonasAuto }),
        ...(pedido.zonasVecino !== undefined && { zonasVecino: pedido.zonasVecino }),
        ...(pedido.versionDetectoresTel !== undefined && {
          versionDetectoresTel: pedido.versionDetectoresTel,
        }),
        // FR-018: la marca la pone la versión publicada, no el teléfono.
        placasBajoMeta: d.detectores ? placasBajoMeta : pedido.placasBajoMeta === true,
      });
      if (!resultado.ok) return problema(c, 409, 'ya_capturado_hoy', 'Conflict');
      return reservada(c, resultado.captura, await firmar(resultado.captura.objeto));
    })

    .post('/:id/confirmar', sinRegistroDeCuerpo(), async (c) => {
      const pedido = leerConfirmacion(await cuerpoJson(c));
      if (!pedido) return invalido(c);
      const id = c.req.param('id');
      const captura = esUuid(id) ? await d.capturas.obtener(id) : undefined;
      // Solo el teléfono que reservó puede confirmar: su id del día tiene que coincidir.
      const dia = captura && periodoDia(captura.capturadaEn, ZONA_HORARIA_PAIS);
      const propia =
        captura !== undefined &&
        dia !== undefined &&
        (await idAnonimoDelDia(d, pedido.tokenDispositivo, dia)) === captura.idAnonimoDia;
      if (!captura || !propia || captura.estado === 'vencida') {
        return problema(c, 404, 'captura_no_encontrada', 'Not Found');
      }
      if (captura.estado !== 'reservada') {
        if (captura.estado === 'en_cuarentena' && captura.revisadaEn === undefined) {
          await revisarCaptura(captura.id, d);
        }
        return c.body(null, 202);
      }

      if (!(await d.almacen.existe(captura.objeto))) {
        return problema(c, 409, 'archivo_no_recibido', 'Conflict');
      }
      if (!(await d.capturas.cambiarEstado(captura.id, 'reservada', 'en_cuarentena'))) {
        // Otro pedido la cambió entretanto: confirmada (202) o vencida por el cron (404).
        const ahora = await d.capturas.obtener(captura.id);
        if (ahora?.estado !== 'en_cuarentena' && ahora?.estado !== 'revisada') {
          return problema(c, 404, 'captura_no_encontrada', 'Not Found');
        }
      }
      // D-38: quita metadatos, revisa con los mismos detectores y borra el objeto recibido.
      // Si la revisión no termina, queda en cuarentena para el cron (FR-009).
      await revisarCaptura(captura.id, d);
      return c.body(null, 202);
    });
}

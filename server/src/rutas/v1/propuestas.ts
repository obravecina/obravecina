import { Hono, type Context } from 'hono';
import {
  calcularMarcas,
  codigoDesdeSecreto,
  estadoPublico,
  evaluarLugar,
  filtrarComentario,
  finDeRetencionClaveCupo,
  formatearCodigoPropuesta,
  generarSecretoSubida,
  hashCodigoPropuesta,
  hashSecretoSubida,
  idAnonimoCupo,
  normalizarCodigoPropuesta,
  numeroVigente,
  semanaDeCupo,
  validarCapturadaEn,
  VIGENCIA_SUBIDA_S,
  type AreaGeoJson,
  type VeredictoLugar,
} from '@obravecina/domain';
import type { ObraParaProponer, SubidaFirmada } from '@obravecina/ports';
import { revisarPropuesta } from '../../difuminado/revision.js';
import { sinRegistroDeCuerpo } from '../../middleware/sin-registro-de-cuerpo.js';
import { problema } from '../../problema.js';
import type { DependenciasV1 } from './dependencias.js';
import { esUuid, leerConfirmacionPropuesta, leerPedidoPropuesta } from './validacion.js';

/**
 * Rutas públicas de las propuestas de punto (005 historias 1 y 2; contracts/propuestas.openapi.yaml).
 * Reciben la ubicación y el token del teléfono, así que cada una lleva `sinRegistroDeCuerpo()` y
 * ninguna `conMensajeDeError()` (FR-014). El token solo entra al HMAC del cupo semanal (D-61):
 * nunca llega a la base, al registro ni a la respuesta.
 */

async function cuerpoJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return undefined;
  }
}

const invalido = (c: Context) => problema(c, 400, 'pedido_invalido', 'Bad Request');
const sinObra = (c: Context) => problema(c, 404, 'obra_no_encontrada', 'Not Found');
const sinPropuesta = (c: Context) => problema(c, 404, 'propuesta_no_encontrada', 'Not Found');

const CODIGOS_LUGAR: Readonly<Record<Exclude<VeredictoLugar, 'aceptable'>, string>> = {
  dentro_de_la_obra: 'dentro_de_la_obra',
  demasiado_lejos: 'demasiado_lejos',
  ubicacion_imprecisa: 'ubicacion_imprecisa',
};

/** El motivo por el que la obra no admite propuestas, o `undefined` si las admite. */
function motivoNoAcepta(obra: ObraParaProponer): 'obra_sin_area' | 'obra_cerrada' | undefined {
  if (obra.estado !== 'activa') return 'obra_cerrada';
  if (!obra.area) return 'obra_sin_area';
  return undefined;
}

export function crearRutasDisponibilidadPropuesta(d: DependenciasV1) {
  return new Hono().get('/:cui/propuestas/disponibilidad', async (c) => {
    if (!d.propuestas) return problema(c, 404, 'no_encontrado', 'Not Found');
    const obra = await d.propuestas.obraParaProponer(c.req.param('cui'));
    if (!obra) return sinObra(c);
    const motivo = motivoNoAcepta(obra);
    return c.json({
      aceptaPropuestas: motivo === undefined,
      ...(motivo && { motivo }),
      enMaximo: obra.puntosActivos >= obra.maximo,
      ...(!motivo && { area: obra.area }),
      parametros: {
        distanciaMaxM: obra.distanciaMaxM,
        motivoMaxCaracteres: numeroVigente('propuesta.motivo_max_caracteres'),
        esperaGpsS: numeroVigente('captura.espera_gps_s'),
      },
    });
  });
}

export function crearRutasPropuestas(d: DependenciasV1) {
  const repo = d.propuestas;
  return new Hono()
    .post('/', sinRegistroDeCuerpo(), async (c) => {
      if (!repo) return problema(c, 404, 'no_encontrado', 'Not Found');
      const pedido = leerPedidoPropuesta(
        await cuerpoJson(c),
        numeroVigente('propuesta.motivo_max_caracteres'),
      );
      if (!pedido) return invalido(c);
      const ahora = d.reloj.ahora();

      // FR-021: la hora de captura manda, también cuando la propuesta salió de la cola.
      const vigencia = validarCapturadaEn(
        pedido.capturadaEn,
        ahora,
        numeroVigente('captura.envio_pendiente_max_horas'),
      );
      if (vigencia === 'futura') return invalido(c);

      const obra = await repo.obraParaProponer(pedido.cui);
      if (!obra) return sinObra(c);
      const noAcepta = motivoNoAcepta(obra);
      if (noAcepta) return problema(c, 422, noAcepta, 'Unprocessable');
      if (vigencia === 'vencida') return problema(c, 422, 'captura_vencida', 'Unprocessable');

      // D-60: geometría y precisión, del lado conservador.
      const veredicto = evaluarLugar({
        ubicacion: { lat: pedido.lat, lng: pedido.lng },
        precisionM: pedido.precisionM,
        area: obra.area as AreaGeoJson,
        distanciaMaxM: obra.distanciaMaxM,
      });
      if (veredicto !== 'aceptable') {
        return problema(c, 422, CODIGOS_LUGAR[veredicto], 'Unprocessable');
      }

      // FR-011: solo se consulta; el cupo se gasta al confirmar (FR-020).
      const semana = semanaDeCupo(pedido.capturadaEn);
      const clave = await d.claves.claveDelPeriodo(
        'propuesta_semana',
        semana,
        finDeRetencionClaveCupo(semana),
      );
      const idCupo = await idAnonimoCupo(clave, pedido.tokenDispositivo, obra.id, semana);
      if (await repo.cupoUsado(idCupo)) {
        return problema(c, 409, 'ya_propuso_esta_semana', 'Conflict');
      }

      // FR-013: el motivo se filtra antes de guardarse.
      const filtrado = filtrarComentario(pedido.motivo, 'es').comentario;
      if (filtrado === null) return invalido(c);
      const motivo = filtrado.slice(0, numeroVigente('propuesta.motivo_max_caracteres'));

      const secreto = generarSecretoSubida();
      const objeto = `cuarentena/${crypto.randomUUID()}`;
      const subida: SubidaFirmada = await d.almacen.prepararSubida({
        objeto,
        tipo: pedido.tipoMime,
        maxBytes: pedido.bytes,
        vigenciaS: VIGENCIA_SUBIDA_S,
      });
      const reservada = await repo.reservar({
        obraId: obra.id,
        codigoHash: await hashCodigoPropuesta(await codigoDesdeSecreto(secreto)),
        secretoSubidaHash: await hashSecretoSubida(secreto),
        lat: pedido.lat,
        lng: pedido.lng,
        rumbo: pedido.rumbo,
        rumboOrigen: pedido.rumboOrigen,
        inclinacion: pedido.inclinacion ?? null,
        motivo,
        capturadaEn: pedido.capturadaEn,
        objeto,
      });
      return c.json(
        {
          id: reservada.id,
          secretoSubida: secreto,
          subida: { url: subida.url, campos: subida.campos },
          expiraEn: subida.expiraEn.toISOString(),
        },
        201,
      );
    })

    .post('/:id/confirmar', sinRegistroDeCuerpo(), async (c) => {
      if (!repo) return problema(c, 404, 'no_encontrado', 'Not Found');
      const pedido = leerConfirmacionPropuesta(await cuerpoJson(c));
      if (!pedido) return invalido(c);
      const id = c.req.param('id');
      const propuesta = esUuid(id) ? await repo.obtener(id) : undefined;
      // Solo quien reservó conoce el secreto. La respuesta es la misma si no existe o no coincide.
      if (
        !propuesta ||
        propuesta.estado !== 'reservada' ||
        propuesta.secretoSubidaHash !== (await hashSecretoSubida(pedido.secretoSubida))
      ) {
        return sinPropuesta(c);
      }
      const ahora = d.reloj.ahora();

      // D-67: el servidor revisa otra vez, porque la propuesta pudo esperar en la cola del teléfono.
      const descartar = async (estado: 409 | 422, codigo: string) => {
        await repo.descartarReserva(propuesta.id);
        if (propuesta.objeto) await d.almacen.borrar(propuesta.objeto);
        return problema(c, estado, codigo, estado === 409 ? 'Conflict' : 'Unprocessable');
      };
      const vigencia = validarCapturadaEn(
        propuesta.capturadaEn,
        ahora,
        numeroVigente('captura.envio_pendiente_max_horas'),
      );
      if (vigencia !== 'ok') return descartar(422, 'captura_vencida');
      const obra = await repo.obraParaProponerPorId(propuesta.obraId);
      if (!obra) return descartar(422, 'obra_cerrada');
      const noAcepta = motivoNoAcepta(obra);
      if (noAcepta) return descartar(422, noAcepta);
      // El área pudo cambiar entre la reserva y la confirmación. Sin la precisión original, solo
      // se descarta lo que ahora cae dentro de la obra o más lejos de lo permitido.
      const lugar = evaluarLugar({
        ubicacion: { lat: propuesta.lat, lng: propuesta.lng },
        precisionM: 0,
        area: obra.area as AreaGeoJson,
        distanciaMaxM: obra.distanciaMaxM,
      });
      if (lugar !== 'aceptable') return descartar(422, CODIGOS_LUGAR[lugar]);
      if (!propuesta.objeto || !(await d.almacen.existe(propuesta.objeto))) {
        return problema(c, 409, 'archivo_no_recibido', 'Conflict');
      }

      const semana = semanaDeCupo(propuesta.capturadaEn);
      const clave = await d.claves.claveDelPeriodo(
        'propuesta_semana',
        semana,
        finDeRetencionClaveCupo(semana),
      );
      const idCupo = await idAnonimoCupo(clave, pedido.tokenDispositivo, obra.id, semana);

      // D-63: marcas en las dos direcciones, con la propuesta nueva ya entre las pendientes.
      const candidatos = await repo.candidatosDuplicado(obra.id);
      const nueva = {
        id: propuesta.id,
        lat: propuesta.lat,
        lng: propuesta.lng,
        rumbo: propuesta.rumbo,
      };
      const pendientes = [...candidatos.propuestas.filter((p) => p.id !== nueva.id), nueva];
      const marcas = calcularMarcas(pendientes, candidatos.puntos, {
        distanciaM: numeroVigente('propuesta.duplicado_distancia_m'),
        rumboGrados: numeroVigente('propuesta.duplicado_rumbo_grados'),
      });

      const resultado = await repo.confirmar(
        propuesta.id,
        { idAnonimoSemana: idCupo, obraId: obra.id, semana },
        [...marcas].map(([marcaId, marca]) => ({ id: marcaId, marca: marca ?? null })),
      );
      if (resultado === 'cupo_usado') {
        // La base ya borró la reserva (FR-020); falta su foto.
        await d.almacen.borrar(propuesta.objeto);
        return problema(c, 409, 'ya_propuso_esta_semana', 'Conflict');
      }
      if (resultado === 'no_vigente') return sinPropuesta(c);

      // D-38: la revisión del servidor corre ahora; si no termina, el cron la reintenta.
      try {
        await revisarPropuesta(propuesta.id, propuesta.objeto, {
          propuestas: repo,
          almacen: d.almacen,
          ...(d.detectores && { detectores: d.detectores }),
        });
      } catch {
        // La propuesta ya está en revisión; la foto queda pendiente para el cron.
      }
      const codigo = await codigoDesdeSecreto(pedido.secretoSubida);
      return c.json({ codigo: formatearCodigoPropuesta(codigo) }, 201);
    })

    .post('/estado', sinRegistroDeCuerpo(), async (c) => {
      // FR-010, FR-025, D-62: el código va en el cuerpo, no en la URL ni en los registros.
      // Responde solo estado, motivo de rechazo y enlace: nunca foto, motivo ni ubicación.
      if (!repo) return problema(c, 404, 'no_encontrado', 'Not Found');
      const cuerpo = await cuerpoJson(c);
      const codigos =
        cuerpo !== null && typeof cuerpo === 'object'
          ? (cuerpo as Record<string, unknown>)['codigos']
          : undefined;
      if (
        !Array.isArray(codigos) ||
        codigos.length < 1 ||
        codigos.length > 20 ||
        Object.keys(cuerpo as object).some((k) => k !== 'codigos')
      )
        return invalido(c);
      const hashes: string[] = [];
      for (const codigo of codigos) {
        const normal = typeof codigo === 'string' ? normalizarCodigoPropuesta(codigo) : null;
        if (normal === null) return invalido(c);
        hashes.push(await hashCodigoPropuesta(normal));
      }
      const filas = new Map(
        (await repo.estadoPorCodigos([...new Set(hashes)])).map((f) => [f.codigoHash, f]),
      );
      const resultados = [];
      for (const hash of hashes) {
        const fila = filas.get(hash);
        // Un código desconocido responde igual que uno archivado y sin enlace.
        if (!fila) {
          resultados.push({ estado: 'archivada' });
          continue;
        }
        const estado = estadoPublico(fila.estado, fila.archivada);
        const punto =
          fila.puntoId && ['aprobada', 'ajustada', 'fusionada', 'archivada'].includes(estado)
            ? await d.puntos.porId(fila.puntoId)
            : undefined;
        resultados.push({
          estado,
          ...(estado === 'rechazada' &&
            fila.motivoRechazo && { motivoRechazo: fila.motivoRechazo }),
          ...(punto && { punto: { codigo: punto.codigo, nombrePublico: punto.nombrePublico } }),
        });
      }
      return c.json(resultados);
    });
}

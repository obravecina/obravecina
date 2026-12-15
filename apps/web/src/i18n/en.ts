import type { Catalogo } from './es.js';

/** English catalog. Must have exactly the same keys as the Spanish one. */
export const en: Catalogo = {
  app: {
    nombre: 'ObraVecina',
    titulo: 'ObraVecina: have your say on public works in your neighborhood',
  },
  inicio: {
    instrucciones: 'Take a photo from a fixed point and tell us what you think of the work.',
    sinCuenta: 'You don’t need to create an account.',
  },
  idioma: {
    selector: 'Language',
  },
  privacidad: {
    aviso: {
      titulo: 'Before you take the photo',
      ubicacion:
        'Your location is only used to check that you are at the point. It is not stored on the server.',
      cola: 'If there is no signal, your location waits on this phone with the photo, for {{horas}} hours at most, and is deleted when the photo is sent, when it expires or if you delete the pending photo.',
      difuminado: 'Faces and license plates are blurred on your phone before the photo is sent.',
      identificador:
        'An anonymous identifier that changes every day limits photos to one per point per day. It cannot be used to find out who you are.',
      politica: 'Read the full privacy policy (Law 29733).',
      aceptar: 'I accept',
    },
  },
  parametros: {
    captura: {
      radio_validacion_m:
        'Maximum distance, in meters, between the phone and the fixed point to accept the photo.',
      espera_gps_s: 'Seconds to wait for a precise location before going on with an imprecise one.',
      disparo_manual_tras_s: 'Seconds without alignment before the manual shutter is offered.',
      tolerancia_rumbo_grados:
        'Maximum difference in direction, in degrees, from the reference photo.',
      tolerancia_inclinacion_grados:
        'Maximum difference in tilt, in degrees, from the reference photo.',
      fotos_por_telefono_punto_dia: 'Photos one phone can send per point per day.',
      envio_pendiente_max_horas:
        'Hours a photo can wait on the phone before it is sent. Can only go down.',
    },
    difuminado: {
      pendiente_max_horas: 'Hours a photo can wait unblurred on the phone. Can only go down.',
      margen_pct:
        'Extra margin, as a percentage, around each blurred face or plate. Can only go up.',
      lado_max_px: 'Longest side of the stored photo, in pixels. Can only go down.',
      peso_objetivo_kb: 'Approximate size of each stored photo, in kilobytes.',
      umbral_caras: 'Minimum confidence to blur a possible face. Can only go down, to cover more.',
      umbral_placas:
        'Minimum confidence to blur a possible license plate. Can only go down, to cover more.',
    },
    opinion: {
      por_telefono_punto_semana: 'Opinions per person, point and week. Fixed by the constitution.',
      minimo_publicar: 'Minimum opinions to publish a result. Can only go up.',
      ventana_semanas: 'Weeks shown in the opinion trend.',
      temas_max_activos: 'Topics the municipality can have active at the same time.',
      temas_max_por_opinion: 'Topics a resident can mark in one opinion.',
      comentario_max_caracteres: 'Maximum comment length, in characters. Can only go down.',
      huella_red_horas: 'Hours the temporary network fingerprint is kept. Can only go down.',
      coordinadas_min_iguales:
        'Identical opinions that trigger a review for possible coordination.',
      coordinadas_max_redes:
        'Number of different networks above which it is not treated as coordination.',
      coordinadas_max_telefonos:
        'Number of different phones above which it is not treated as coordination.',
    },
    ia: {
      tiempo_max_s: 'Seconds to wait for an AI answer before going on without a draft.',
      modelo_bedrock: 'Amazon Bedrock model the AI uses. Only models with a known price.',
      modelo_vertex: 'Vertex AI model the AI uses. Only models with a known price.',
    },
    cron: {
      intervalo_horas: 'Hours between runs of the scheduled tasks.',
      llamadas_max_ventana:
        'Maximum calls to the scheduled tasks in each interval; any more are rejected.',
    },
  },
};

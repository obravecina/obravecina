/**
 * Catálogo en español (idioma por defecto). Es la referencia: define todas las claves.
 * Constitución, principio IX: ningún texto fijo en el código.
 */
export const es = {
  app: {
    nombre: 'ObraVecina',
    titulo: 'ObraVecina: opina sobre las obras de tu barrio',
  },
  inicio: {
    instrucciones: 'Toma una foto desde un punto fijo y cuéntanos qué te parece la obra.',
    sinCuenta: 'No necesitas crear una cuenta.',
  },
  idioma: {
    selector: 'Idioma',
  },
  privacidad: {
    // FR-019 y principio I (constitución 3.3.2). Si cambia el texto, cambia la versión del aviso
    // y se vuelve a mostrar (research.md D-26).
    aviso: {
      titulo: 'Antes de tomar la foto',
      ubicacion:
        'Tu ubicación solo sirve para comprobar que estás en el punto. No se guarda en el servidor.',
      cola: 'Si no hay señal, tu ubicación espera en este teléfono junto con la foto, como mucho {{horas}} horas, y se borra al enviarse, al vencer o si borras la foto pendiente.',
      difuminado: 'Las caras y las placas se difuminan en tu teléfono antes de enviar la foto.',
      identificador:
        'Un identificador anónimo que cambia cada día limita las fotos a una por punto y día. No sirve para saber quién eres.',
      politica: 'Lee la política de privacidad completa (Ley 29733).',
      aceptar: 'Acepto',
    },
  },
  parametros: {
    captura: {
      radio_validacion_m:
        'Distancia máxima, en metros, entre el teléfono y el punto fijo para aceptar la foto.',
      espera_gps_s:
        'Segundos que se espera una ubicación precisa antes de seguir con una imprecisa.',
      disparo_manual_tras_s:
        'Segundos sin lograr la alineación antes de ofrecer el disparo manual.',
      tolerancia_rumbo_grados:
        'Diferencia máxima de dirección, en grados, con la foto de referencia.',
      tolerancia_inclinacion_grados:
        'Diferencia máxima de inclinación, en grados, con la foto de referencia.',
      fotos_por_telefono_punto_dia: 'Fotos que un mismo teléfono puede enviar por punto y por día.',
      envio_pendiente_max_horas:
        'Horas que una foto puede esperar en el teléfono antes de enviarse. Solo puede bajar.',
    },
    difuminado: {
      pendiente_max_horas:
        'Horas que una foto puede esperar sin difuminar en el teléfono. Solo puede bajar.',
      margen_pct:
        'Margen extra, en porcentaje, alrededor de cada cara o placa difuminada. Solo puede subir.',
      lado_max_px: 'Lado mayor de la foto guardada, en píxeles. Solo puede bajar.',
      peso_objetivo_kb: 'Peso aproximado de cada foto guardada, en kilobytes.',
      umbral_caras:
        'Confianza mínima para difuminar una posible cara. Solo puede bajar, para cubrir más.',
      umbral_placas:
        'Confianza mínima para difuminar una posible placa. Solo puede bajar, para cubrir más.',
    },
    opinion: {
      por_telefono_punto_semana: 'Opiniones por persona, punto y semana. Fijo por la constitución.',
      minimo_publicar: 'Opiniones mínimas para publicar un resultado. Solo puede subir.',
      ventana_semanas: 'Semanas que se muestran en la tendencia de opiniones.',
      temas_max_activos: 'Temas que la municipalidad puede tener activos a la vez.',
      temas_max_por_opinion: 'Temas que un vecino puede marcar en una opinión.',
      comentario_max_caracteres: 'Largo máximo del comentario, en caracteres. Solo puede bajar.',
      huella_red_horas: 'Horas que se guarda la huella temporal de red. Solo puede bajar.',
      coordinadas_min_iguales:
        'Opiniones iguales que activan la revisión por posible coordinación.',
      coordinadas_max_redes: 'Redes distintas a partir de las cuales no se considera coordinación.',
      coordinadas_max_telefonos:
        'Teléfonos distintos a partir de los cuales no se considera coordinación.',
    },
    ia: {
      tiempo_max_s: 'Segundos que se espera una respuesta de la IA antes de seguir sin borrador.',
      modelo_bedrock: 'Modelo de Amazon Bedrock que usa la IA. Solo modelos con precio conocido.',
      modelo_vertex: 'Modelo de Vertex AI que usa la IA. Solo modelos con precio conocido.',
    },
    cron: {
      intervalo_horas: 'Horas entre las corridas de las tareas programadas.',
      llamadas_max_ventana:
        'Llamadas máximas a las tareas programadas en cada intervalo; las demás se rechazan.',
    },
  },
} as const;

/** Misma forma que el catálogo en español, con cualquier texto como valor. */
export type Catalogo = Textos<typeof es>;
type Textos<T> = { readonly [K in keyof T]: T[K] extends string ? string : Textos<T[K]> };

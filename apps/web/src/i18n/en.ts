import type { Catalogo } from './es.js';

/** English catalog. Must have exactly the same keys as the Spanish one. */
export const en: Catalogo = {
  app: {
    nombre: 'ObraVecina',
    titulo: 'ObraVecina: have your say on public works in your neighborhood',
  },
  panel: {
    titulo: 'Municipal dashboard',
    entrar: 'Sign in',
    continuar: 'Continue',
    correo: 'Email',
    contrasena: 'Password',
    codigo: '6-digit code',
    configurar: 'Add this key to your authenticator app and enter the code it shows.',
    verificar: 'Open your authenticator app and enter the current code.',
    recuperar: 'Use a recovery code',
    recuperacion: 'Recovery code',
    volver: 'Back',
    guardados: 'I saved my codes',
    guardar:
      'Save these codes somewhere safe. You will only see them once and each code works once.',
    codigos: 'Recovery codes',
    cerrar: 'Sign out',
    activa: 'Signed in',
    espera: 'Checking…',
    privacidad: 'Session privacy',
    aviso:
      'The sign-in service stores your IP address and browser for account security only. Only authorized staff responsible for security can see them. Sessions last up to {{horas}} hours. This information is deleted when you sign out or, after expiry, by the next cleanup, every {{intervalo}} hours. It is not used for analytics or copied to the audit log.',
    entrarDemo: 'Sign in as demo staff',
    demoAviso:
      'The demo municipality resets every {{horas}} hours. You cannot invite staff or change roles.',
    demoBanner: 'Demo mode: data resets every {{horas}} hours',
    nav: 'Dashboard navigation',
    obras: 'Works',
    funcionarios: 'Staff',
    auditoria: 'Audit log',
    sinObras: 'There are no works registered for your municipality.',
    cargando: 'Loading…',
    noDisponible: 'This page is not available.',
    proximamente: 'This section will be available in the next update.',
    volverObras: 'Back to works',
    volverObra: 'Back to work',
    obra: {
      noEncontrada: 'We could not find this work.',
      preocupaciones: 'Concerns',
      pocasOpiniones: 'There are too few opinions to show figures yet.',
      promedio: 'Average: {{valor}} / 5 ({{base}} opinions)',
      distribucion: 'Rating distribution',
      estrella: '{{n}} star: {{cantidad}}',
      temas: 'Top topics',
      temaConteo: '{{nombre}}: {{cantidad}}',
      sinTemas: 'No topics have been selected yet.',
      tendencia: 'Weekly trend',
      semanaSinDatos: '{{semana}}: too few opinions',
      semanaConDatos: '{{semana}}: {{valor}} / 5 ({{base}} opinions)',
      sinTendencia: 'There are no weeks with opinions yet.',
      puntosSinFotos: 'Points without photos',
      todosConFotos: 'All active points have an approved photo within the last {{dias}} days.',
      ultimaFoto: 'Last approved photo: {{fecha}}',
      sinFotoAprobada: 'No approved photo',
      pendientes: 'Pending review',
      colaFotos: 'Photos: {{n}}',
      colaComentarios: 'Comments: {{n}}',
      colaPreguntas: 'Questions: {{n}}',
      colaPropuestas: 'Proposed points: {{n}}',
      grupoTitulo: 'Separated opinions notice',
      grupoTexto:
        'A group of {{cantidad}} opinions was separated on {{dia}} for possible coordination.',
      grupoSoloLectura: 'Your role only allows viewing this notice.',
      grupoReintegrar: 'Restore opinions',
      grupoMantenerFuera: 'Keep excluded',
      grupoReintegrado: 'The group was restored to the results.',
      grupoMantenidoFuera: 'The group remains excluded from the results.',
    },
    fotos: {
      titulo: 'Photos pending moderation',
      vacia: 'There are no photos pending moderation for this work.',
      atajosTeclado:
        'Shortcuts on a focused row: A to approve, R to reject, 1–5 to pick a reason, Escape to cancel.',
      soloLectura: 'Your role only allows viewing the queue without approving or rejecting.',
      imagenAlt: 'Pending photo from point {{punto}}',
      sinVistaPrevia: 'Preview unavailable.',
      capturada: 'Captured: {{fecha}}',
      seBorra: 'Automatically deleted: {{fecha}}',
      porVencer: 'Expiring soon',
      corregidaServidor: 'Corrected on server',
      capturaManual: 'Manual capture',
      ubicacionImprecisa: 'Imprecise location',
      aprobar: 'Approve',
      aprobarConZonas: 'Approve ({{n}} extra zones)',
      rechazar: 'Reject',
      difuminarExtra: 'Blur extra zones',
      deshacerZona: 'Undo zone',
      ayudaZonas: 'Click or drag on the image to cover a zone before approving.',
      motivoTitulo: 'Rejection reason',
      motivos: {
        no_muestra_la_obra: 'Does not show the work',
        datos_personales_visibles: 'Visible personal data',
        contenido_inapropiado: 'Inappropriate content',
        duplicada: 'Duplicate',
        borrosa_o_mal_encuadrada: 'Blurry or poorly framed',
      },
      notaInterna: 'Optional internal note (max {{max}} characters)',
      confirmarRechazo: 'Confirm rejection and delete photo',
      cancelar: 'Cancel',
      aprobada: 'Photo from point {{punto}} approved.',
      rechazada: 'Photo from point {{punto}} rejected and deleted.',
    },
    comentarios: {
      titulo: 'Comments pending moderation',
      avisoPrivado: 'Approved comments remain visible only in the municipal dashboard.',
      soloLectura: 'Your role only allows reading comments without approving or rejecting.',
      vacia: 'There are no comments pending moderation for this work.',
      meta: 'Week {{semana}} · Rating {{calificacion}} / 5',
      tuvoOcultamiento: 'Possible personal data was redacted before saving.',
      aprobar: 'Approve',
      rechazar: 'Reject',
      aprobado: 'Comment approved (visible only in the dashboard).',
      rechazado: 'Comment rejected.',
    },
    preguntas: {
      titulo: 'Pending questions',
      pendientes: 'There are {{n}} pending questions.',
      aviso: 'Reviewing and answering questions arrives with specification 006.',
    },
    propuestas: {
      titulo: 'Pending proposed points',
      pendientes: 'There are {{n}} pending proposed points.',
      aviso: 'Reviewing and deciding on proposed points arrives with specification 005.',
    },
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
      huellaRed:
        'To detect coordinated opinions we use a temporary fingerprint of your network. It is deleted after {{horas}} hours and never blocks your opinion.',
      politica: 'Read the full privacy policy (Law 29733).',
      aceptar: 'I accept',
    },
    pagina: {
      titulo: 'Privacy policy',
      intro:
        'This is how we protect your data when you take a photo with ObraVecina, under Peru’s personal data protection law (Law 29733).',
    },
  },
  punto: {
    cargando: 'Loading the point…',
    noEncontrado: 'We could not find this point. Check the QR code.',
    error: 'We could not load the point. Check your connection and try again.',
    obra: 'Work: {{nombre}}',
    inactivo: 'This point no longer takes photos.',
    irAlPunto: 'Go to the point',
  },
  llegada: {
    distancia: 'You are {{metros}} m from the point. Walk towards {{grados}}° (0° is north).',
    buscando: 'Finding your location…',
    sinUbicacion:
      'Without your location we cannot check that you are at the point. Turn it on to continue.',
    fuera: 'Get closer to the point to take the photo.',
    esperandoGps: 'Waiting for a more precise location. If you can, move to an open spot.',
    imprecisa: 'Imprecise location',
    abrirCamara: 'Open the camera',
  },
  permisos: {
    titulo: 'Why we ask for permissions',
    camara: 'The camera takes the photo of the point.',
    ubicacion: 'Your location checks that you are at the point.',
    orientacion: 'The orientation helps you aim like the earlier photos.',
    continuar: 'Continue',
  },
  captura: {
    noIngreses: 'Do not enter the work site: take the photo from outside, in a safe spot.',
    camaraNoDisponible: 'We could not open the camera. Check the permission and try again.',
    silueta: 'Outline of the earlier photo',
    guia: {
      buscando_ubicacion: 'Finding your location…',
      fuera_del_radio: 'You are outside the point. Get closer.',
      ubicacion_imprecisa:
        'Imprecise location. The photo will be marked so it can be reviewed more carefully.',
      alineando: 'Aim like the earlier photo.',
      alineado: 'Hold still, almost there.',
      disparada: 'Photo taken.',
      manual_disponible: 'If you cannot line up the image, take the photo with the button.',
      orientacionDenegada: 'You did not allow orientation. The guide will use only the outline.',
      sinSilueta:
        'This point does not have a reference photo yet. The guide uses the compass and the tilt.',
      sinBrujulaNiSilueta:
        'There is no compass and no outline to line up. You can take the photo with the button.',
    },
    disparar: 'Take the photo',
    enviando: 'Sending the photo…',
    enviada: 'Photo sent. Thank you for your contribution.',
    pendiente: 'No connection: the photo is in Pending and will be sent when the signal is back.',
    rechazada: 'The photo could not be accepted. Try another day or another point.',
    sinDifuminado: 'We could not blur the photo, so it was not sent.',
  },
  difuminado: {
    progreso: 'Blurring faces and plates…',
    revision: 'Review the protected photo before sending it.',
    enviar: 'Send',
    fotoProtegida: 'Protected photo',
    lienzo: 'Protected photo: tap a zone to blur it',
    zonasAyuda:
      'Tap a zone to blur it. Drag to change the size. With the keyboard, arrows move the point, Enter adds a zone and Backspace undoes the last one.',
    zonasVecino: 'Zones you added: {{n}}',
    deshacer: 'Undo',
    pendiente:
      'The photo stays saved on this phone and will be blurred when possible. It was not sent.',
    pendientesVencidas: '{{n}} photos were deleted because they could not be blurred in time.',
    placasBajoMeta: {
      aviso: 'This version may not detect every plate. Tap the ones you see to cover them.',
    },
  },
  errores: {
    panel: {
      credenciales_invalidas: 'Check your email, password and code.',
      sin_sesion: 'Your session expired. Please sign in again.',
      conexion: 'Could not reach the dashboard. Please try again.',
      demo_no_disponible: 'Demo access is not available on this installation.',
      prohibido: 'Your role does not have permission to perform this action.',
      ya_moderado: 'Someone else already moderated this item.',
      motivo_invalido: 'Choose one of the allowed rejection reasons.',
      nota_muy_larga: 'The internal note exceeds the maximum allowed length.',
      error_borrado: 'Could not delete the photo file. The rejection was not confirmed.',
      error_difuminado: 'Could not apply extra blurring. The photo was not approved.',
      decision_invalida: 'The requested decision is not valid.',
      archivo_no_encontrado: 'Could not find the photo file to approve.',
    },
    difuminado: {
      modelo_no_carga: 'We could not load the models that blur the photo.',
      huella_invalida: 'The blur models do not match the published ones.',
      fallo_deteccion: 'We could not look for faces and plates in the photo.',
      fallo_codificacion: 'We could not prepare the protected photo.',
    },
    captura: {
      punto_no_encontrado: 'We could not find this point. Check the QR code.',
      punto_inactivo: 'This point no longer takes photos.',
      fuera_del_radio: 'You are outside the point. Get closer to take the photo.',
      ya_capturado_hoy:
        'You already took a photo of this point today. Come back tomorrow or photograph another point.',
      captura_vencida:
        'This photo waited too long on the phone and can no longer be sent. Take it again.',
      pedido_invalido: 'We could not send the photo. Try again.',
      captura_no_encontrada: 'We could not find this photo to send it. Take it again.',
      archivo_no_recibido: 'The photo has not arrived yet. It will be sent again.',
    },
    opinion: {
      ya_opino_esta_semana:
        'You already gave your opinion on this point this week. Thank you for the photo!',
      captura_invalida: 'We could not save the opinion because the photo was not recorded.',
      temas_invalidos: 'Some topics are not available. Choose others.',
      pedido_invalido: 'We could not send the opinion. Check the details and try again.',
    },
  },
  mapa: {
    enlace: 'Map',
    titulo: 'Map of works and points',
    lienzo: 'Map of the demonstration area',
    indicacion: 'Choose a point. The map shows the work, the distance and which way to walk.',
    cargando: 'Loading the points on the map…',
    error: 'We could not load the map. Check your connection and try again.',
    vacio: 'There are no active points in this part of the map.',
    obra: 'Work: {{nombre}}',
    distancia: 'You are {{metros}} m away. Walk towards {{grados}}° (0° is north).',
    ir: 'Go to the point',
  },
  pendientes: {
    enlace: 'Pending',
    titulo: 'Photos waiting to be sent',
    vacia: 'You have no pending photos. Photos you take without signal will appear here.',
    foto: 'Point {{codigo}}, taken on {{tomada}}. Deleted if not sent before {{vence}}.',
    borrar: 'Delete the photo of point {{codigo}}',
    vencidas: '{{n}} pending photos were deleted because they could not be sent in time.',
  },
  opinion: {
    pregunta: 'How is this work going?',
    escala: ['1 · Very bad', '2 · Bad', '3 · Fair', '4 · Good', '5 · Very good'],
    temas: 'Topics',
    comentario: 'Comment (optional)',
    abrirComentario: 'Add a comment',
    soloMunicipalidad: 'Only the municipality reads it.',
    enviar: 'Send',
    ahoraNo: 'Not now',
    yaOpino: 'You already gave your opinion on this point this week. Thank you for the photo!',
    gracias: 'Thank you for your opinion.',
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
    auditoria: { conservacion_anios: 'Years to retain names in the audit log.' },
    panel: {
      sesion_inactividad_min: 'Minutes of inactivity before sign-out.',
      sesion_max_horas: 'Maximum session length in hours.',
      nota_rechazo_max_caracteres:
        'Maximum length of a rejection’s internal note, in characters. Can only go down.',
      respuesta_max_caracteres:
        'Maximum length of a municipality reply, in characters. Can only go down.',
      punto_sin_fotos_dias: 'Days without approved photos before flagging a point.',
    },
    fotos: {
      cuarentena_max_dias:
        'Maximum days an unmoderated photo is kept before deletion. Can only go down.',
      aviso_por_vencer_dias:
        'Days before deletion when a photo is flagged as expiring soon in the queue.',
    },
    demo: {
      reinicio_horas: 'Hours between each automatic reset of the demo municipality.',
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

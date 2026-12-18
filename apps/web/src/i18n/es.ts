/**
 * Catálogo en español (idioma por defecto). Es la referencia: define todas las claves.
 * Constitución, principio IX: ningún texto fijo en el código.
 */
export const es = {
  app: {
    nombre: 'ObraVecina',
    titulo: 'ObraVecina: opina sobre las obras de tu barrio',
  },
  panel: {
    titulo: 'Panel municipal',
    entrar: 'Entrar',
    continuar: 'Continuar',
    correo: 'Correo electrónico',
    contrasena: 'Contraseña',
    codigo: 'Código de 6 dígitos',
    configurar:
      'Añade esta clave a tu aplicación de autenticación y escribe el código que aparezca.',
    verificar: 'Abre tu aplicación de autenticación e introduce el código actual.',
    recuperar: 'Usar un código de recuperación',
    recuperacion: 'Código de recuperación',
    volver: 'Volver',
    guardados: 'Ya los guardé',
    guardar:
      'Guarda estos códigos en un lugar seguro. Solo se muestran ahora y cada uno sirve una vez.',
    codigos: 'Códigos de recuperación',
    cerrar: 'Cerrar sesión',
    activa: 'Sesión iniciada',
    espera: 'Verificando…',
    privacidad: 'Privacidad de la sesión',
    aviso:
      'El servicio de inicio de sesión guarda tu dirección IP y tu navegador solo para la seguridad de tu cuenta. Solo el personal autorizado de seguridad tiene acceso. La sesión dura hasta {{horas}} horas. Los datos se borran al cerrar sesión o, si vence, a más tardar en la siguiente limpieza, cada {{intervalo}} horas. No se usan para analítica ni se copian a la auditoría.',
    entrarDemo: 'Entrar como funcionario de demostración',
    demoAviso:
      'La municipalidad de demostración se reinicia cada {{horas}} horas. No puedes invitar personas ni cambiar roles.',
    demoBanner: 'Modo demostración: los datos se reinician cada {{horas}} horas',
    nav: 'Navegación del panel',
    obras: 'Obras',
    funcionarios: 'Funcionarios',
    auditoria: 'Auditoría',
    sinObras: 'No hay obras registradas en tu municipalidad.',
    cargando: 'Cargando…',
    noDisponible: 'Esta pantalla no está disponible.',
    proximamente: 'Esta sección estará disponible en la siguiente actualización.',
    volverObras: 'Volver a obras',
    volverObra: 'Volver a la obra',
    obra: {
      noEncontrada: 'No encontramos esta obra.',
      preocupaciones: 'Preocupaciones',
      pocasOpiniones: 'Aún hay pocas opiniones para mostrar cifras.',
      promedio: 'Promedio: {{valor}} / 5 ({{base}} opiniones)',
      distribucion: 'Distribución de calificaciones',
      estrella: '{{n}} estrella: {{cantidad}}',
      temas: 'Temas más marcados',
      temaConteo: '{{nombre}}: {{cantidad}}',
      sinTemas: 'Todavía no hay temas marcados.',
      tendencia: 'Tendencia semanal',
      semanaSinDatos: '{{semana}}: pocas opiniones',
      semanaConDatos: '{{semana}}: {{valor}} / 5 ({{base}} opiniones)',
      sinTendencia: 'Todavía no hay semanas con opiniones.',
      puntosSinFotos: 'Puntos sin fotos',
      todosConFotos:
        'Todos los puntos activos tienen una foto aprobada en los últimos {{dias}} días.',
      ultimaFoto: 'Última foto aprobada: {{fecha}}',
      sinFotoAprobada: 'Sin foto aprobada',
      pendientes: 'Pendientes de revisión',
      colaFotos: 'Fotos: {{n}}',
      colaComentarios: 'Comentarios: {{n}}',
      colaPreguntas: 'Preguntas: {{n}}',
      colaPropuestas: 'Puntos propuestos: {{n}}',
      grupoTitulo: 'Advertencia de opiniones separadas',
      grupoTexto:
        'Se separó un grupo de {{cantidad}} opiniones el {{dia}} por posible coordinación.',
      grupoSoloLectura: 'Tu rol solo permite ver esta advertencia.',
      grupoReintegrar: 'Reintegrar opiniones',
      grupoMantenerFuera: 'Mantener fuera',
      grupoReintegrado: 'El grupo fue reintegrado a los resultados.',
      grupoMantenidoFuera: 'El grupo se mantiene fuera de los resultados.',
    },
    fotos: {
      titulo: 'Fotos pendientes de moderación',
      vacia: 'No hay fotos pendientes de moderación en esta obra.',
      atajosTeclado:
        'Atajos en una fila enfocada: A para aprobar, R para rechazar, 1–5 para elegir motivo, Escape para cancelar.',
      soloLectura: 'Tu rol solo permite revisar la cola sin aprobar ni rechazar.',
      imagenAlt: 'Foto pendiente del punto {{punto}}',
      sinVistaPrevia: 'Vista previa no disponible.',
      capturada: 'Capturada: {{fecha}}',
      seBorra: 'Se borra automáticamente: {{fecha}}',
      porVencer: 'Por vencer',
      corregidaServidor: 'Corregida en servidor',
      capturaManual: 'Captura manual',
      ubicacionImprecisa: 'Ubicación imprecisa',
      aprobar: 'Aprobar',
      aprobarConZonas: 'Aprobar ({{n}} zonas extra)',
      rechazar: 'Rechazar',
      difuminarExtra: 'Difuminar zonas extra',
      deshacerZona: 'Deshacer zona',
      ayudaZonas: 'Haz clic o arrastra sobre la imagen para cubrir una zona antes de aprobar.',
      motivoTitulo: 'Motivo de rechazo',
      motivos: {
        no_muestra_la_obra: 'No muestra la obra',
        datos_personales_visibles: 'Datos personales visibles',
        contenido_inapropiado: 'Contenido inapropiado',
        duplicada: 'Duplicada',
        borrosa_o_mal_encuadrada: 'Borrosa o mal encuadrada',
      },
      notaInterna: 'Nota interna opcional (máximo {{max}} caracteres)',
      confirmarRechazo: 'Confirmar rechazo y borrar foto',
      cancelar: 'Cancelar',
      aprobada: 'Foto del punto {{punto}} aprobada.',
      rechazada: 'Foto del punto {{punto}} rechazada y eliminada.',
    },
    comentarios: {
      titulo: 'Comentarios pendientes de moderación',
      avisoPrivado: 'Los comentarios aprobados siguen visibles solo en el panel municipal.',
      soloLectura: 'Tu rol solo permite leer comentarios sin aprobar ni rechazar.',
      vacia: 'No hay comentarios pendientes de moderación en esta obra.',
      meta: 'Semana {{semana}} · Calificación {{calificacion}} / 5',
      tuvoOcultamiento: 'Se ocultaron posibles datos personales antes de guardar.',
      aprobar: 'Aprobar',
      rechazar: 'Rechazar',
      aprobado: 'Comentario aprobado (solo visible en el panel).',
      rechazado: 'Comentario rechazado.',
    },
    preguntas: {
      titulo: 'Preguntas pendientes',
      pendientes: 'Hay {{n}} preguntas pendientes.',
      aviso: 'La revisión y respuesta de preguntas llega con la especificación 006.',
    },
    propuestas: {
      titulo: 'Puntos propuestos pendientes',
      pendientes: 'Hay {{n}} puntos propuestos pendientes.',
      aviso: 'La revisión y decisión sobre puntos propuestos llega con la especificación 005.',
    },
    roles: {
      lectura: 'Lectura',
      moderacion: 'Moderación',
      administracion: 'Administración',
    },
    estadosFuncionario: {
      invitado: 'Invitado',
      activo: 'Activo',
      de_baja: 'De baja',
    },
    auditoriaVista: {
      titulo: 'Registro de auditoría',
      soloLectura:
        'Solo admite nuevas entradas. Ninguna persona del panel puede editar ni borrar este registro.',
      filtroObra: 'Obra',
      filtroPersona: 'Persona (identificador)',
      filtroPersonaPlaceholder: 'Opcional',
      filtroAccion: 'Acción',
      todas: 'Todas',
      filtrar: 'Filtrar',
      limpiar: 'Limpiar',
      vacia: 'No hay entradas de auditoría con los filtros seleccionados.',
      anonimizada: 'Persona anonimizada',
      meta: '{{persona}} · {{fecha}}',
      elemento: 'Elemento: {{tipo}} {{id}}',
      motivo: 'Motivo: {{motivo}}',
      nota: 'Nota interna: {{nota}}',
      acciones: {
        foto_aprobada: 'Foto aprobada',
        foto_rechazada: 'Foto rechazada',
        comentario_aprobado: 'Comentario aprobado',
        comentario_rechazado: 'Comentario rechazado',
        grupo_decidido: 'Grupo sospechoso decidido',
        funcionario_invitado: 'Funcionario invitado',
        funcionario_baja: 'Funcionario dado de baja',
        rol_cambiado: 'Rol cambiado',
        segundo_factor_reiniciado: 'Segundo factor reiniciado',
      },
    },
    funcionariosVista: {
      titulo: 'Funcionarios de la municipalidad',
      nota: 'Los cambios de rol se aplican desde la siguiente acción. Las personas invitadas configuran su segundo factor al entrar.',
      invitarTitulo: 'Invitar funcionario',
      nombre: 'Nombre completo',
      rol: 'Rol inicial',
      invitar: 'Enviar invitación',
      invitado: 'Se registró la invitación para {{correo}}.',
      vacia: 'No hay funcionarios registrados.',
      tuCuenta: 'Tu cuenta',
      cuentaDemo: 'Cuenta de demostración',
      cambiarRol: 'Rol',
      rolActualizado: 'Rol actualizado. Vale desde la siguiente acción.',
      reiniciarFactor: 'Reiniciar segundo factor',
      factorReiniciado: 'Segundo factor reiniciado y sesiones cerradas.',
      darDeBaja: 'Dar de baja',
      bajaAplicada: 'Funcionario dado de baja. Sus sesiones fueron cerradas.',
    },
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
      huellaRed:
        'Para detectar opiniones coordinadas usamos una huella temporal de tu red. Se borra a las {{horas}} horas y nunca bloquea tu opinión.',
      politica: 'Lee la política de privacidad completa (Ley 29733).',
      aceptar: 'Acepto',
    },
    pagina: {
      titulo: 'Política de privacidad',
      intro:
        'Así cuidamos tus datos cuando tomas una foto con ObraVecina, según la Ley 29733 de protección de datos personales.',
    },
  },
  punto: {
    cargando: 'Cargando el punto…',
    noEncontrado: 'No encontramos este punto. Revisa el código QR.',
    error: 'No pudimos cargar el punto. Revisa tu conexión e inténtalo de nuevo.',
    obra: 'Obra: {{nombre}}',
    inactivo: 'Este punto ya no recibe fotos.',
    irAlPunto: 'Ir al punto',
  },
  llegada: {
    distancia: 'Estás a {{metros}} m del punto. Camina hacia los {{grados}}° (0° es el norte).',
    buscando: 'Buscando tu ubicación…',
    sinUbicacion:
      'Sin tu ubicación no podemos comprobar que estás en el punto. Actívala para seguir.',
    fuera: 'Acércate al punto para tomar la foto.',
    esperandoGps: 'Esperando una ubicación más precisa. Si puedes, ve a un lugar despejado.',
    imprecisa: 'Ubicación imprecisa',
    abrirCamara: 'Abrir la cámara',
  },
  permisos: {
    titulo: 'Para qué pedimos permisos',
    camara: 'La cámara toma la foto del punto.',
    ubicacion: 'La ubicación comprueba que estás en el punto.',
    orientacion: 'La orientación ayuda a apuntar igual que en las fotos anteriores.',
    continuar: 'Continuar',
  },
  captura: {
    noIngreses: 'No ingreses a la obra: toma la foto desde afuera, en un lugar seguro.',
    camaraNoDisponible: 'No pudimos abrir la cámara. Revisa el permiso e inténtalo de nuevo.',
    silueta: 'Silueta de la foto anterior',
    guia: {
      buscando_ubicacion: 'Buscando tu ubicación…',
      fuera_del_radio: 'Estás fuera del punto. Acércate.',
      ubicacion_imprecisa:
        'Ubicación imprecisa. La foto se marcará así para que la revisen con más cuidado.',
      alineando: 'Apunta igual que en la foto anterior.',
      alineado: 'Quieto, ya casi.',
      disparada: 'Foto tomada.',
      manual_disponible: 'Si no logras alinear la imagen, toma la foto con el botón.',
      orientacionDenegada: 'No diste permiso para la orientación. La guía usará solo la silueta.',
      sinSilueta:
        'Este punto todavía no tiene foto de referencia. La guía usa la brújula y la inclinación.',
      sinBrujulaNiSilueta:
        'No hay brújula ni silueta para alinear. Puedes tomar la foto con el botón.',
    },
    disparar: 'Tomar la foto',
    enviando: 'Enviando la foto…',
    enviada: 'Foto enviada. Gracias por tu aporte.',
    pendiente: 'Sin conexión: la foto quedó en Pendientes y se enviará sola al volver la señal.',
    rechazada: 'No se pudo aceptar la foto. Inténtalo otro día o en otro punto.',
    sinDifuminado: 'No pudimos difuminar la foto, así que no se envió.',
  },
  difuminado: {
    progreso: 'Difuminando caras y placas…',
    revision: 'Revisa la foto protegida antes de enviarla.',
    enviar: 'Enviar',
    fotoProtegida: 'Foto protegida',
    lienzo: 'Foto protegida: toca una zona para difuminarla',
    zonasAyuda:
      'Toca una zona para difuminarla. Arrastra para cambiar el tamaño. Con el teclado, las flechas mueven el punto, Enter agrega una zona y Retroceso deshace la última.',
    zonasVecino: 'Zonas que agregaste: {{n}}',
    deshacer: 'Deshacer',
    pendiente:
      'La foto quedó guardada en este teléfono y se difuminará cuando sea posible. No se envió.',
    pendientesVencidas: 'Se borraron {{n}} fotos que no se pudieron difuminar a tiempo.',
    placasBajoMeta: {
      aviso: 'Esta versión puede no detectar todas las placas. Toca las que veas para cubrirlas.',
    },
  },
  errores: {
    panel: {
      credenciales_invalidas: 'Revisa el correo, la contraseña y el código.',
      sin_sesion: 'La sesión venció. Vuelve a entrar.',
      conexion: 'No pudimos conectar con el panel. Inténtalo de nuevo.',
      demo_no_disponible: 'El acceso de demostración no está disponible en esta instalación.',
      prohibido: 'Tu rol no tiene permiso para realizar esta acción.',
      no_encontrado: 'No encontramos el registro solicitado.',
      pedido_invalido: 'Revisa los datos ingresados e inténtalo de nuevo.',
      rol_invalido: 'Elige uno de los tres roles permitidos.',
      ya_existe: 'Ya existe un funcionario con ese correo.',
      dado_de_baja: 'Esta cuenta ya está dada de baja.',
      ya_moderado: 'Otra persona ya moderó este elemento.',
      motivo_invalido: 'Elige uno de los motivos de rechazo permitidos.',
      nota_muy_larga: 'La nota interna supera el largo máximo permitido.',
      error_borrado: 'No se pudo borrar el archivo de la foto. El rechazo no se confirmó.',
      error_difuminado: 'No se pudo aplicar el difuminado extra. La foto no se aprobó.',
      decision_invalida: 'La decisión indicada no es válida.',
      archivo_no_encontrado: 'No se encontró el archivo de la foto para aprobarla.',
    },
    difuminado: {
      modelo_no_carga: 'No pudimos cargar los modelos para difuminar la foto.',
      huella_invalida: 'Los modelos de difuminado no coinciden con los publicados.',
      fallo_deteccion: 'No pudimos buscar caras y placas en la foto.',
      fallo_codificacion: 'No pudimos preparar la foto protegida.',
    },
    captura: {
      punto_no_encontrado: 'No encontramos este punto. Revisa el código QR.',
      punto_inactivo: 'Este punto ya no recibe fotos.',
      fuera_del_radio: 'Estás fuera del punto. Acércate para tomar la foto.',
      ya_capturado_hoy:
        'Ya tomaste una foto de este punto hoy. Vuelve mañana o fotografía otro punto.',
      captura_vencida:
        'Esta foto esperó demasiado en el teléfono y ya no se puede enviar. Tómala de nuevo.',
      pedido_invalido: 'No pudimos enviar la foto. Inténtalo de nuevo.',
      captura_no_encontrada: 'No encontramos esta foto para enviarla. Tómala de nuevo.',
      archivo_no_recibido: 'La foto todavía no llegó. Se intentará enviar de nuevo.',
    },
    opinion: {
      ya_opino_esta_semana: 'Ya opinaste sobre este punto esta semana. ¡Gracias por la foto!',
      captura_invalida: 'No pudimos guardar la opinión porque la foto no quedó registrada.',
      temas_invalidos: 'Algunos temas no están disponibles. Elige otros.',
      pedido_invalido: 'No pudimos enviar la opinión. Revisa los datos e inténtalo de nuevo.',
    },
  },
  mapa: {
    enlace: 'Mapa',
    titulo: 'Mapa de obras y puntos',
    lienzo: 'Mapa de la zona de demostración',
    indicacion: 'Elige un punto. El mapa te muestra la obra, la distancia y hacia dónde caminar.',
    cargando: 'Cargando los puntos del mapa…',
    error: 'No pudimos cargar el mapa. Revisa tu conexión e inténtalo de nuevo.',
    vacio: 'No hay puntos activos en esta parte del mapa.',
    obra: 'Obra: {{nombre}}',
    distancia: 'Estás a {{metros}} m. Camina hacia los {{grados}}° (0° es el norte).',
    ir: 'Ir al punto',
  },
  pendientes: {
    enlace: 'Pendientes',
    titulo: 'Fotos pendientes de envío',
    vacia: 'No tienes fotos pendientes. Las que tomes sin señal aparecerán aquí.',
    foto: 'Punto {{codigo}}, tomada el {{tomada}}. Se borra si no se envía antes del {{vence}}.',
    borrar: 'Borrar la foto del punto {{codigo}}',
    vencidas: 'Se borraron {{n}} fotos pendientes que no se enviaron a tiempo.',
  },
  opinion: {
    pregunta: '¿Cómo va esta obra?',
    escala: ['1 · Muy mal', '2 · Mal', '3 · Regular', '4 · Bien', '5 · Muy bien'],
    temas: 'Temas',
    comentario: 'Comentario (opcional)',
    abrirComentario: 'Agregar un comentario',
    soloMunicipalidad: 'Solo lo lee la municipalidad.',
    enviar: 'Enviar',
    ahoraNo: 'Ahora no',
    yaOpino: 'Ya opinaste sobre este punto esta semana. ¡Gracias por la foto!',
    gracias: 'Gracias por tu opinión.',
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
    auditoria: { conservacion_anios: 'Años de conservación del nombre en la auditoría.' },
    panel: {
      sesion_inactividad_min: 'Minutos sin actividad antes del cierre de sesión.',
      sesion_max_horas: 'Duración máxima de la sesión en horas.',
      nota_rechazo_max_caracteres:
        'Largo máximo de la nota interna de un rechazo, en caracteres. Solo puede bajar.',
      respuesta_max_caracteres:
        'Largo máximo de una respuesta de la municipalidad, en caracteres. Solo puede bajar.',
      punto_sin_fotos_dias: 'Días sin fotos aprobadas para marcar un punto como pendiente.',
    },
    fotos: {
      cuarentena_max_dias:
        'Días máximos que una foto sin moderar permanece antes de borrarse. Solo puede bajar.',
      aviso_por_vencer_dias:
        'Días antes del borrado en que una foto se marca como por vencer en la cola.',
    },
    demo: {
      reinicio_horas: 'Horas entre cada reinicio automático de la municipalidad de demostración.',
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

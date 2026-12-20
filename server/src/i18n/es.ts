/**
 * Textos de los errores de la API pública (008 FR-022). Una entrada por `codigo` de `Problema` y
 * por `codigo` de `ErrorCampo` de `contracts/openapi.yaml`. `en.ts` tiene exactamente las mismas
 * claves (lo verifica `catalogo.test.ts`).
 */
export interface TextoProblema {
  readonly title: string;
  readonly detalle: string;
}

export interface CatalogoProblemas {
  readonly problemas: Readonly<Record<string, TextoProblema>>;
  /** Detalle de cada `ErrorCampo.codigo`. */
  readonly campos: Readonly<Record<string, string>>;
  /** Nombre de cada servicio de emergencia de los perfiles de país, por su clave `paises.<código>.emergencias.<servicio>`. */
  readonly servicios: Readonly<Record<string, string>>;
}

export const es: CatalogoProblemas = {
  problemas: {
    sin_credencial: {
      title: 'Falta la credencial',
      detalle: 'Envía la clave en el encabezado Authorization: Bearer <clave>.',
    },
    clave_invalida: {
      title: 'Clave inválida',
      detalle: 'El encabezado Authorization no trae una clave con el formato esperado.',
    },
    clave_revocada: {
      title: 'Clave revocada',
      detalle: 'La clave no existe o fue revocada. Pide una nueva a tu municipalidad.',
    },
    clave_en_url: {
      title: 'Clave en la URL',
      detalle: 'No envíes la clave en la URL. Usa el encabezado Authorization.',
    },
    sin_alcance: {
      title: 'Sin alcance suficiente',
      detalle: 'La clave no tiene el alcance que pide esta operación.',
    },
    no_encontrado: {
      title: 'No encontrado',
      detalle: 'No existe el recurso pedido.',
    },
    version_distinta: {
      title: 'La versión no coincide',
      detalle: 'La obra cambió desde que la leíste. Vuelve a leerla y reintenta.',
    },
    precondicion_fallida: {
      title: 'Precondición fallida',
      detalle: 'No se cumple la condición del encabezado If-Match o If-None-Match.',
    },
    datos_invalidos: {
      title: 'Datos inválidos',
      detalle: 'Uno o más campos no cumplen las reglas. No se guardó nada.',
    },
    cui_invalido: {
      title: 'CUI inválido',
      detalle: 'El CUI no tiene el formato que corresponde.',
    },
    cabecera_invalida: {
      title: 'Cabecera inválida',
      detalle: 'Un encabezado del pedido no tiene un valor válido.',
    },
    demasiados_pedidos: {
      title: 'Demasiados pedidos',
      detalle: 'Superaste el límite de uso. Espera a que termine la ventana y reintenta.',
    },
    tipo_no_admitido: {
      title: 'Tipo no admitido',
      detalle: 'El tipo de contenido del pedido no está admitido. Usa application/json.',
    },
    destino_no_permitido: {
      title: 'Destino no permitido',
      detalle: 'La URL del receptor no es pública o no usa https.',
    },
    no_operador: {
      title: 'No eres operador de la instalación',
      detalle: 'Esta operación es solo para operadores activos con segundo factor.',
    },
    es_funcionaria: {
      title: 'Ese correo es de una funcionaria',
      detalle: 'Un correo de funcionaria no puede ser de un operador.',
    },
    correo_en_uso: {
      title: 'Ese correo ya está en uso',
      detalle: 'Ya existe una cuenta o un operador con ese correo.',
    },
    ultimo_operador: {
      title: 'Es el último operador activo',
      detalle: 'La instalación no puede quedarse sin operadores activos.',
    },
    demostracion_existente: {
      title: 'Ya hay una municipalidad de demostración',
      detalle: 'Solo puede haber una municipalidad de demostración.',
    },
    marca_demostracion_fija: {
      title: 'La marca de demostración no se cambia',
      detalle: 'Se decide al crear la municipalidad y no se puede cambiar después.',
    },
    ya_tiene_administradora: {
      title: 'Ya tiene administradora',
      detalle: 'La municipalidad ya tiene una administradora activa.',
    },
    correo_de_operador: {
      title: 'Ese correo es de un operador',
      detalle: 'Un correo de operador no puede ser de una funcionaria.',
    },
    otra_administradora: {
      title: 'Hay otra administradora activa',
      detalle: 'El reinicio del factor lo hace otra administradora de la municipalidad.',
    },
    fuera_de_rango: {
      title: 'Valor fuera de rango',
      detalle: 'El valor queda fuera del rango que permite el nivel superior.',
    },
    menos_privado: {
      title: 'Valor menos privado',
      detalle: 'El valor protege menos la privacidad que el heredado.',
    },
    nivel_no_autorizado: {
      title: 'Nivel no autorizado',
      detalle: 'Este parámetro no se puede cambiar en este nivel.',
    },
    solo_codigo: {
      title: 'Solo se cambia en el código',
      detalle: 'Este parámetro solo se cambia en el código.',
    },
    sin_permiso: {
      title: 'Sin permiso',
      detalle: 'Tu rol no permite esta operación.',
    },
    version_cambiada: {
      title: 'La versión cambió',
      detalle: 'El valor cambió desde que lo leíste. Vuelve a leerlo y reintenta.',
    },
  },
  servicios: {
    'paises.pe.emergencias.policia': 'Policía Nacional',
    'paises.pe.emergencias.bomberos': 'Bomberos',
    'paises.pe.emergencias.samu': 'SAMU (emergencias médicas)',
  },
  campos: {
    requerido: 'Falta este campo.',
    formato: 'El valor no tiene el formato esperado.',
    fuera_de_rango: 'El valor está fuera del rango permitido.',
    poligono_abierto: 'El polígono no está cerrado: la última posición debe repetir la primera.',
    poligono_autointersectado: 'El polígono se cruza consigo mismo.',
    demasiados_vertices: 'El polígono tiene más vértices de los permitidos.',
    area_demasiado_grande: 'El área es más grande de lo permitido.',
    plazo_incoherente: 'La fecha de término es anterior a la de inicio.',
    moneda_invalida: 'La moneda no es válida.',
    cui_repetido_en_archivo:
      'El CUI ya aparece antes en el archivo; solo se aplica la primera fila.',
  },
};

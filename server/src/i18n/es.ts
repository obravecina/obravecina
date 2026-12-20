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

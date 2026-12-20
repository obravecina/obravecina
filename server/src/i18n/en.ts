import type { CatalogoProblemas } from './es.js';

/** Mismas claves que `es.ts` (FR-022). */
export const en: CatalogoProblemas = {
  problemas: {
    sin_credencial: {
      title: 'Missing credential',
      detalle: 'Send the key in the header Authorization: Bearer <key>.',
    },
    clave_invalida: {
      title: 'Invalid key',
      detalle: 'The Authorization header does not carry a key in the expected format.',
    },
    clave_revocada: {
      title: 'Revoked key',
      detalle: 'The key does not exist or was revoked. Ask your municipality for a new one.',
    },
    clave_en_url: {
      title: 'Key in URL',
      detalle: 'Do not send the key in the URL. Use the Authorization header.',
    },
    sin_alcance: {
      title: 'Insufficient scope',
      detalle: 'The key does not have the scope this operation requires.',
    },
    no_encontrado: {
      title: 'Not found',
      detalle: 'The requested resource does not exist.',
    },
    version_distinta: {
      title: 'Version mismatch',
      detalle: 'The project changed since you read it. Read it again and retry.',
    },
    precondicion_fallida: {
      title: 'Precondition failed',
      detalle: 'The If-Match or If-None-Match condition is not met.',
    },
    datos_invalidos: {
      title: 'Invalid data',
      detalle: 'One or more fields break the rules. Nothing was saved.',
    },
    cui_invalido: {
      title: 'Invalid CUI',
      detalle: 'The CUI does not have the expected format.',
    },
    cabecera_invalida: {
      title: 'Invalid header',
      detalle: 'A request header does not have a valid value.',
    },
    demasiados_pedidos: {
      title: 'Too many requests',
      detalle: 'You went over the usage limit. Wait for the window to end and retry.',
    },
    tipo_no_admitido: {
      title: 'Unsupported type',
      detalle: 'The request content type is not supported. Use application/json.',
    },
    destino_no_permitido: {
      title: 'Destination not allowed',
      detalle: 'The receiver URL is not public or does not use https.',
    },
  },
  campos: {
    requerido: 'This field is required.',
    formato: 'The value does not have the expected format.',
    fuera_de_rango: 'The value is outside the allowed range.',
    poligono_abierto: 'The polygon is not closed: the last position must repeat the first.',
    poligono_autointersectado: 'The polygon crosses itself.',
    demasiados_vertices: 'The polygon has more vertices than allowed.',
    area_demasiado_grande: 'The area is larger than allowed.',
    plazo_incoherente: 'The end date is before the start date.',
    moneda_invalida: 'The currency is not valid.',
    cui_repetido_en_archivo:
      'This CUI already appears earlier in the file; only the first row is applied.',
  },
};

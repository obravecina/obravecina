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
    no_operador: {
      title: 'You are not an installation operator',
      detalle: 'This operation is only for active operators with a second factor.',
    },
    es_funcionaria: {
      title: 'That email belongs to a municipal staff member',
      detalle: 'A municipal staff email cannot also be an operator email.',
    },
    correo_en_uso: {
      title: 'That email is already in use',
      detalle: 'An account or an operator with that email already exists.',
    },
    ultimo_operador: {
      title: 'This is the last active operator',
      detalle: 'The installation cannot be left without active operators.',
    },
    demostracion_existente: {
      title: 'A demonstration municipality already exists',
      detalle: 'Only one demonstration municipality is allowed.',
    },
    marca_demostracion_fija: {
      title: 'The demonstration mark cannot be changed',
      detalle: 'It is set when the municipality is created and cannot be changed afterwards.',
    },
    ya_tiene_administradora: {
      title: 'Already has an administrator',
      detalle: 'The municipality already has an active administrator.',
    },
    correo_de_operador: {
      title: 'That email belongs to an operator',
      detalle: 'An operator email cannot belong to an official.',
    },
    otra_administradora: {
      title: 'Another administrator is active',
      detalle: 'Another administrator of the municipality must reset the factor.',
    },
    fuera_de_rango: {
      title: 'Value out of range',
      detalle: 'The value is outside the range allowed by the level above.',
    },
    menos_privado: {
      title: 'Less private value',
      detalle: 'The value protects privacy less than the inherited one.',
    },
    nivel_no_autorizado: {
      title: 'Level not authorized',
      detalle: 'This parameter cannot be changed at this level.',
    },
    solo_codigo: {
      title: 'Code-only parameter',
      detalle: 'This parameter can only be changed in the code.',
    },
    sin_permiso: {
      title: 'Forbidden',
      detalle: 'Your role does not allow this operation.',
    },
    version_cambiada: {
      title: 'The version changed',
      detalle: 'The value changed since you read it. Read it again and retry.',
    },
  },
  servicios: {
    'paises.pe.emergencias.policia': 'National Police',
    'paises.pe.emergencias.bomberos': 'Fire department',
    'paises.pe.emergencias.samu': 'SAMU (medical emergencies)',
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

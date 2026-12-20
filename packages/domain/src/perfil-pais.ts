import { patronIdentificadorObra } from './configuracion/paises.js';

/**
 * CUI (código único de inversiones) de Perú: el patrón sale del perfil `config/paises/pe.json`
 * (009 FR-015; 008 D-122). Los teléfonos de emergencia salen del mismo perfil: `emergenciasDe`.
 */
export const CUI_PATRON_PE = patronIdentificadorObra('pe');
/** CUI de la municipalidad de demostración: `DEMO-` y 4 dígitos (principio X). */
export const CUI_PATRON_DEMO = '^DEMO-[0-9]{4}$';

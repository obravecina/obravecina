// Adaptadores de AWS. Este es el único paquete donde se permiten los SDK de AWS y de Bedrock
// (principio VI). Ninguno se conecta solo: el contenedor del servidor los crea con el entorno.
export * from './backend.js';
export * from './fotos.js';
export * from './ia-bedrock.js';
export * from './origen.js';
export * from './identidad.js';
export * from './obras-api.js';
export * from './webhooks.js';
export * from './cola-en-linea.js';

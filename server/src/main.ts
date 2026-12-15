import { serve } from '@hono/node-server';
import { crearApp } from './app.js';
import { registradorConsola } from './middleware/sin-registro-de-cuerpo.js';

// En Amplify, el adaptador de Node.js define HOST y PORT, y la deployment trae
// AMPLIFY_BACKEND_URL (001/research.md D-01).
const puerto = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '127.0.0.1';
const urlBackend = process.env.AMPLIFY_BACKEND_URL;
const app = crearApp({ registrador: registradorConsola, ...(urlBackend && { urlBackend }) });
serve({ fetch: app.fetch, port: puerto, hostname: host });
console.log(`API en http://${host}:${puerto}/api`);

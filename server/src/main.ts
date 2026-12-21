import { serve } from '@hono/node-server';
import { politicaSeguridad } from '@obravecina/domain';
import { conFallbackSpa, crearApp, leerIndiceSpa } from './app.js';
import { origenesFotosDelEntorno } from './seguridad-html.js';
import htmlInsertar from '../../apps/web/insertar.html';
import plantillaCsv from './contrato/plantilla-obras.csv';
import { opcionesDeArranque } from './arranque.js';
import { registradorConsola } from './middleware/sin-registro-de-cuerpo.js';
import { instalarSinIpEnRegistros } from './middleware/sin-ip-en-registros.js';

// En Amplify, el adaptador de Node.js define HOST y PORT, y la deployment trae
// AMPLIFY_BACKEND_URL (001/research.md D-01). Los adaptadores salen del contenedor (D-05; T078).
instalarSinIpEnRegistros();
const puerto = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '127.0.0.1';
const { opciones, avisos } = opcionesDeArranque(process.env);
for (const aviso of avisos) console.warn(aviso);
const api = crearApp({
  ...opciones,
  ...(opciones.panel && { panel: { ...opciones.panel, plantillaCsv } }),
  registrador: registradorConsola,
});
const htmlSpa = leerIndiceSpa(import.meta.url);
if (htmlSpa === undefined) {
  console.warn('Sin index.html de la SPA: solo se responde bajo /api.');
}
const paginaPublica = opciones.v1?.paginaPublica;
// Política del HTML de la SPA con el origen del bucket de fotos (014 D-194).
const fotos = origenesFotosDelEntorno(process.env);
for (const aviso of fotos.avisos) console.warn(aviso);
const app =
  htmlSpa === undefined
    ? api
    : conFallbackSpa(api, htmlSpa, {
        ...(paginaPublica && { paginaPublica }),
        htmlInsertar,
        cabecerasHtml: politicaSeguridad({ origenesFotos: fotos.origenes }).cabeceras,
      });
serve({ fetch: app.fetch, port: puerto, hostname: host });
console.log(`API en http://${host}:${puerto}/api`);

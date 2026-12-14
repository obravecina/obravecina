import { serve } from '@hono/node-server';
import { crearApp } from './app.js';

const puerto = Number(process.env.PORT ?? 8787);
serve({ fetch: crearApp().fetch, port: puerto });
console.log(`API local en http://localhost:${puerto}`);

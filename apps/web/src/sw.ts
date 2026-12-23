/// <reference lib="webworker" />
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { type RouteHandlerCallback, clientsClaim, type WorkboxPlugin } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { StaleWhileRevalidate } from 'workbox-strategies';
import { anotarCaptura, enviarEnSegundoPlano, ETIQUETA_SYNC } from './cola/cola.js';
import { enviarEntrada } from './cola/envio.js';
import { tokenDispositivo } from './dispositivo/token.js';
import { esSiluetaCacheable, navegacionConCabeceras } from './sw-navegacion.js';

/** Cabeceras de la política del HTML, armadas en el build (vite.config.ts, 014 D-193). */
declare const __OBRAVECINA_CABECERAS_HTML__: Readonly<Record<string, string>>;
/** Orígenes del bucket de fotos (`OBRAVECINA_CSP_ORIGENES`), armados en el build (014 D-199). */
declare const __OBRAVECINA_ORIGENES_FOTOS__: readonly string[];

/**
 * Service worker de la PWA. Sin conexión (research.md D-24): Workbox precarga el armazón, y las
 * fichas de punto y las siluetas se sirven de la caché mientras se actualizan. Los límites de
 * entradas son técnicos (cuánto ocupa la caché en el teléfono), no de comportamiento (principio
 * XIII). Con Background Sync, donde exista, envía la cola aunque la app esté cerrada (T053).
 */
declare let self: ServiceWorkerGlobalScope;

// Los tipos de los plugins de Workbox no admiten exactOptionalPropertyTypes.
const plugins = (...p: object[]) => p as WorkboxPlugin[];

// registerType 'autoUpdate': la versión nueva toma el control sin esperar.
void self.skipWaiting();
clientsClaim();

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
// `/insertar/*` es el marco para otras webs (007 US5): nunca recibe el `index.html` de la app.
// Las navegaciones salen con las cabeceras de la política (014 FR-005); el marco no (FR-009).
registerRoute(
  new NavigationRoute(
    navegacionConCabeceras(createHandlerBoundToURL('/index.html'), __OBRAVECINA_CABECERAS_HTML__),
    { denylist: [/^\/api\//, /^\/insertar\//] },
  ),
);

// 012: ExpirationPlugin registra accesos en IndexedDB. En simulación solo se lee la red.
function fueraDeSimulacion(estrategia: StaleWhileRevalidate): RouteHandlerCallback {
  return async (opciones) => {
    const id = (opciones.event as FetchEvent).clientId;
    const cliente = id ? await self.clients.get(id) : undefined;
    if (cliente && /^\/p\/[^/]+\/simulacion\/?$/.test(new URL(cliente.url).pathname))
      return fetch(opciones.request);
    return estrategia.handle(opciones);
  };
}

// Solo la ficha GET /api/v1/puntos/{codigo}; la disponibilidad y las capturas nunca.
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && /^\/api\/v1\/puntos\/[^/]+$/.test(url.pathname),
  fueraDeSimulacion(
    new StaleWhileRevalidate({
      cacheName: 'puntos',
      plugins: plugins(
        new ExpirationPlugin({ maxEntries: 100 }),
        new CacheableResponsePlugin({ statuses: [200] }),
      ),
    }),
  ),
  'GET',
);

// Canales oficiales de la municipalidad (006 FR-009, D-81): se sirven de la caché mientras se
// actualizan, para que la pantalla de Emergencia los muestre sin red. Los teléfonos nacionales de
// emergencia del perfil de país van dentro del paquete de la app, que Workbox ya precarga arriba.
registerRoute(
  ({ url, sameOrigin }) =>
    sameOrigin &&
    /^\/api\/v1\/(?:obras\/[^/]+|municipalidades\/[^/]+)\/canales$/.test(url.pathname),
  new StaleWhileRevalidate({
    cacheName: 'canales',
    plugins: plugins(
      new ExpirationPlugin({ maxEntries: 30 }),
      new CacheableResponsePlugin({ statuses: [200] }),
    ),
  }),
  'GET',
);

// La silueta llega con una URL firmada que cambia en cada ficha: se busca sin la consulta, para
// que la firma nueva no deje la copia guardada sin usar. Solo del propio origen o del bucket.
registerRoute(
  ({ url }) => esSiluetaCacheable(url, self.location.origin, __OBRAVECINA_ORIGENES_FOTOS__),
  fueraDeSimulacion(
    new StaleWhileRevalidate({
      cacheName: 'siluetas',
      matchOptions: { ignoreSearch: true },
      plugins: plugins(
        new ExpirationPlugin({ maxEntries: 60 }),
        new CacheableResponsePlugin({ statuses: [0, 200] }),
      ),
    }),
  ),
  'GET',
);

// TypeScript no trae el tipo de Background Sync.
self.addEventListener('sync' as keyof ServiceWorkerGlobalScopeEventMap, (evento) => {
  const e = evento as ExtendableEvent & { tag?: string };
  if (e.tag !== ETIQUETA_SYNC) return;
  e.waitUntil(
    enviarEnSegundoPlano(
      async (entrada) =>
        enviarEntrada(entrada, await tokenDispositivo(), {
          anotarCaptura: (capturaId) => anotarCaptura(entrada.id, capturaId),
        }),
      new Date(),
    ),
  );
});

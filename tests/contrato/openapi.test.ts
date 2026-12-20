/* eslint-disable @typescript-eslint/no-non-null-assertion -- las pruebas recorren el JSON del contrato sin tipos propios */
import { readFileSync } from 'node:fs';
import { validate } from '@readme/openapi-parser';
import { describe, expect, it } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  crearMemoriaWebhooks,
  crearOrigenPedidoLocal,
  ProveedorClavesEnMemoria,
  RelojFijo,
  RepositorioCapturasEnMemoria,
  RepositorioPaginaPublicaEnMemoria,
  RepositorioPuntosEnMemoria,
} from '../../packages/adapters-local/src/index.js';
import { crearApp } from '../../server/src/app.js';

/**
 * 008 T097 (FR-001, SC-001): el documento OpenAPI 3.1 es válido, sus referencias resuelven, cubre
 * exactamente las rutas de la API pública que monta `server/src/app.ts` y sus cinco `webhooks`
 * coinciden con el esquema de eventos.
 */

const leer = (nombre: string) =>
  JSON.parse(readFileSync(new URL(`../../server/src/contrato/${nombre}`, import.meta.url), 'utf8'));
const documento = leer('openapi.v1.json');
const eventos = leer('eventos.v1.schema.json');

/** Las rutas que este contrato describe: la obra por CUI (PUT y lecturas) y las suscripciones. */
const DEL_CONTRATO = [
  /^\/api\/v1\/obras\/:cui$/,
  /^\/api\/v1\/obras\/:cui\/resumen$/,
  /^\/api\/v1\/obras\/:cui\/puntos\/:codigo\/time-lapse$/,
  /^\/api\/v1\/suscripciones(\/|$)/,
  /^\/api\/v1\/openapi\.json$/,
];

function rutasMontadas(): Set<string> {
  const memoria = crearMemoriaWebhooks();
  const app = crearApp({
    v1: {
      puntos: new RepositorioPuntosEnMemoria([]),
      capturas: new RepositorioCapturasEnMemoria(),
      claves: new ProveedorClavesEnMemoria(),
      almacen: new AlmacenFotosEnMemoria(),
      reloj: new RelojFijo(new Date()),
      origen: crearOrigenPedidoLocal(),
      clavesApi: memoria.claves,
      obrasApi: memoria.obras,
      contadorLimites: memoria.contadores,
      paginaPublica: new RepositorioPaginaPublicaEnMemoria(),
      webhooks: memoria.webhooks,
      claveCifradoWebhooks: new Uint8Array(32).fill(7),
      dns: { resolver: async () => ['93.184.216.34'] },
    },
  });
  const rutas = new Set<string>();
  for (const r of app.routes) {
    if (r.method === 'ALL' || r.method === 'OPTIONS') continue;
    if (!DEL_CONTRATO.some((patron) => patron.test(r.path))) continue;
    const camino = r.path.replace('/api/v1', '').replace(/:(\w+)/g, '{$1}');
    rutas.add(`${r.method.toLowerCase()} ${camino}`);
  }
  return rutas;
}

function rutasDocumentadas(): Set<string> {
  const rutas = new Set<string>();
  for (const [camino, item] of Object.entries(documento.paths as Record<string, object>)) {
    for (const metodo of Object.keys(item)) {
      if (['get', 'put', 'post', 'patch', 'delete', 'head'].includes(metodo))
        rutas.add(`${metodo} ${camino}`);
    }
  }
  return rutas;
}

describe('documento OpenAPI 3.1 de la API v1 (FR-001, SC-001)', () => {
  it('valida como OpenAPI 3.1 y todas sus referencias resuelven', async () => {
    expect(documento.openapi).toMatch(/^3\.1\./);
    const resultado = await validate(structuredClone(documento));
    expect(resultado.valid, JSON.stringify(resultado, null, 2).slice(0, 2000)).toBe(true);
  });

  it('cada ruta montada está en el documento y cada ruta del documento está montada', () => {
    const montadas = [...rutasMontadas()].sort();
    const documentadas = [...rutasDocumentadas()].sort();
    expect(montadas.length).toBeGreaterThan(0);
    expect(documentadas).toEqual(montadas);
  });

  it('los cinco webhooks existen y su tipo coincide con eventos.v1.schema.json', () => {
    const tipos: string[] = eventos.properties.tipo.enum;
    expect(tipos).toHaveLength(5);
    expect(Object.keys(documento.webhooks).sort()).toEqual([...tipos].sort());
    for (const tipo of tipos) {
      const ref: string =
        documento.webhooks[tipo].post.requestBody.content['application/json'].schema.$ref;
      const cuerpo = documento.components.schemas[ref.split('/').pop()!];
      const propio = cuerpo.allOf.find((x: { properties?: object }) => x.properties);
      expect(propio.properties.tipo.const).toBe(tipo);
    }
    for (const [nombre, def] of Object.entries(eventos.$defs as Record<string, unknown>)) {
      const comp = documento.components.schemas[nombre[0]!.toUpperCase() + nombre.slice(1)];
      expect(comp, `components.schemas.${nombre}`).toBeDefined();
      // La forma (tipo, obligatorios y propiedades) debe ser la misma; el esquema de eventos
      // además trae reglas condicionales (if/then) que OpenAPI solo describe en prosa.
      const forma = (o: { type: unknown; required: unknown; properties: unknown }) =>
        JSON.parse(
          JSON.stringify({ type: o.type, required: o.required, properties: o.properties }),
          (k, v) => (k === 'description' ? undefined : v),
        );
      expect(forma(comp)).toEqual(forma(def as typeof comp));
    }
  });
});

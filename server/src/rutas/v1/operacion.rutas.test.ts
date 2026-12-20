import { readFileSync } from 'node:fs';
import { Hono } from 'hono';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  MemoriaOperacion,
  RepositorioReducidasEnMemoria,
} from '@obravecina/adapters-local';
import type {
  IdentidadFuncionarios,
  Reloj,
  RepositorioPanel,
  SesionFuncionario,
} from '@obravecina/ports';
import { crearRutasPanel } from './panel.js';
import { crearRutasOperacion } from './operacion.js';

/**
 * FR-002 y FR-005 (contrato de rutas): el panel de la instalación solo lo abre un operador, no
 * toca contenido ciudadano, y cada ruta de los contratos de 009 acaba existiendo. La parte
 * positiva (todas las rutas del contrato) se enciende historia a historia.
 */

const ahora = new Date('2026-12-15T15:00:00Z');
const reloj: Reloj = { ahora: () => new Date(ahora) };
const CONTRATOS = '../../../../specs/009-configuracion-instalacion/contracts';

function sesion(funcionarioId: string): SesionFuncionario {
  return {
    funcionarioId,
    segundoFactor: true,
    demostracion: false,
    inicio: ahora,
    venceEn: new Date(ahora.getTime() + 60_000),
  };
}

async function montar(conSesion: string | null) {
  const almacen = new AlmacenFotosEnMemoria();
  const operacion = new MemoriaOperacion({
    almacen,
    reducidas: new RepositorioReducidasEnMemoria(),
  });
  const alta = await operacion.crearOperador({
    id: 'op-1',
    correo: 'op@demo.example',
    nombre: 'Operador',
    invitadoPor: null,
    creadoEn: ahora,
  });
  expect(alta).toBe('ok');
  await operacion.activarOperador('op-1');
  const identidad = {
    sesion: async () => (conSesion ? sesion(conSesion) : null),
  } as unknown as IdentidadFuncionarios;
  const app = new Hono();
  app.route(
    '/v1/operacion',
    crearRutasOperacion({ identidad, operacion, reloj, configuracion: operacion }),
  );
  return app;
}

describe('rutas de la instalación (FR-002, FR-005)', () => {
  it('ninguna ruta POST o PUT existe sin pasar por sesionOperador', async () => {
    const app = await montar(null);
    for (const metodo of ['POST', 'PUT']) {
      const r = await app.request('/v1/operacion/operadores', { method: metodo, body: '{}' });
      expect(r.status, metodo).toBe(401);
    }
  });

  it.each(['opiniones', 'comentarios', 'preguntas', 'casos', 'fotos'])(
    'no hay ninguna ruta bajo /v1/operacion/%s',
    async (nombre) => {
      const app = await montar('op-1');
      for (const metodo of ['GET', 'POST', 'PUT', 'DELETE']) {
        const r = await app.request(`/v1/operacion/${nombre}`, { method: metodo });
        expect(r.status, `${metodo} ${nombre}`).toBe(404);
      }
    },
  );

  it('una funcionaria (sin fila de operador) recibe 403 en cualquier ruta', async () => {
    const app = await montar('funcionaria-1');
    expect((await app.request('/v1/operacion/operadores')).status).toBe(403);
  });

  it('los contratos de 009 se leen y listan rutas /v1/operacion y /v1/panel/configuracion', () => {
    for (const archivo of ['operacion.openapi.yaml', 'configuracion.openapi.yaml']) {
      const contrato = parse(
        readFileSync(new URL(`${CONTRATOS}/${archivo}`, import.meta.url), 'utf8'),
      ) as {
        paths: Record<string, Record<string, unknown>>;
      };
      expect(Object.keys(contrato.paths).length).toBeGreaterThan(0);
    }
  });

  it('cada ruta de operacion.openapi.yaml y configuracion.openapi.yaml existe con su método', async () => {
    const operacion = new MemoriaOperacion({
      almacen: new AlmacenFotosEnMemoria(),
      reducidas: new RepositorioReducidasEnMemoria(),
    });
    const identidad = {} as IdentidadFuncionarios;
    const panel = crearRutasPanel({
      datos: {} as RepositorioPanel,
      identidad,
      reloj,
      configuracion: operacion,
    });
    const instalacion = crearRutasOperacion({
      identidad,
      operacion,
      reloj,
      configuracion: operacion,
    });
    // Rutas registradas: método y ruta con el prefijo con que las monta la app.
    const registradas = new Set<string>();
    for (const [prefijo, app] of [
      ['/v1/panel', panel],
      ['/v1/operacion', instalacion],
    ] as const) {
      for (const r of app.routes)
        registradas.add(`${r.method} ${prefijo}${r.path}`.replace(/\/$/, ''));
    }
    const faltan: string[] = [];
    for (const archivo of ['operacion.openapi.yaml', 'configuracion.openapi.yaml']) {
      const contrato = parse(
        readFileSync(new URL(`${CONTRATOS}/${archivo}`, import.meta.url), 'utf8'),
      ) as { paths: Record<string, Record<string, unknown>> };
      for (const [ruta, metodos] of Object.entries(contrato.paths)) {
        const hono = ruta.replace(/\{(\w+)\}/g, ':$1');
        for (const metodo of Object.keys(metodos)) {
          if (!['get', 'post', 'put', 'patch', 'delete'].includes(metodo)) continue;
          if (!registradas.has(`${metodo.toUpperCase()} ${hono}`)) faltan.push(`${metodo} ${ruta}`);
        }
      }
    }
    expect(faltan).toEqual([]);
  });
});

import { Hono } from 'hono';
import type { DependenciasV1 } from './dependencias.js';

/** `GET /api/v1/detectores`: versiones vigentes. El aviso de FR-018 sale de `bajoMeta` de placas. */
export function crearRutasDetectores(d: DependenciasV1) {
  return new Hono().get('/', async (c) => {
    const vigentes = d.detectores ? await d.detectores.vigentes() : [];
    return c.json(
      vigentes.map((detector) => ({
        nombre: detector.nombre,
        version: detector.version,
        bajoMeta: detector.bajoMeta,
      })),
    );
  });
}

import { Hono } from 'hono';
import type { FichaObraCaso } from '@obravecina/ports';
import { problema } from '../../problema.js';
import type { DependenciasV1 } from './dependencias.js';

/**
 * Ficha oficial de la obra (006 FR-004, D-80). Son datos públicos, así que la ruta lleva caché.
 * Si la lectura falla responde la última ficha que leyó con su fecha de datos (`datosAl`), o
 * `null` si nunca leyó ninguna: la pantalla dice entonces "La ficha oficial no está disponible".
 */

export function vistaFicha(f: FichaObraCaso | null) {
  return f
    ? {
        queSeConstruye: f.queSeConstruye,
        ejecutor: f.ejecutor,
        monto: f.monto,
        moneda: f.moneda,
        plazoInicio: f.plazoInicio,
        plazoFin: f.plazoFin,
        avancePct: f.avancePct,
        fuente: f.fuente,
        datosAl: f.datosAl.toISOString(),
      }
    : null;
}

export function crearRutaFicha(d: DependenciasV1) {
  const ultima = new Map<string, FichaObraCaso | null>();
  return new Hono().get('/:cui/ficha', async (c) => {
    const repo = d.casos;
    if (!repo) return problema(c, 404, 'no_encontrado', 'Not Found');
    const cui = c.req.param('cui');
    let ficha: FichaObraCaso | null;
    try {
      const obra = await repo.obraParaCaso(cui);
      if (!obra) return problema(c, 404, 'obra_no_encontrada', 'Not Found');
      ficha = obra.ficha;
      ultima.set(cui, ficha);
    } catch {
      ficha = ultima.get(cui) ?? null;
    }
    c.header('Cache-Control', 'public, max-age=300');
    return c.json(vistaFicha(ficha));
  });
}

import { Hono } from 'hono';
import { CUI_PATRON_PE, puedePublicarResultado, ventanaContrato } from '@obravecina/domain';
import type { ResultadoPublico } from '@obravecina/ports';
import { problema } from '../../problema.js';
import type { DependenciasV1 } from './dependencias.js';
import { esCodigoPunto } from './validacion.js';

/**
 * Resultados públicos (T026; FR-010, FR-022, FR-023). La base ya aplica el mínimo en las vistas;
 * la API vuelve a ocultar las cifras si la base no llega a `opinion.minimo_publicar`, para que
 * un adaptador no publique por error. Nunca devuelve comentarios.
 */

const CUI = new RegExp(CUI_PATRON_PE);

function publico(resultado: ResultadoPublico): ResultadoPublico {
  if (puedePublicarResultado(resultado.base) && !resultado.pocasOpiniones) {
    return { ...resultado, ventana: resultado.ventana || ventanaContrato() };
  }
  return {
    ventana: resultado.ventana || ventanaContrato(),
    base: resultado.base,
    pocasOpiniones: true,
    promedio: null,
    distribucion: null,
    temasTop: null,
  };
}

export function crearRutasResultadoPunto(d: DependenciasV1) {
  return new Hono().get('/:codigo/resultado', async (c) => {
    const codigo = c.req.param('codigo');
    if (!esCodigoPunto(codigo) || !d.resultados) {
      return problema(c, 404, 'no_encontrado', 'Not Found');
    }
    const punto = await d.puntos.porCodigo(codigo);
    if (!punto) return problema(c, 404, 'no_encontrado', 'Not Found');
    const resultado = await d.resultados.porPunto(punto.id);
    if (!resultado) return problema(c, 404, 'no_encontrado', 'Not Found');
    c.header('Cache-Control', 'no-store');
    return c.json({ ...publico(resultado), ventana: ventanaContrato() });
  });
}

export function crearRutasResultadoObra(d: DependenciasV1) {
  return new Hono().get('/:cui/resultado', async (c) => {
    const cui = c.req.param('cui');
    if (!CUI.test(cui) || !d.resultados) return problema(c, 404, 'no_encontrado', 'Not Found');
    const obraId = await d.resultados.obraPorCui(cui);
    if (!obraId) return problema(c, 404, 'no_encontrado', 'Not Found');
    const resultado = await d.resultados.porObra(obraId);
    if (!resultado) return problema(c, 404, 'no_encontrado', 'Not Found');
    const base = publico(resultado);
    const tendencia = resultado.tendencia.map((semana) =>
      puedePublicarResultado(semana.base) && !semana.pocasOpiniones
        ? semana
        : { ...semana, pocasOpiniones: true, promedio: null },
    );
    c.header('Cache-Control', 'no-store');
    return c.json({ ...base, ventana: ventanaContrato(), tendencia });
  });
}

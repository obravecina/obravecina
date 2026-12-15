import type { MiddlewareHandler } from 'hono';

/**
 * Registro de pedidos de la API y la marca que deja fuera el cuerpo de una ruta (001 FR-004,
 * SC-006; research.md D-22).
 *
 * El registrador nunca recibe el cuerpo, los encabezados ni la consulta de la URL: solo método,
 * ruta, estado y duración. En las rutas marcadas con `sinRegistroDeCuerpo()` (las que reciben la
 * ubicación del vecino), un error deja solo su tipo, porque su mensaje podría citar el cuerpo.
 */
export interface EntradaRegistro {
  readonly metodo: string;
  /** Ruta sin la consulta (`?…`). */
  readonly ruta: string;
  readonly estado: number;
  readonly ms: number;
  /** Tipo del error; con el mensaje solo en las rutas sin marca. */
  readonly error?: string;
}

export type Registrador = (entrada: EntradaRegistro) => void;

export type VariablesRegistro = { Variables: { sinRegistroDeCuerpo: true } };

/** Marca la ruta: su cuerpo, ni siquiera dentro del mensaje de un error, llega al registro. */
export function sinRegistroDeCuerpo(): MiddlewareHandler<VariablesRegistro> {
  return async (c, siguiente) => {
    c.set('sinRegistroDeCuerpo', true);
    await siguiente();
  };
}

/** Anota cada pedido al terminar. Un registrador que falla no tumba el pedido. */
export function registrarPedidos(registrador: Registrador): MiddlewareHandler<VariablesRegistro> {
  return async (c, siguiente) => {
    const inicio = performance.now();
    await siguiente();
    const marcada = c.get('sinRegistroDeCuerpo') === true;
    const error = c.error
      ? marcada
        ? c.error.name
        : `${c.error.name}: ${c.error.message}`
      : undefined;
    try {
      registrador({
        metodo: c.req.method,
        ruta: c.req.path,
        estado: c.res.status,
        ms: Math.round(performance.now() - inicio),
        ...(error !== undefined && { error }),
      });
    } catch {
      // El registro es secundario: perderlo no cambia la respuesta.
    }
  };
}

/** Registrador por defecto del servidor: una línea JSON por pedido. */
export const registradorConsola: Registrador = (entrada) => {
  console.log(JSON.stringify(entrada));
};

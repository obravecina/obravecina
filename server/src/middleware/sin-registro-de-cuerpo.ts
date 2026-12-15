import type { MiddlewareHandler } from 'hono';

/**
 * Registro de pedidos de la API (001 FR-004, SC-006; research.md D-22), seguro por defecto.
 *
 * El registrador nunca recibe el cuerpo, los encabezados ni la consulta de la URL: solo método,
 * ruta, estado y duración. De un error anota solo su tipo, porque su mensaje podría citar el
 * cuerpo. Una ruta que necesite el mensaje para depurar lo abre a propósito con
 * `conMensajeDeError()`; en las rutas marcadas con `sinRegistroDeCuerpo()` (las que reciben la
 * ubicación del vecino) ni así se anota.
 */
export interface EntradaRegistro {
  readonly metodo: string;
  /** Ruta sin la consulta (`?…`). */
  readonly ruta: string;
  readonly estado: number;
  readonly ms: number;
  /** Tipo del error; con el mensaje solo si la ruta lo abrió y no está marcada. */
  readonly error?: string;
}

export type Registrador = (entrada: EntradaRegistro) => void;

export type VariablesRegistro = {
  Variables: { sinRegistroDeCuerpo: true; conMensajeDeError: true };
};

const MARCA_SIN_CUERPO = Symbol.for('obravecina.sinRegistroDeCuerpo');
const MARCA_CON_MENSAJE = Symbol.for('obravecina.conMensajeDeError');

function marcar<T extends object>(funcion: T, marca: symbol): T {
  Object.defineProperty(funcion, marca, { value: true });
  return funcion;
}

function tieneMarca(funcion: unknown, marca: symbol): boolean {
  return typeof funcion === 'function' && marca in funcion;
}

/** Marca la ruta: nada de su cuerpo, ni dentro del mensaje de un error, llega al registro. */
export function sinRegistroDeCuerpo(): MiddlewareHandler<VariablesRegistro> {
  return marcar<MiddlewareHandler<VariablesRegistro>>(async (c, siguiente) => {
    c.set('sinRegistroDeCuerpo', true);
    await siguiente();
  }, MARCA_SIN_CUERPO);
}

/** Abre el mensaje de los errores de una ruta que no recibe datos de vecinos, para depurar. */
export function conMensajeDeError(): MiddlewareHandler<VariablesRegistro> {
  return marcar<MiddlewareHandler<VariablesRegistro>>(async (c, siguiente) => {
    c.set('conMensajeDeError', true);
    await siguiente();
  }, MARCA_CON_MENSAJE);
}

/** Anota cada pedido al terminar. Un registrador que falla no tumba el pedido. */
export function registrarPedidos(registrador: Registrador): MiddlewareHandler<VariablesRegistro> {
  return async (c, siguiente) => {
    const inicio = performance.now();
    await siguiente();
    const abierto = c.get('conMensajeDeError') === true && c.get('sinRegistroDeCuerpo') !== true;
    const error = c.error
      ? abierto
        ? `${c.error.name}: ${c.error.message}`
        : c.error.name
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

/** Lo que Hono expone de cada ruta en `app.routes`. */
export interface RutaRegistrada {
  readonly method: string;
  readonly path: string;
  readonly handler: unknown;
}

/** ¿El middleware registrado en `patron` corre para `ruta`? (`*`, `/x/*` o la ruta exacta). */
function cubre(patron: string, ruta: string): boolean {
  if (patron === ruta || patron === '*' || patron === '/*') return true;
  if (!patron.endsWith('/*')) return false;
  const base = patron.slice(0, -2);
  return ruta === base || ruta.startsWith(`${base}/`);
}

/**
 * Rutas bajo `prefijo` que registrarían algo del cuerpo: les falta `sinRegistroDeCuerpo()` o
 * abren el mensaje de error con `conMensajeDeError()`. Devuelve `"MÉTODO ruta"` de cada una.
 */
export function rutasQueRegistrarianElCuerpo(
  rutas: readonly RutaRegistrada[],
  prefijo: string,
): string[] {
  const esMarca = (r: RutaRegistrada) =>
    tieneMarca(r.handler, MARCA_SIN_CUERPO) || tieneMarca(r.handler, MARCA_CON_MENSAJE);
  const finales = new Map<string, RutaRegistrada>();
  for (const r of rutas) {
    if (!r.path.startsWith(prefijo) || r.path.endsWith('*') || esMarca(r)) continue;
    finales.set(`${r.method} ${r.path}`, r);
  }
  const problemas: string[] = [];
  for (const [nombre, final] of finales) {
    const aplicables = rutas.filter(
      (r) => (r.method === final.method || r.method === 'ALL') && cubre(r.path, final.path),
    );
    const marcada = aplicables.some((r) => tieneMarca(r.handler, MARCA_SIN_CUERPO));
    const abierta = aplicables.some((r) => tieneMarca(r.handler, MARCA_CON_MENSAJE));
    if (!marcada || abierta) problemas.push(nombre);
  }
  return problemas;
}

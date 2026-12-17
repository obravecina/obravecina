/**
 * Quita la dirección de red de cualquier línea de registro (FR-019; research.md D-43).
 * El registrador de pedidos ya no anota encabezados; este filtro cubre el resto de las líneas
 * del servicio, para que la IP no quede ni por un mensaje de error.
 */

export interface LineaRegistro {
  readonly texto: string;
}

const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const IPV6 = /\b(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}\b/gi;

export function quitarIp(texto: string): string {
  return texto.replace(IPV4, '[red]').replace(IPV6, '[red]');
}

export function registrarSinIp(escribir: (linea: LineaRegistro) => void) {
  return (linea: LineaRegistro) => {
    escribir({ texto: quitarIp(linea.texto) });
  };
}

/** Envuelve `console.log` / `console.warn` / `console.error` para que no salga una IP. */
export function instalarSinIpEnRegistros(): void {
  for (const metodo of ['log', 'warn', 'error'] as const) {
    const original = console[metodo].bind(console);
    console[metodo] = (...datos: unknown[]) => {
      original(...datos.map((dato) => (typeof dato === 'string' ? quitarIp(dato) : dato)));
    };
  }
}

import { resolve4, resolve6 } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { ResolvedorDns } from '@obravecina/ports';

/**
 * Resuelve el nombre del receptor a todas sus direcciones, A y AAAA (D-114). El despachador lo
 * llama antes de cada envío y clasifica cada dirección con `clasificarIp`; aquí no se decide nada.
 * Una IP literal se devuelve tal cual, sin consultar al DNS.
 */
export interface OpcionesResolvedorDns {
  /** Para las pruebas: reemplaza `dns.resolve4` y `dns.resolve6`. */
  readonly resolve4?: (host: string) => Promise<string[]>;
  readonly resolve6?: (host: string) => Promise<string[]>;
}

/** Códigos que significan "no hay registros de ese tipo", no "el DNS falló". */
const SIN_REGISTROS = new Set(['ENODATA', 'ENOTFOUND']);

export class ResolvedorDnsNode implements ResolvedorDns {
  readonly #v4: (host: string) => Promise<string[]>;
  readonly #v6: (host: string) => Promise<string[]>;

  constructor(opciones: OpcionesResolvedorDns = {}) {
    this.#v4 = opciones.resolve4 ?? ((h) => resolve4(h));
    this.#v6 = opciones.resolve6 ?? ((h) => resolve6(h));
  }

  async resolver(host: string): Promise<readonly string[]> {
    const nombre = host.replace(/^\[|\]$/g, '');
    if (isIP(nombre)) return [nombre];
    const [a, aaaa] = await Promise.allSettled([this.#v4(nombre), this.#v6(nombre)]);
    const direcciones: string[] = [];
    let falla: unknown;
    for (const r of [a, aaaa]) {
      if (r.status === 'fulfilled') direcciones.push(...r.value);
      else if (!SIN_REGISTROS.has((r.reason as { code?: string }).code ?? '')) falla = r.reason;
    }
    // Si un tipo falló por algo distinto de "sin registros", el nombre no se da por resuelto:
    // validar solo la mitad de las direcciones dejaría pasar una privada escondida en la otra.
    if (falla !== undefined) throw falla instanceof Error ? falla : new Error('Falló el DNS');
    if (direcciones.length === 0) throw new Error(`El nombre no tiene direcciones: ${nombre}`);
    return direcciones;
  }
}

import { createHash, createHmac } from 'node:crypto';
import { createMiddleware } from 'hono/factory';
import {
  finDeRetencionClaveDia,
  numeroVigente,
  periodoDia,
  ZONA_HORARIA_PAIS,
} from '@obravecina/domain';
import type { ContadorLimites, OrigenPedido, ProveedorClaves, Reloj } from '@obravecina/ports';
import { problemaApi } from '../problema.js';
import type { VariablesClave } from './clave-cliente.js';

/**
 * Límites de uso de la API (008 FR-007). Cuenta por minuto: sin clave, por IP; con clave, por el
 * id de la clave. La IP nunca se guarda ni se registra: el sujeto es
 * `HMAC-SHA256(limite_api_dia del día, IP)` en hexadecimal, y esa clave rota cada día (D-07).
 *
 * Va después de `claveOpcional()` o `exigirClave()`, que dejan el contexto de la clave.
 */

export interface DependenciasLimites {
  readonly contador: ContadorLimites;
  readonly claves: ProveedorClaves;
  readonly reloj: Reloj;
  readonly origen: OrigenPedido;
  /**
   * `api.limite_con_clave_por_min` de la municipalidad de la clave. Sin esto vale el del catálogo
   * (cuando haya valores por municipalidad, los da quien monta el servidor).
   */
  readonly limiteConClave?: (municipalidadId: string) => number | Promise<number>;
}

const VENTANA_MS = 60_000;
const POLITICA = 'default';
const SIN_IP = 'sin-direccion';
const UUID_SIN_GUIONES = /^[0-9a-f]{32}$/;

function sujetoDeClave(claveId: string): string {
  const plano = claveId.replaceAll('-', '').toLowerCase();
  return UUID_SIN_GUIONES.test(plano) ? plano : createHash('sha256').update(claveId).digest('hex');
}

export function limitesApi(d: DependenciasLimites) {
  return createMiddleware<{ Variables: VariablesClave }>(async (c, siguiente) => {
    const ahora = d.reloj.ahora();
    const contexto = c.get('claveApi');

    let sujeto: string;
    let limite: number;
    if (contexto) {
      sujeto = sujetoDeClave(contexto.claveId);
      limite = await (d.limiteConClave?.(contexto.municipalidadId) ??
        numeroVigente('api.limite_con_clave_por_min'));
    } else {
      const ip =
        d.origen.ipCliente({ cabeceras: { get: (n) => c.req.header(n) ?? null } }) ?? SIN_IP;
      const dia = periodoDia(ahora, ZONA_HORARIA_PAIS);
      const clave = await d.claves.claveDelPeriodo(
        'limite_api_dia',
        dia,
        finDeRetencionClaveDia(dia, ZONA_HORARIA_PAIS),
      );
      sujeto = createHmac('sha256', clave).update(ip).digest('hex');
      limite = numeroVigente('api.limite_sin_clave_por_min');
    }

    const inicio = Math.floor(ahora.getTime() / VENTANA_MS) * VENTANA_MS;
    const segundosRestantes = Math.max(
      1,
      Math.ceil((inicio + VENTANA_MS - ahora.getTime()) / 1000),
    );
    const cuenta = await d.contador.contar(sujeto, new Date(inicio));
    const restante = Math.max(0, limite - cuenta);

    const encabezados = {
      'RateLimit-Policy': `"${POLITICA}";q=${limite};w=${VENTANA_MS / 1000}`,
      RateLimit: `"${POLITICA}";r=${restante};t=${segundosRestantes}`,
    };
    if (cuenta > limite) {
      return problemaApi(c, 429, 'demasiados_pedidos', {
        ...encabezados,
        'Retry-After': String(segundosRestantes),
      });
    }
    for (const [nombre, valor] of Object.entries(encabezados)) c.header(nombre, valor);
    await siguiente();
  });
}

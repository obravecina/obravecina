import { describe, expect, it } from 'vitest';
import { crearApp } from '../app.js';
import { montar, pedidoCaptura, TOKEN } from '../rutas/v1/prueba-apoyo.js';
import { registrarSinIp, type LineaRegistro } from './sin-ip-en-registros.js';

/**
 * T029: la dirección de red del cliente no aparece en ningún registro (FR-019; D-43).
 * El registrador de pedidos ya omite encabezados; este middleware también limpia cualquier
 * línea que pudiera citar la IP.
 */

const IP = '203.0.113.77';
const IPS = [IP, '198.51.100.20', '2001:db8::77'];

function contieneIp(texto: string): boolean {
  return IPS.some((ip) => texto.includes(ip));
}

describe('sin IP en los registros (FR-019)', () => {
  it('FR-019: ninguna línea de registro de la app contiene la IP del cliente', async () => {
    const lineas: string[] = [];
    const m = montar();
    const app = crearApp({
      registrador: (entrada) => {
        lineas.push(JSON.stringify(entrada));
      },
      v1: {
        puntos: m.puntos,
        capturas: m.capturas,
        claves: m.claves,
        almacen: m.almacen,
        reloj: m.reloj,
        temas: m.temas,
        opiniones: m.opiniones,
        resultados: m.resultados,
        huellas: m.huellas,
        grupos: m.grupos,
        origen: m.origen,
      },
    });

    const reserva = await app.request('/api/v1/capturas', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': `${IP}, 198.51.100.20`,
        'CloudFront-Viewer-Address': `${IP}:443`,
      },
      body: JSON.stringify(pedidoCaptura()),
    });
    expect([201, 409, 422]).toContain(reserva.status);

    await app.request('/api/salud', {
      headers: {
        'X-Forwarded-For': IP,
        'X-Real-IP': IP,
        'CloudFront-Viewer-Address': `${IP}:443`,
      },
    });

    await app.request('/api/v1/opiniones', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': IP,
      },
      body: JSON.stringify({
        capturaId: '00000000-0000-4000-8000-000000000099',
        tokenDispositivo: TOKEN,
        calificacion: 4,
      }),
    });

    expect(lineas.length).toBeGreaterThan(0);
    for (const linea of lineas) {
      expect(contieneIp(linea), linea).toBe(false);
    }
    expect(contieneIp(JSON.stringify(m.entradas))).toBe(false);
  });

  it('FR-019: el middleware quita la IP de una línea que la citaba', () => {
    const vistas: LineaRegistro[] = [];
    const registrar = registrarSinIp((linea) => {
      vistas.push(linea);
    });
    registrar({ texto: `pedido desde ${IP} y también 2001:db8::77` });
    expect(vistas).toHaveLength(1);
    expect(contieneIp(JSON.stringify(vistas))).toBe(false);
    expect(vistas[0]?.texto).not.toContain(IP);
  });
});

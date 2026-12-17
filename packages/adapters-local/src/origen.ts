import type { OrigenPedido, PedidoOrigen } from '@obravecina/ports';

/**
 * IP del cliente en el stack local y en Docker (D-43, T035).
 * El proxy local reenvía `X-Forwarded-For` o `X-Real-IP`. En las pruebas también se acepta
 * `CloudFront-Viewer-Address` para no atar la batería a un solo nombre de encabezado.
 */

function primerSalto(valor: string | null): string | undefined {
  if (!valor) return undefined;
  const primero = valor.split(',')[0]?.trim();
  return primero || undefined;
}

function ipDeViewer(valor: string | null): string | undefined {
  if (!valor) return undefined;
  const texto = valor.trim();
  if (texto.startsWith('[')) {
    const cierre = texto.indexOf(']');
    if (cierre > 1) return texto.slice(1, cierre);
  }
  const corte = texto.lastIndexOf(':');
  if (corte > 0 && texto.includes('.')) return texto.slice(0, corte);
  return texto || undefined;
}

export class OrigenPedidoLocal implements OrigenPedido {
  ipCliente(pedido: PedidoOrigen): string | undefined {
    const c = pedido.cabeceras;
    return (
      primerSalto(c.get('x-forwarded-for')) ??
      primerSalto(c.get('x-real-ip')) ??
      ipDeViewer(c.get('cloudfront-viewer-address'))
    );
  }
}

export function crearOrigenPedidoLocal(): OrigenPedido {
  return new OrigenPedidoLocal();
}

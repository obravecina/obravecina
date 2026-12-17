import type { CabecerasPedido, OrigenPedido, PedidoOrigen } from '@obravecina/ports';

/**
 * IP del cliente detrás de Amplify / CloudFront (D-43, T035).
 * CloudFront pone `CloudFront-Viewer-Address` como `ip:puerto`. Si no viene, se usa el primer
 * salto de `X-Forwarded-For`, que el borde reescribe.
 */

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

function primerSalto(valor: string | null): string | undefined {
  if (!valor) return undefined;
  const primero = valor.split(',')[0]?.trim();
  return primero || undefined;
}

export class OrigenPedidoAws implements OrigenPedido {
  ipCliente(pedido: PedidoOrigen): string | undefined {
    const cabeceras: CabecerasPedido = pedido.cabeceras;
    return (
      ipDeViewer(cabeceras.get('cloudfront-viewer-address')) ??
      primerSalto(cabeceras.get('x-forwarded-for'))
    );
  }
}

export function crearOrigenPedidoAws(): OrigenPedido {
  return new OrigenPedidoAws();
}

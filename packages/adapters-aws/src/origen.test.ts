import { probarOrigenPedido } from '../../../tests/contrato/puertos.js';
import { crearOrigenPedidoAws } from './origen.js';

probarOrigenPedido('aws', async () => ({
  origen: crearOrigenPedidoAws(),
  encabezado: 'cloudfront-viewer-address',
  valor: '203.0.113.40:443',
  ipEsperada: '203.0.113.40',
}));

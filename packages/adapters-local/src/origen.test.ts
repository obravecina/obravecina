import { probarOrigenPedido } from '../../../tests/contrato/puertos.js';
import { crearOrigenPedidoLocal } from './origen.js';

probarOrigenPedido('local', async () => ({
  origen: crearOrigenPedidoLocal(),
  encabezado: 'x-forwarded-for',
  valor: '203.0.113.40, 198.51.100.2',
  ipEsperada: '203.0.113.40',
}));

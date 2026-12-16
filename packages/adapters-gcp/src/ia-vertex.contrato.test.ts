import { numeroVigente, valorVigente } from '@obravecina/domain';
import { probarLlmProvider } from '../../../tests/contrato/llm.js';
import { LlmVertex, opcionesVertexDesdeEntorno } from './ia-vertex.js';

/**
 * Batería de contrato de `LlmProvider` contra Vertex AI (D-10, D-14; T075). Solo corre a mano,
 * con `pnpm test:contrato:vertex` y un proyecto de GCP. Se salta si falta
 * `GOOGLE_VERTEX_PROJECT` (o `GOOGLE_VERTEX_LOCATION`). Nunca en el CI ni con credenciales del
 * repositorio. Cada corrida hace unas pocas llamadas cortas a Vertex.
 */
const entorno = process.env;
const saltar = !entorno['GOOGLE_VERTEX_PROJECT'] || !entorno['GOOGLE_VERTEX_LOCATION'];
const modelo = String(valorVigente('ia.modelo_vertex'));
const limiteMs = numeroVigente('ia.tiempo_max_s') * 1000;

probarLlmProvider(
  'Vertex AI',
  async () => ({
    proveedor: new LlmVertex(opcionesVertexDesdeEntorno()),
    modelo,
    modeloInexistente: 'gemini-modelo-inexistente',
    limiteMs,
  }),
  { saltar, tiempoMs: limiteMs * 2 },
);

import { numeroVigente, valorVigente } from '@obravecina/domain';
import { probarLlmProvider } from '../../../tests/contrato/llm.js';
import { LlmBedrock, opcionesBedrockDesdeEntorno } from './ia-bedrock.js';

/**
 * Batería de contrato de `LlmProvider` contra Bedrock (D-10, D-14; T074). Solo corre a mano, con
 * `pnpm test:contrato:aws`, `BEDROCK_REGION` (y `BEDROCK_MODEL_ID` si la integración fija el
 * modelo) y credenciales de AWS en la máquina. Nunca en el CI. Cada corrida hace unas pocas
 * llamadas cortas a Bedrock, con costo.
 */
const entorno = process.env;
const saltar = entorno['OBRAVECINA_CONTRATO_AWS'] !== '1' || !entorno['BEDROCK_REGION'];
const modelo = String(valorVigente('ia.modelo_bedrock'));
const limiteMs = numeroVigente('ia.tiempo_max_s') * 1000;

probarLlmProvider(
  'Bedrock (preview)',
  async () => ({
    proveedor: new LlmBedrock(opcionesBedrockDesdeEntorno(modelo)),
    modelo,
    modeloInexistente: 'us.amazon.modelo-inexistente-v1:0',
    limiteMs,
  }),
  { saltar, tiempoMs: limiteMs * 2 },
);

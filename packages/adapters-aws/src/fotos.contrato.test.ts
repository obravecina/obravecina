import { probarAlmacenFotos } from '../../../tests/contrato/puertos.js';
import { AlmacenFotosS3, opcionesFotosDesdeEntorno, subirConPostFirmado } from './fotos.js';

/**
 * Batería de contrato contra el bucket de `preview` (D-08, D-14). Solo corre a mano, con
 * `pnpm test:contrato:aws`, `BUCKET_NAME`, `BUCKET_REGION` y credenciales de AWS en la máquina.
 * Nunca en el CI. Sube archivos de prueba a `cuarentena/`, que el ciclo de vida borra en un día.
 */
const entorno = process.env;
const saltar =
  entorno['OBRAVECINA_CONTRATO_AWS'] !== '1' ||
  !entorno['BUCKET_NAME'] ||
  !entorno['BUCKET_REGION'];

probarAlmacenFotos(
  'S3 (preview)',
  async () => ({
    almacen: new AlmacenFotosS3(opcionesFotosDesdeEntorno()),
    subir: (subida, contenido, tipo) => subirConPostFirmado(subida, contenido, tipo),
  }),
  { saltar, tiempoMs: 30_000 },
);

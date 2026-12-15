import { probarAlmacenFotos } from '../../../tests/contrato/puertos.js';
import { subirConPostFirmado } from '@obravecina/adapters-aws';
import {
  asegurarBucketSeaweedFs,
  crearAlmacenFotosSeaweedFs,
  opcionesSeaweedFsDesdeEntorno,
} from './seaweedfs.js';

/**
 * Baterías de contrato contra el stack de Docker (001/research.md D-14; T029). Las corre
 * `pnpm test:docker`, que levanta los servicios, genera credenciales de un solo uso y las borra al
 * terminar; también corre en el CI. Sin las variables de entorno, se saltan.
 */
const entorno = process.env;
const conAlmacen = Boolean(entorno['OBRAVECINA_S3_ENDPOINT']);

let bucketListo = false;

probarAlmacenFotos(
  'SeaweedFS (Docker)',
  async () => {
    const opciones = opcionesSeaweedFsDesdeEntorno();
    if (!bucketListo) {
      await asegurarBucketSeaweedFs(opciones);
      bucketListo = true;
    }
    return { almacen: crearAlmacenFotosSeaweedFs(opciones), subir: subirConPostFirmado };
  },
  { saltar: !conAlmacen, tiempoMs: 20_000 },
);

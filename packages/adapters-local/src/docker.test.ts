import {
  probarAlmacenFotos,
  probarProveedorClaves,
  probarRegistroCron,
  probarRepositorioCapturas,
  probarRepositorioPuntos,
} from '../../../tests/contrato/puertos.js';
import { subirConPostFirmado } from '@obravecina/adapters-aws';
import {
  ProveedorClavesPostgrest,
  RegistroCronPostgrest,
  RepositorioCapturasPostgrest,
  RepositorioPuntosPostgrest,
  opcionesPostgrestDesdeEntorno,
} from './postgrest.js';
import {
  asegurarBucketSeaweedFs,
  crearAlmacenFotosSeaweedFs,
  opcionesSeaweedFsDesdeEntorno,
} from './seaweedfs.js';

/**
 * Baterías de contrato contra el stack de Docker (001/research.md D-14; T029, T077). Las corre
 * `pnpm test:docker`, que levanta PostgreSQL, PostgREST y el almacén, genera credenciales de un
 * solo uso y las borra al terminar; también corre en el CI. Sin las variables de entorno, se
 * saltan.
 */
const entorno = process.env;
const conAlmacen = Boolean(entorno['OBRAVECINA_S3_ENDPOINT']);
const conPostgrest = Boolean(entorno['OBRAVECINA_POSTGREST_URL'] && entorno['PGRST_JWT_SECRET']);
const codigoPunto = entorno['OBRAVECINA_CONTRATO_PUNTO'] ?? 'K7MPQ2RX';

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

const opcionesPostgrest = { saltar: !conPostgrest, tiempoMs: 20_000 };

probarRepositorioPuntos(
  'PostgREST (Docker)',
  async () => ({
    repo: new RepositorioPuntosPostgrest(opcionesPostgrestDesdeEntorno()),
    codigoExistente: codigoPunto,
  }),
  opcionesPostgrest,
);

probarRepositorioCapturas(
  'PostgREST (Docker)',
  async () => {
    const opciones = opcionesPostgrestDesdeEntorno();
    const punto = await new RepositorioPuntosPostgrest(opciones).porCodigo(codigoPunto);
    if (!punto) throw new Error('OBRAVECINA_CONTRATO_PUNTO no existe en PostgREST');
    return { repo: new RepositorioCapturasPostgrest(opciones), puntoId: punto.id };
  },
  opcionesPostgrest,
);

probarProveedorClaves(
  'PostgREST (Docker)',
  async () => ({ proveedor: new ProveedorClavesPostgrest(opcionesPostgrestDesdeEntorno()) }),
  opcionesPostgrest,
);

probarRegistroCron(
  'PostgREST (Docker)',
  async () => ({ registro: new RegistroCronPostgrest(opcionesPostgrestDesdeEntorno()) }),
  opcionesPostgrest,
);

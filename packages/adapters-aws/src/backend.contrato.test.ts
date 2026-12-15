import {
  probarProveedorClaves,
  probarRegistroCron,
  probarRepositorioCapturas,
  probarRepositorioPuntos,
} from '../../../tests/contrato/puertos.js';
import {
  ProveedorClavesAmplify,
  RegistroCronAmplify,
  RepositorioCapturasAmplify,
  RepositorioPuntosAmplify,
  opcionesBackendDesdeEntorno,
} from './backend.js';

/**
 * Batería de contrato contra el backend de Amplify de `preview` (D-14). Solo corre a mano, con
 * `pnpm test:contrato:aws`, las variables del entorno y credenciales de AWS en la máquina. Nunca
 * en el CI. Escribe capturas, claves y registros del cron de prueba en `preview` (estos, en
 * ventanas de 1900 a 1980, que no tocan las del cron real).
 *
 * - `AMPLIFY_BACKEND_URL` y `AWS_REGION`: los del entorno (`aws amplifygen3 var download`).
 * - `OBRAVECINA_CONTRATO_PUNTO`: el código de un punto de demostración que exista en `preview`.
 */
const entorno = process.env;
const codigo = entorno['OBRAVECINA_CONTRATO_PUNTO'] ?? '';
const saltar =
  entorno['OBRAVECINA_CONTRATO_AWS'] !== '1' || !entorno['AMPLIFY_BACKEND_URL'] || !codigo;
const opciones = { saltar, tiempoMs: 30_000 };

probarRepositorioPuntos(
  'Amplify (preview)',
  async () => ({
    repo: new RepositorioPuntosAmplify(opcionesBackendDesdeEntorno()),
    codigoExistente: codigo,
  }),
  opciones,
);

probarRepositorioCapturas(
  'Amplify (preview)',
  async () => {
    const backend = opcionesBackendDesdeEntorno();
    const punto = await new RepositorioPuntosAmplify(backend).porCodigo(codigo);
    if (!punto) throw new Error('OBRAVECINA_CONTRATO_PUNTO no existe en el backend');
    return { repo: new RepositorioCapturasAmplify(backend), puntoId: punto.id };
  },
  opciones,
);

probarProveedorClaves(
  'Amplify (preview)',
  async () => ({ proveedor: new ProveedorClavesAmplify(opcionesBackendDesdeEntorno()) }),
  opciones,
);

probarRegistroCron(
  'Amplify (preview)',
  async () => ({ registro: new RegistroCronAmplify(opcionesBackendDesdeEntorno()) }),
  opciones,
);

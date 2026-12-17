import { probarIdentidadFuncionarios } from '../../../tests/contrato/puertos.js';
import { IdentidadAmplify, opcionesIdentidadAmplifyDesdeEntorno } from './identidad.js';

/**
 * Batería de contrato contra el Better Auth gestionado de `preview` (T009).
 * Se salta sola si faltan las variables del entorno. No corre en el CI.
 */
const entorno = process.env;
const saltar =
  entorno['OBRAVECINA_CONTRATO_AWS'] !== '1' ||
  !entorno['AMPLIFY_BACKEND_URL'] ||
  !entorno['AMPLIFY_BACKEND_PUBLISHABLE_KEY'] ||
  !entorno['OBRAVECINA_CONTRATO_CORREO'] ||
  !entorno['OBRAVECINA_CONTRATO_CONTRASENA'] ||
  !entorno['OBRAVECINA_CONTRATO_FUNCIONARIO'];

const DURACION_SESION_S = 12 * 60 * 60;

probarIdentidadFuncionarios(
  'Amplify (preview)',
  async () => {
    const opciones = opcionesIdentidadAmplifyDesdeEntorno(entorno, DURACION_SESION_S);
    return {
      identidad: new IdentidadAmplify(opciones),
      funcionarioId: entorno['OBRAVECINA_CONTRATO_FUNCIONARIO'] ?? '',
      correo: entorno['OBRAVECINA_CONTRATO_CORREO'] ?? '',
      contrasena: entorno['OBRAVECINA_CONTRATO_CONTRASENA'] ?? '',
      ...(entorno['OBRAVECINA_CONTRATO_CODIGO']
        ? { codigo: entorno['OBRAVECINA_CONTRATO_CODIGO'] }
        : {}),
      duracionSesionSegundos: DURACION_SESION_S,
    };
  },
  { saltar, tiempoMs: 30_000 },
);

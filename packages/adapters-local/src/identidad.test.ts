import { randomBytes } from 'node:crypto';
import { probarIdentidadFuncionarios } from '../../../tests/contrato/puertos.js';
import { crearIdentidadBetterAuth } from './identidad.js';

/**
 * Contrato de identidad contra Better Auth propio, con las tablas en memoria (T008).
 * El secreto se genera en la corrida y no se escribe en el repositorio.
 */
const DURACION_SESION_S = 12 * 60 * 60;

probarIdentidadFuncionarios('Better Auth propio', async () => {
  let desfase = 0;
  const identidad = crearIdentidadBetterAuth({
    secreto: randomBytes(32).toString('base64url'),
    duracionSesionSegundos: DURACION_SESION_S,
    ahora: () => new Date(Date.now() + desfase),
    demostracion: {
      correo: 'demostracion-local@example.test',
      contrasena: 'clave-demo-local-12',
    },
  });
  const cuenta = await identidad.crearCuenta({
    correo: 'moderacion-local@example.test',
    nombre: 'Funcionaria local',
    contrasena: 'clave-de-prueba-12',
  });
  const codigo = await identidad.activarSegundoFactor(
    'moderacion-local@example.test',
    'clave-de-prueba-12',
  );
  await identidad.crearCuenta({
    correo: 'demostracion-local@example.test',
    nombre: 'Cuenta de demostración',
    contrasena: 'clave-demo-local-12',
    demostracion: true,
  });
  return {
    identidad,
    funcionarioId: cuenta.id,
    correo: 'moderacion-local@example.test',
    contrasena: 'clave-de-prueba-12',
    codigo,
    duracionSesionSegundos: DURACION_SESION_S,
    avanzar: (ms) => {
      desfase += ms;
    },
    sesionesGuardadas: () => identidad.sesionesGuardadas(),
  };
});

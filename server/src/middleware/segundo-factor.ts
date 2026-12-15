import type { MiddlewareHandler } from 'hono';
import type { IdentidadFuncionarios, Reloj, SesionFuncionario } from '@obravecina/ports';
import { problema } from '../problema.js';

/**
 * El panel exige el segundo factor en cada sesión de funcionario (004 FR-001; constitución,
 * principio II; 001/research.md D-09). El backend de Amplify deja el doble factor como opción de
 * cada usuario: la obligación la pone este middleware, sea cual sea el adaptador de identidad.
 *
 * La única excepción es la cuenta de demostración (004 FR-024; ADR 0008). Para saltarse el paso no
 * basta la marca de la sesión: la base tiene que confirmar que esa cuenta es la de demostración de
 * la municipalidad marcada. Quien opera la instalación nunca es esa cuenta (ADR 0011).
 */
export interface OpcionesSegundoFactor {
  readonly identidad: IdentidadFuncionarios;
  readonly reloj: Reloj;
  /** `true` solo para la cuenta de demostración de la municipalidad marcada (lo dice la base). */
  esCuentaDeDemostracion(funcionarioId: string): Promise<boolean>;
}

export type VariablesPanel = { Variables: { sesion: SesionFuncionario } };

export function exigirSegundoFactor(
  opciones: OpcionesSegundoFactor,
): MiddlewareHandler<VariablesPanel> {
  return async (c, siguiente) => {
    const sesion = await opciones.identidad.sesion(c.req.raw.headers);
    if (!sesion || sesion.venceEn.getTime() <= opciones.reloj.ahora().getTime()) {
      return problema(c, 401, 'sin_sesion', 'Unauthorized');
    }
    const exenta =
      !sesion.segundoFactor &&
      sesion.demostracion &&
      (await opciones.esCuentaDeDemostracion(sesion.funcionarioId));
    if (!sesion.segundoFactor && !exenta) {
      return problema(c, 403, 'segundo_factor_requerido', 'Forbidden');
    }
    c.set('sesion', sesion);
    await siguiente();
  };
}

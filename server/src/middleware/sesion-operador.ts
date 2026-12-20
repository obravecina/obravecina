import type { MiddlewareHandler } from 'hono';
import type {
  IdentidadFuncionarios,
  OperadorPanel,
  RepositorioOperacion,
  Reloj,
  SesionFuncionario,
} from '@obravecina/ports';
import { numeroVigente } from '@obravecina/domain';
import { problema } from '../problema.js';
import { cabecerasPanel } from './segundo-factor.js';

export interface OpcionesSesionOperador {
  readonly identidad: IdentidadFuncionarios;
  readonly operacion: Pick<RepositorioOperacion, 'operador' | 'agregarAuditoriaInstalacion'>;
  readonly reloj: Reloj;
}

export type VariablesOperador = {
  Variables: { sesion: SesionFuncionario; operador: OperadorPanel };
};

/**
 * Deja pasar solo a un operador de la instalación: sesión con segundo factor, que no sea la de
 * demostración, y con fila `activo` en `operadores_instalacion` (D-133). Cualquier otra persona
 * autenticada (una funcionaria, un operador `invitado` o de baja) recibe 403 `no_operador` y
 * el intento queda en `auditoria_instalacion` como `acceso.rechazado`, sin IP.
 */
export function sesionOperador({
  identidad,
  operacion,
  reloj,
}: OpcionesSesionOperador): MiddlewareHandler<VariablesOperador> {
  return async (c, siguiente) => {
    const sesion = await identidad.sesion(cabecerasPanel(c));
    const ahora = reloj.ahora();
    if (!sesion || !(sesion.venceEn > ahora)) return problema(c, 401, 'sin_sesion', 'Unauthorized');
    const operador =
      sesion.segundoFactor && !sesion.demostracion
        ? await operacion.operador(sesion.funcionarioId)
        : undefined;
    if (!operador || operador.estado !== 'activo') {
      await operacion.agregarAuditoriaInstalacion({
        operadorId: null,
        operadorNombre: null,
        accion: 'acceso.rechazado',
        objetivoTipo: 'ruta',
        objetivoId: new URL(c.req.url).pathname,
        detalle: { metodo: c.req.method },
        creadaEn: ahora,
        anonimizarEn: anonimizarEn(ahora),
      });
      return problema(c, 403, 'no_operador', 'Forbidden');
    }
    c.set('sesion', sesion);
    c.set('operador', operador);
    await siguiente();
  };
}

function anonimizarEn(ahora: Date): Date {
  const fin = new Date(ahora);
  fin.setUTCFullYear(fin.getUTCFullYear() + numeroVigente('auditoria.conservacion_anios', {}));
  return fin;
}

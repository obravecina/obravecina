import type { Context, MiddlewareHandler } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import type {
  IdentidadFuncionarios,
  OperadorPanel,
  RepositorioOperacion,
  Reloj,
  SesionFuncionario,
} from '@obravecina/ports';
import { numeroVigente } from '@obravecina/domain';
import { problema } from '../problema.js';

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
    const sesion = await identidad.sesion(cabecerasOperacion(c));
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

export const COOKIE_OPERACION = 'ov_operacion';

/**
 * Cookie propia del panel de la instalación, con su propio `path` (`/api/v1/operacion`). La del
 * panel municipal (`ov_panel`) solo viaja a `/api/v1/panel`, así que un operador nunca la usaría
 * contra estas rutas, y una funcionaria no comparte cookie con quien opera la instalación.
 */
export function cabecerasOperacion(c: Context): Headers {
  const valor = getCookie(c, COOKIE_OPERACION);
  const cookie = valor ? Buffer.from(valor, 'base64url').toString('utf8') : '';
  return new Headers(/^[ -~]+$/.test(cookie) ? { cookie } : {});
}

export function cookieOperacion(c: Context, cookie: string, maxAge: number) {
  setCookie(c, COOKIE_OPERACION, Buffer.from(cookie).toString('base64url'), {
    path: '/api/v1/operacion',
    httpOnly: true,
    sameSite: 'Strict',
    maxAge,
    secure: !['localhost', '127.0.0.1', '[::1]'].includes(new URL(c.req.url).hostname),
  });
}

export function anonimizarEn(ahora: Date): Date {
  const fin = new Date(ahora);
  fin.setUTCFullYear(fin.getUTCFullYear() + numeroVigente('auditoria.conservacion_anios', {}));
  return fin;
}

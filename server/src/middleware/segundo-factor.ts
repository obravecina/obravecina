import type { Context, MiddlewareHandler } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { esRolPanel, numeroVigente } from '@obravecina/domain';
import type {
  IdentidadFuncionarios,
  PerfilPanel,
  Reloj,
  RepositorioPanel,
  SesionFuncionario,
} from '@obravecina/ports';
import { problema } from '../problema.js';

export interface OpcionesSegundoFactor {
  readonly identidad: IdentidadFuncionarios;
  readonly reloj: Reloj;
  readonly datos: Pick<RepositorioPanel, 'perfil' | 'actividad' | 'registrar'>;
}

export type VariablesPanel = { Variables: { sesion: SesionFuncionario; perfil: PerfilPanel } };

// El proveedor puede devolver varios pares. Solo viajan en una cookie del panel y
// nunca se reenvían cookies ajenas al adaptador de identidad.
export function cabecerasPanel(c: Context): Headers {
  const valor = getCookie(c, 'ov_panel');
  const cookie = valor ? Buffer.from(valor, 'base64url').toString('utf8') : '';
  return new Headers(/^[ -~]+$/.test(cookie) ? { cookie } : {});
}

export function cookiePanel(c: Context, cookie: string, maxAge: number) {
  setCookie(c, 'ov_panel', Buffer.from(cookie).toString('base64url'), {
    path: '/api/v1/panel',
    httpOnly: true,
    sameSite: 'Strict',
    maxAge,
    secure: !['localhost', '127.0.0.1', '[::1]'].includes(new URL(c.req.url).hostname),
  });
}

export function vencePanel(p: PerfilPanel, inicio: Date) {
  return (
    inicio.getTime() +
    numeroVigente('panel.sesion_max_horas', { municipalidad: p.maxHoras }) * 3600000
  );
}

export async function caducada(
  datos: Pick<RepositorioPanel, 'actividad'>,
  p: PerfilPanel,
  inicio: Date,
  ahora: Date,
) {
  const actividad = await datos.actividad(p.id);
  // Una fila por funcionario. Solo el login completo puede sustituir el inicio.
  if (
    !actividad ||
    actividad.inicio.getTime() !== inicio.getTime() ||
    !(actividad.ultimoUso >= inicio && actividad.ultimoUso <= ahora)
  )
    return true;
  const inactividad = numeroVigente('panel.sesion_inactividad_min', {
    municipalidad: p.inactividadMin,
  });
  return (
    ahora.getTime() >= vencePanel(p, inicio) ||
    ahora.getTime() - actividad.ultimoUso.getTime() >= inactividad * 60000
  );
}

export function exigirSegundoFactor({
  identidad,
  reloj,
  datos,
}: OpcionesSegundoFactor): MiddlewareHandler<VariablesPanel> {
  return async (c, siguiente) => {
    const headers = cabecerasPanel(c);
    const s = await identidad.sesion(headers);
    const ahora = reloj.ahora();
    const rechazar = async () => {
      await identidad.cerrarSesion(headers);
      cookiePanel(c, '', 0);
      return problema(c, 401, 'sin_sesion', 'Unauthorized');
    };
    if (!s || !(s.venceEn > ahora)) return rechazar();
    if (!s.segundoFactor && !s.demostracion)
      return problema(c, 403, 'segundo_factor_requerido', 'Forbidden');
    const p = await datos.perfil(s.funcionarioId);
    if (!p || p.estado !== 'activo' || !esRolPanel(p.rol)) return rechazar();
    const demo = p.cuentaDemo && p.municipioDemo && !p.funcionarioPrueba;
    if (s.demostracion !== demo || p.cuentaDemo !== demo || (!demo && !s.segundoFactor)) {
      return problema(c, 403, 'segundo_factor_requerido', 'Forbidden');
    }
    if (await caducada(datos, p, s.inicio, ahora)) return rechazar();
    await datos.registrar(p.id, { inicio: s.inicio, ultimoUso: ahora });
    c.set('perfil', p);
    c.set('sesion', s);
    await siguiente();
  };
}

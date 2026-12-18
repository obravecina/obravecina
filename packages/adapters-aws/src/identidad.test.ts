import { describe, expect, it } from 'vitest';
import { probarIdentidadFuncionarios } from '../../../tests/contrato/puertos.js';
import { IdentidadAmplify } from './identidad.js';

/**
 * El adaptador de Amplify contra un servicio de identidad de prueba en el mismo proceso
 * (T009). No usa credenciales reales ni sale a la red.
 */
const DURACION_SESION_S = 12 * 60 * 60;
const URL = 'http://127.0.0.1:9';

interface UsuarioFalso {
  id: string;
  email: string;
  name: string;
  clave: string;
  twoFactorEnabled: boolean;
  demostracion: boolean;
  banned: boolean;
}

interface SesionFalsa {
  token: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  ipAddress: string;
  userAgent: string;
  segundoFactor: boolean;
}

function servicioFalso(ahora: () => Date) {
  const usuarios = new Map<string, UsuarioFalso>();
  const sesiones = new Map<string, SesionFalsa>();
  let secuencia = 0;

  function jwt(usuario: UsuarioFalso, sesion: SesionFalsa): string {
    const carga = {
      sub: usuario.id,
      aal: sesion.segundoFactor ? 'aal2' : 'aal1',
      amr: sesion.segundoFactor ? ['password', 'totp'] : ['password'],
      iat: Math.floor(new Date(sesion.createdAt).getTime() / 1000),
      exp: Math.floor(new Date(sesion.expiresAt).getTime() / 1000),
      role: 'authenticated',
    };
    const cuerpo = Buffer.from(JSON.stringify(carga)).toString('base64url');
    return `e30.${cuerpo}.firma`;
  }

  function usuarioPublico(usuario: UsuarioFalso) {
    return {
      id: usuario.id,
      email: usuario.email,
      name: usuario.name,
      twoFactorEnabled: usuario.twoFactorEnabled,
      demostracion: usuario.demostracion,
      banned: usuario.banned,
      created_at: ahora().toISOString(),
      aud: 'authenticated',
      app_metadata: {},
      user_metadata: {},
    };
  }

  function abrir(usuario: UsuarioFalso, segundoFactor: boolean): SesionFalsa {
    secuencia += 1;
    const inicio = ahora();
    const sesion: SesionFalsa = {
      token: `tok-${secuencia}`,
      userId: usuario.id,
      createdAt: inicio.toISOString(),
      expiresAt: new Date(inicio.getTime() + DURACION_SESION_S * 1000).toISOString(),
      ipAddress: '203.0.113.10',
      userAgent: 'navegador-de-prueba',
      segundoFactor,
    };
    sesiones.set(sesion.token, sesion);
    return sesion;
  }

  function tokenDe(pedido: Request): string | undefined {
    const cookie =
      pedido.headers.get('x-amplifygen3-session') ?? pedido.headers.get('cookie') ?? '';
    const hallado = /(?:^|;\s*)(?:__Host-)?amplifygen3\.session_token=([^;]+)/.exec(cookie);
    return hallado?.[1];
  }

  function conCookie(cuerpo: unknown, linea: string, status = 200): Response {
    return Response.json(cuerpo, {
      status,
      headers: {
        'set-cookie': linea,
        'x-amplifygen3-set-session': JSON.stringify([linea]),
      },
    });
  }

  const fetchFalso: typeof fetch = async (entrada, init) => {
    const pedido = new Request(entrada, init);
    const ruta =
      (pedido.url.replace(/^https?:\/\/[^/]+/, '').replace(/^\/auth/, '') || '/').split('?')[0] ??
      '/';
    const json = async () =>
      pedido.method === 'GET' ? {} : ((await pedido.json()) as Record<string, unknown>);

    if (ruta === '/sign-in/email' && pedido.method === 'POST') {
      const cuerpo = await json();
      const usuario = [...usuarios.values()].find((u) => u.email === cuerpo['email']);
      if (!usuario || usuario.banned || usuario.clave !== cuerpo['password']) {
        return Response.json({ message: 'rechazado' }, { status: 401 });
      }
      if (usuario.twoFactorEnabled) {
        return conCookie(
          { twoFactorRedirect: true, twoFactorMethods: ['totp'] },
          'amplifygen3.two_factor=1; Path=/',
        );
      }
      const sesion = abrir(usuario, false);
      return conCookie(
        { user: usuarioPublico(usuario), session: { token: sesion.token } },
        `amplifygen3.session_token=${sesion.token}; Path=/`,
      );
    }

    if (ruta === '/two-factor/verify-totp' && pedido.method === 'POST') {
      const cuerpo = await json();
      if (cuerpo['code'] !== '123456') {
        return Response.json({ message: 'código' }, { status: 401 });
      }
      const usuario = [...usuarios.values()].find((u) => u.twoFactorEnabled && !u.banned);
      if (!usuario) return Response.json({ message: 'sin cuenta' }, { status: 401 });
      const sesion = abrir(usuario, true);
      return conCookie(
        { user: usuarioPublico(usuario) },
        `amplifygen3.session_token=${sesion.token}; Path=/`,
      );
    }

    if (ruta === '/get-session') {
      const token = tokenDe(pedido);
      const sesion = token ? sesiones.get(token) : undefined;
      const usuario = sesion ? usuarios.get(sesion.userId) : undefined;
      if (!sesion || !usuario || usuario.banned) return Response.json(null);
      return Response.json({
        session: {
          token: sesion.token,
          createdAt: sesion.createdAt,
          expiresAt: sesion.expiresAt,
          userId: usuario.id,
        },
        user: usuarioPublico(usuario),
      });
    }

    if (ruta === '/token') {
      const token = tokenDe(pedido);
      const sesion = token ? sesiones.get(token) : undefined;
      const usuario = sesion ? usuarios.get(sesion.userId) : undefined;
      if (!sesion || !usuario) return Response.json({ message: 'sin sesión' }, { status: 401 });
      return Response.json({ token: jwt(usuario, sesion) });
    }

    if (ruta === '/sign-out' && pedido.method === 'POST') {
      const token = tokenDe(pedido);
      if (token) sesiones.delete(token);
      return conCookie({ success: true }, 'amplifygen3.session_token=; Path=/; Max-Age=0');
    }

    if (ruta === '/admin/list-sessions') {
      const lista = [...sesiones.values()].map((s) => ({
        id: s.token,
        token: s.token,
        userId: s.userId,
        expiresAt: s.expiresAt,
        createdAt: s.createdAt,
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
      }));
      return Response.json({ sessions: lista, total: lista.length });
    }

    if (ruta === '/admin/revoke-session' && pedido.method === 'POST') {
      const cuerpo = await json();
      const token = String(cuerpo['token'] ?? '');
      sesiones.delete(token);
      return Response.json({ success: true });
    }

    if (ruta === '/admin/revoke-user-sessions' && pedido.method === 'POST') {
      const cuerpo = await json();
      for (const [token, sesion] of sesiones) {
        if (sesion.userId === cuerpo['userId']) sesiones.delete(token);
      }
      return Response.json({ success: true });
    }

    if (ruta === '/admin/create-user' && pedido.method === 'POST') {
      const cuerpo = await json();
      secuencia += 1;
      const usuario: UsuarioFalso = {
        id: `aws-${secuencia}`,
        email: String(cuerpo['email'] ?? ''),
        name: String(cuerpo['name'] ?? ''),
        clave: String(cuerpo['password'] ?? ''),
        twoFactorEnabled: false,
        demostracion: false,
        banned: false,
      };
      usuarios.set(usuario.id, usuario);
      return Response.json({ user: usuarioPublico(usuario) });
    }

    if (ruta === '/admin/update-user' && pedido.method === 'POST') {
      const cuerpo = await json();
      const usuario = usuarios.get(String(cuerpo['userId'] ?? ''));
      const datos = (cuerpo['data'] ?? {}) as { twoFactorEnabled?: boolean };
      if (usuario && datos.twoFactorEnabled === false) usuario.twoFactorEnabled = false;
      return Response.json({ user: usuario ? usuarioPublico(usuario) : null });
    }

    if (ruta === '/admin/ban-user' && pedido.method === 'POST') {
      const cuerpo = await json();
      const usuario = usuarios.get(String(cuerpo['userId'] ?? ''));
      if (!usuario) return Response.json({ message: 'no está' }, { status: 404 });
      usuario.banned = true;
      for (const [token, sesion] of sesiones) {
        if (sesion.userId === usuario.id) sesiones.delete(token);
      }
      return Response.json({ user: usuarioPublico(usuario) });
    }

    return Response.json({ message: `sin ruta ${ruta}` }, { status: 404 });
  };

  return { usuarios, sesiones, fetchFalso };
}

const CLAVE_PRUEBA = 'clave-de-prueba-12';
const CLAVE_DEMO = 'clave-demo-aws-12';

function cuerpoInicio(email: string, clave: string): string {
  return JSON.stringify({ email, password: clave });
}

describe('identidad Amplify de prueba', () => {
  it('el servicio falso responde el inicio de sesión', async () => {
    const servicio = servicioFalso(() => new Date('2026-12-17T15:00:00Z'));
    servicio.usuarios.set('u1', {
      id: 'u1',
      email: 'a@example.test',
      name: 'A',
      clave: CLAVE_PRUEBA,
      twoFactorEnabled: false,
      demostracion: false,
      banned: false,
    });
    const respuesta = await servicio.fetchFalso(`${URL}/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: cuerpoInicio('a@example.test', CLAVE_PRUEBA),
    });
    expect(respuesta.ok).toBe(true);
  });
});

probarIdentidadFuncionarios('Amplify simulado', async () => {
  let desfase = 0;
  const base = new Date('2026-12-17T15:00:00Z').getTime();
  const ahora = () => new Date(base + desfase);
  const servicio = servicioFalso(ahora);
  servicio.usuarios.set('func-aws', {
    id: 'func-aws',
    email: 'moderacion-aws@example.test',
    name: 'Funcionaria AWS',
    clave: CLAVE_PRUEBA,
    twoFactorEnabled: true,
    demostracion: false,
    banned: false,
  });
  servicio.usuarios.set('func-demo-aws', {
    id: 'func-demo-aws',
    email: 'demostracion-aws@example.test',
    name: 'Demostración',
    clave: CLAVE_DEMO,
    twoFactorEnabled: false,
    demostracion: true,
    banned: false,
  });
  const identidad = new IdentidadAmplify({
    urlBackend: URL,
    clavePublicable: 'clave-publica-de-prueba',
    duracionSesionSegundos: DURACION_SESION_S,
    ahora,
    fetch: servicio.fetchFalso,
    demostracion: {
      correo: 'demostracion-aws@example.test',
      contrasena: CLAVE_DEMO,
    },
  });
  return {
    identidad,
    funcionarioId: 'func-aws',
    correo: 'moderacion-aws@example.test',
    contrasena: CLAVE_PRUEBA,
    codigo: '123456',
    duracionSesionSegundos: DURACION_SESION_S,
    avanzar: (ms) => {
      desfase += ms;
    },
    sesionesGuardadas: () => servicio.sesiones.size,
  };
});

it('FR-035: el correo demo configurado cuenta como demostración aunque user.demostracion falte o sea false', async () => {
  const ahora = () => new Date('2026-12-17T15:00:00Z');
  const servicio = servicioFalso(ahora);
  servicio.usuarios.set('func-demo', {
    id: 'func-demo',
    email: 'demostracion-aws@example.test',
    name: 'Demostración',
    clave: CLAVE_DEMO,
    twoFactorEnabled: false,
    demostracion: false,
    banned: false,
  });
  servicio.usuarios.set('func-otra', {
    id: 'func-otra',
    email: 'otra@example.test',
    name: 'Otra',
    clave: CLAVE_PRUEBA,
    twoFactorEnabled: false,
    demostracion: false,
    banned: false,
  });
  const identidad = new IdentidadAmplify({
    urlBackend: URL,
    clavePublicable: 'clave-publica-de-prueba',
    duracionSesionSegundos: DURACION_SESION_S,
    ahora,
    fetch: servicio.fetchFalso,
    demostracion: { correo: 'Demostracion-AWS@Example.test', contrasena: CLAVE_DEMO },
  });
  const entrar = async (correo: string, clave: string) => {
    const r = await servicio.fetchFalso(`${URL}/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: cuerpoInicio(correo, clave),
    });
    const token = /amplifygen3\.session_token=([^;]+)/.exec(r.headers.get('set-cookie') ?? '')?.[1];
    return new Headers({ cookie: `amplifygen3.session_token=${token}` });
  };
  const demo = await identidad.sesion(await entrar('demostracion-aws@example.test', CLAVE_DEMO));
  expect(demo).toMatchObject({ demostracion: true, segundoFactor: false });
  const otra = await identidad.sesion(await entrar('otra@example.test', CLAVE_PRUEBA));
  expect(otra).toMatchObject({ demostracion: false, segundoFactor: false });
});

it('FR-035 SC-010: la purga de Amplify no salta filas al revocar la primera página', async () => {
  const ahora = new Date();
  const sesiones = Array.from({ length: 102 }, (_, i) => ({
    id: String(i),
    token: String(i),
    userId: 'a',
    createdAt: new Date(ahora.getTime() - 43200000).toISOString(),
    expiresAt: new Date(ahora.getTime() + (i === 1 ? 60000 : 0)).toISOString(),
  }));
  const identidad = new IdentidadAmplify({
    urlBackend: URL,
    clavePublicable: CLAVE_PRUEBA,
    duracionSesionSegundos: DURACION_SESION_S,
    fetch: async (input, init) => {
      const req = new Request(input, init);
      const url = new globalThis.URL(req.url);
      if (url.pathname.endsWith('/list-sessions')) {
        const offset = Number(url.searchParams.get('offset'));
        return Response.json({
          sessions: sesiones.slice(offset, offset + 100),
          total: sesiones.length,
        });
      }
      const { token } = (await req.json()) as { token: string };
      const i = sesiones.findIndex((s) => s.token === token);
      if (i === -1) throw new Error('Sesión desconocida');
      sesiones.splice(i, 1);
      return Response.json({ success: true });
    },
  });
  expect(await identidad.purgarSesionesVencidas(ahora)).toBe(101);
  expect(sesiones.map((s) => s.id)).toEqual(['1']);
});

it('FR-022: la parte del código de Amplify por sí sola no permite entrar y solo se persiste el hash del código completo', async () => {
  const { emitirRecuperacion, parteGestionada } = await import('./recuperacion.js');
  const original = crypto.randomUUID();
  const { codigos, filas } = emitirRecuperacion('a', [original]);
  expect(codigos).toHaveLength(1);
  expect(parteGestionada(codigos[0] ?? '')).toBe(original);
  expect(parteGestionada(original)).toBeNull();
  expect(filas).toEqual([
    { funcionario_id: 'a', resumen: expect.stringMatching(/^[a-f0-9]{64}$/) },
  ]);
  expect(JSON.stringify(filas)).not.toContain(original);
});

import { createAuthClient } from '@aws-amplifygen3/auth-js';
import { createServerAdmin, createServerAuth } from '@aws-amplifygen3/auth-js/server';
import type {
  CabecerasPedido,
  FuncionarioInvitado,
  IdentidadFuncionarios,
  InvitacionFuncionario,
  ResultadoInicioSesion,
  SesionFuncionario,
} from '@obravecina/ports';

/**
 * Identidad de funcionarios con el Better Auth gestionado de Amplify (T009; D-51).
 * El SDK vive solo en este paquete. La purga lista las sesiones y revoca las vencidas:
 * al borrar la fila desaparecen la IP y el navegador. No hay migración de `public` para eso.
 */

export interface OpcionesIdentidadAmplify {
  /** `AMPLIFY_BACKEND_URL`, sin la ruta `/auth`. */
  readonly urlBackend: string;
  /** `AMPLIFY_BACKEND_PUBLISHABLE_KEY`. */
  readonly clavePublicable: string;
  /** Duración máxima de la sesión, en segundos. El servicio no debe alargarla con el uso. */
  readonly duracionSesionSegundos: number;
  readonly ahora?: () => Date;
  readonly fetch?: typeof fetch;
  /** Credenciales del botón. Llegan del entorno; no se escriben en el repositorio. */
  readonly demostracion?: { readonly correo: string; readonly contrasena: string };
}

export function opcionesIdentidadAmplifyDesdeEntorno(
  entorno: Readonly<Record<string, string | undefined>> = process.env,
  duracionSesionSegundos: number,
): OpcionesIdentidadAmplify {
  const urlBackend = entorno['AMPLIFY_BACKEND_URL'];
  const clavePublicable = entorno['AMPLIFY_BACKEND_PUBLISHABLE_KEY'];
  if (!urlBackend) throw new Error('Falta la variable AMPLIFY_BACKEND_URL');
  if (!clavePublicable) throw new Error('Falta la variable AMPLIFY_BACKEND_PUBLISHABLE_KEY');
  const correo = entorno['OBRAVECINA_DEMO_CORREO'];
  const contrasena = entorno['OBRAVECINA_DEMO_CONTRASENA'];
  return {
    urlBackend,
    clavePublicable,
    duracionSesionSegundos,
    ...(correo && contrasena ? { demostracion: { correo, contrasena } } : {}),
  };
}

export class IdentidadAmplify implements IdentidadFuncionarios {
  readonly #opciones: OpcionesIdentidadAmplify;
  readonly #ahora: () => Date;
  readonly #authUrl: string;
  readonly #fetch: typeof fetch;

  constructor(opciones: OpcionesIdentidadAmplify) {
    this.#opciones = opciones;
    this.#ahora = opciones.ahora ?? (() => new Date());
    this.#authUrl = `${opciones.urlBackend.replace(/\/$/, '')}/auth`;
    this.#fetch = opciones.fetch ?? fetch;
  }

  async sesion(cabeceras: CabecerasPedido): Promise<SesionFuncionario | null> {
    const cookie = cabeceras.get('cookie');
    if (!cookie) return null;
    const auth = createServerAuth({
      baseUrl: this.#authUrl,
      publishableKey: this.#opciones.clavePublicable,
      headers: { cookie },
      fetch: this.#fetch,
      secureCookies: cookie.includes('__Host-'),
    });
    const { data, error } = await auth.getSession();
    if (error || !data.session) return null;
    const claims = claimsDe(data.session.access_token);
    const venceJwt = data.session.expires_at
      ? new Date(data.session.expires_at * 1000)
      : claims?.exp
        ? new Date(claims.exp * 1000)
        : undefined;
    const cuerpo = await this.#sesionCruda(cookie);
    const inicio =
      fechaDe(cuerpo?.session?.createdAt) ??
      (claims?.iat ? new Date(claims.iat * 1000) : undefined);
    const venceEn = fechaDe(cuerpo?.session?.expiresAt) ?? venceJwt;
    if (!inicio || !venceEn) return null;
    if (venceEn.getTime() <= this.#ahora().getTime()) return null;
    const usuario = data.session.user;
    if (usuarioDeBaja(cuerpo?.user) || usuarioDeBaja(camposExtra(usuario))) return null;
    const demostracion = esDemostracion(cuerpo?.user) || esDemostracion(camposExtra(usuario));
    return {
      funcionarioId: usuario.id,
      segundoFactor: !demostracion && (claims?.aal === 'aal2' || segundoPorAmr(claims?.amr)),
      demostracion,
      inicio,
      venceEn,
    };
  }

  async iniciarSesion(
    correo: string,
    contrasena: string,
    codigo?: string,
  ): Promise<ResultadoInicioSesion> {
    const capturada = { cookie: '' };
    const cliente = this.#cliente(capturada);
    const { data, error } = await cliente.signIn.email({ email: correo, password: contrasena });
    if (error || !data) return { tipo: 'rechazado' };
    if (data.twoFactorRedirect) {
      if (codigo === undefined) return { tipo: 'segundo_factor', cookie: capturada.cookie };
      const verificado = await cliente.twoFactor.verifyTotp({ code: codigo });
      if (verificado.error) return { tipo: 'rechazado' };
    }
    const sesion = await cliente.getSession();
    if (!sesion.data.session) return { tipo: 'rechazado' };
    const leida = await this.sesion({
      get: (nombre) => (nombre.toLowerCase() === 'cookie' ? capturada.cookie : null),
    });
    if (!leida) {
      const inicio = this.#ahora();
      return {
        tipo: 'sesion',
        cookie: capturada.cookie,
        sesion: {
          funcionarioId: sesion.data.session.user.id,
          segundoFactor: sesion.data.session.user.twoFactorEnabled === true,
          demostracion: esDemostracion(camposExtra(sesion.data.session.user)),
          inicio,
          venceEn: new Date(inicio.getTime() + this.#opciones.duracionSesionSegundos * 1000),
        },
      };
    }
    return { tipo: 'sesion', sesion: leida, cookie: capturada.cookie };
  }

  async cerrarSesion(cabeceras: CabecerasPedido): Promise<void> {
    const cookie = cabeceras.get('cookie');
    if (!cookie) return;
    await this.#fetch(`${this.#authUrl}/sign-out`, {
      method: 'POST',
      headers: {
        cookie,
        apikey: this.#opciones.clavePublicable,
        'x-amplifygen3-session': cookie,
        'content-type': 'application/json',
      },
      body: '{}',
    });
  }

  async purgarSesionesVencidas(ahora: Date): Promise<number> {
    const admin = this.#admin();
    let borradas = 0;
    let offset = 0;
    for (;;) {
      const { data, error } = await admin.listSessions({ limit: 100, offset });
      if (error || !data) break;
      for (const sesion of data.sessions) {
        const vence = fechaDe(sesion.expiresAt);
        if (vence && vence.getTime() <= ahora.getTime()) {
          const revocada = await admin.revokeSession({ token: sesion.token });
          if (!revocada.error) borradas += 1;
        }
      }
      offset += data.sessions.length;
      if (data.sessions.length === 0 || offset >= data.total) break;
    }
    return borradas;
  }

  async entrarComoDemostracion(): Promise<ResultadoInicioSesion> {
    const cuenta = this.#opciones.demostracion;
    if (!cuenta) return { tipo: 'rechazado' };
    const inicio = await this.iniciarSesion(cuenta.correo, cuenta.contrasena);
    if (inicio.tipo !== 'sesion') return inicio;
    return {
      tipo: 'sesion',
      cookie: inicio.cookie,
      sesion: { ...inicio.sesion, demostracion: true, segundoFactor: false },
    };
  }

  async invitar(datos: InvitacionFuncionario): Promise<FuncionarioInvitado> {
    const admin = this.#admin();
    const { data, error } = await admin.createUser({
      email: datos.correo,
      name: datos.nombre,
      password: claveTemporal(),
    });
    if (error || !data.user) throw new Error('No se pudo invitar a la persona');
    return { id: data.user.id, correo: datos.correo.toLowerCase() };
  }

  async reiniciarSegundoFactor(funcionarioId: string): Promise<void> {
    const admin = this.#admin();
    await admin.updateUser({ userId: funcionarioId, data: { twoFactorEnabled: false } });
    await admin.revokeUserSessions({ userId: funcionarioId });
  }

  async darDeBaja(funcionarioId: string): Promise<void> {
    const admin = this.#admin();
    const { error } = await admin.banUser({ userId: funcionarioId });
    if (error) throw new Error('No se pudo dar de baja a la persona');
  }

  #admin() {
    return createServerAdmin({ baseUrl: this.#authUrl, fetch: this.#fetch });
  }

  #cliente(capturada: { cookie: string }, cookieInicial?: string) {
    const fetchCaptura: typeof fetch = async (entrada, init) => {
      const respuesta = await this.#fetch(entrada, init);
      const jar = respuesta.headers.get('x-amplifygen3-set-session');
      const nuevas = jar ? lineasDeJar(jar) : (respuesta.headers.getSetCookie?.() ?? []);
      if (nuevas.length > 0) {
        capturada.cookie = nuevas
          .map((linea) => linea.split(';', 1)[0]?.trim() ?? '')
          .filter((par) => par.includes('='))
          .join('; ');
      }
      const sesion = respuesta.headers.get('x-amplifygen3-session');
      if (sesion && !capturada.cookie) capturada.cookie = `x-amplifygen3-session=${sesion}`;
      return respuesta;
    };
    return createAuthClient({
      url: this.#authUrl,
      headers: {
        apikey: this.#opciones.clavePublicable,
        ...(cookieInicial ? { cookie: cookieInicial } : {}),
      },
      authMode: 'token',
      sessionStore: 'memory',
      fetch: fetchCaptura,
    });
  }

  async #sesionCruda(cookie: string): Promise<SesionCruda | null> {
    const respuesta = await this.#fetch(`${this.#authUrl}/get-session`, {
      headers: {
        cookie,
        apikey: this.#opciones.clavePublicable,
      },
    });
    if (!respuesta.ok) return null;
    return (await respuesta.json()) as SesionCruda;
  }
}

interface SesionCruda {
  readonly session?: { readonly createdAt?: unknown; readonly expiresAt?: unknown };
  readonly user?: {
    readonly banned?: boolean;
    readonly deBaja?: boolean;
    readonly demostracion?: boolean;
    readonly email?: string;
  };
}

interface Claims {
  readonly aal?: string;
  readonly amr?: unknown;
  readonly iat?: number;
  readonly exp?: number;
}

function claimsDe(token: string): Claims | undefined {
  const partes = token.split('.');
  const carga = partes[1];
  if (!carga) return undefined;
  try {
    const json = Buffer.from(carga, 'base64url').toString('utf8');
    return JSON.parse(json) as Claims;
  } catch {
    return undefined;
  }
}

function segundoPorAmr(amr: unknown): boolean {
  if (!Array.isArray(amr)) return false;
  return amr.some((entrada) => {
    const metodo = typeof entrada === 'string' ? entrada : (entrada as { method?: string }).method;
    return metodo === 'totp' || metodo === 'mfa/totp' || metodo === 'otp';
  });
}

function camposExtra(usuario: object): {
  demostracion?: boolean;
  banned?: boolean;
  deBaja?: boolean;
} {
  return usuario as { demostracion?: boolean; banned?: boolean; deBaja?: boolean };
}

function esDemostracion(usuario: { demostracion?: boolean } | null | undefined): boolean {
  return usuario?.demostracion === true;
}

function usuarioDeBaja(
  usuario: { banned?: boolean; deBaja?: boolean } | null | undefined,
): boolean {
  return usuario?.banned === true || usuario?.deBaja === true;
}

function fechaDe(valor: unknown): Date | undefined {
  if (typeof valor !== 'string' && typeof valor !== 'number') return undefined;
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? undefined : fecha;
}

function lineasDeJar(valor: string): string[] {
  try {
    const leido = JSON.parse(valor) as unknown;
    return Array.isArray(leido) ? leido.filter((linea) => typeof linea === 'string') : [];
  } catch {
    return [];
  }
}

function claveTemporal(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString('base64url');
}

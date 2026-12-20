import { comprobarCodigo, guardarCodigos } from './recuperacion.js';
import { createAuthClient } from '@aws-amplifygen3/auth-js';
import { createServerAdmin, createServerAuth } from '@aws-amplifygen3/auth-js/server';
import type {
  AltaFactor,
  OrigenSesion,
  CabecerasPedido,
  FuncionarioInvitado,
  IdentidadFuncionarios,
  InvitacionFuncionario,
  ResultadoInicioSesion,
  SesionCaducada,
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
    // Una renovación del JWT no es un nuevo inicio de sesión.
    const cuerpo = await this.#sesionCruda(cookie);
    const inicio = fechaDe(cuerpo?.session?.createdAt);
    const venceEn = fechaDe(cuerpo?.session?.expiresAt);
    if (!inicio || !venceEn || venceEn <= this.#ahora()) return null;
    const usuario = data.session.user;
    if (usuarioDeBaja(cuerpo?.user) || usuarioDeBaja(camposExtra(usuario))) return null;
    const correoDemo = this.#opciones.demostracion?.correo.toLowerCase();
    const correoSesion = (cuerpo?.user?.email ?? usuario.email)?.toLowerCase();
    const demostracion =
      esDemostracion(cuerpo?.user) ||
      esDemostracion(camposExtra(usuario)) ||
      (!!correoDemo && correoSesion === correoDemo);
    return {
      funcionarioId: usuario.id,
      // El JWT local no trae `aal`/`amr` (V-2): con la sesión válida, `twoFactorEnabled` del
      // usuario dice si la cuenta tiene factor. El alta del factor revoca las demás sesiones.
      segundoFactor:
        !demostracion &&
        (claims?.aal === 'aal2' ||
          segundoPorAmr(claims?.amr) ||
          cuerpo?.user?.twoFactorEnabled === true ||
          (camposExtra(usuario) as { twoFactorEnabled?: unknown }).twoFactorEnabled === true),
      demostracion,
      inicio,
      venceEn,
      ...(typeof data.session.access_token === 'string' &&
        data.session.access_token && { credencial: data.session.access_token }),
    };
  }

  async iniciarSesion(
    correo: string,
    contrasena: string,
    codigo?: string,
    origen?: OrigenSesion,
    recuperacion?: string,
  ): Promise<ResultadoInicioSesion> {
    const capturada = { cookie: '' };
    const cliente = this.#cliente(capturada, undefined, origen);
    const { data, error } = await cliente.signIn.email({ email: correo, password: contrasena });
    if (error || !data) return { tipo: 'rechazado' };
    let titular: string | undefined;
    if (data.twoFactorRedirect) {
      if (recuperacion !== undefined) {
        const verificacion = await comprobarCodigo(this.#opciones, recuperacion);
        if (!verificacion) return { tipo: 'rechazado' };
        titular = verificacion.id;
        const respuesta = await cliente.twoFactor.verifyBackupCode({ code: verificacion.parte });
        if (respuesta.error) return { tipo: 'rechazado' };
      } else {
        if (!codigo) return { tipo: 'segundo_factor', cookie: capturada.cookie };
        const respuesta = await cliente.twoFactor.verifyTotp({ code: codigo });
        if (respuesta.error) return { tipo: 'rechazado' };
      }
    }
    const sesion = await this.sesion(new Headers(capturada));
    if (
      !sesion ||
      (titular && sesion.funcionarioId !== titular) ||
      (data.twoFactorRedirect && !sesion.segundoFactor)
    )
      return { tipo: 'rechazado' };
    return { tipo: 'sesion', sesion, cookie: capturada.cookie };
  }

  async configurarFactor(
    cookie: string,
    contrasena: string,
    codigo: string | undefined,
    origen: OrigenSesion,
  ): Promise<AltaFactor> {
    const capturada = { cookie };
    const cliente = this.#cliente(capturada, cookie, origen);
    if (!codigo) {
      const { data, error } = await cliente.twoFactor.enable({
        password: contrasena,
        issuer: 'ObraVecina',
      });
      if (error || !data) return { tipo: 'rechazado' };
      const secreto = new URL(data.totpURI).searchParams.get('secret');
      return secreto ? { tipo: 'configurar', secreto } : { tipo: 'rechazado' };
    }
    const verificada = await cliente.twoFactor.verifyTotp({ code: codigo });
    if (verificada.error) return { tipo: 'rechazado' };
    // La verificación abre una sesión nueva y el cliente conserva la cookie vieja: de aquí en
    // adelante se llama con la cookie capturada.
    const llamar = (ruta: string, cuerpo: object) =>
      this.#fetch(`${this.#authUrl}/${ruta}`, {
        method: 'POST',
        headers: {
          cookie: capturada.cookie,
          origin: this.#origen(),
          apikey: this.#opciones.clavePublicable,
          'content-type': 'application/json',
        },
        body: JSON.stringify(cuerpo),
      });
    // Al activar el factor, cualquier otra sesión previa deja de valer.
    const otras = await llamar('revoke-other-sessions', {});
    if (!otras.ok) return { tipo: 'rechazado' };
    const respuestaCodigos = await llamar('two-factor/generate-backup-codes', {
      password: contrasena,
    });
    const data = respuestaCodigos.ok
      ? ((await respuestaCodigos.json()) as { backupCodes?: string[] })
      : null;
    const sesion = await this.sesion(new Headers(capturada));
    if (!data?.backupCodes || !sesion?.segundoFactor) return { tipo: 'rechazado' };
    const codigos = await guardarCodigos(this.#opciones, sesion.funcionarioId, data.backupCodes);
    return { tipo: 'sesion', sesion, cookie: capturada.cookie, codigos };
  }

  async cerrarSesion(cabeceras: CabecerasPedido): Promise<void> {
    const cookie = cabeceras.get('cookie');
    if (!cookie) return;
    const respuesta = await this.#fetch(`${this.#authUrl}/sign-out`, {
      method: 'POST',
      headers: {
        cookie,
        origin: this.#origen(),
        apikey: this.#opciones.clavePublicable,
        'content-type': 'application/json',
      },
      body: '{}',
    });
    if (!respuesta.ok && respuesta.status !== 401) throw new Error('No se pudo cerrar la sesión');
  }

  async purgarSesionesVencidas(ahora: Date, caducada?: SesionCaducada): Promise<number> {
    const admin = this.#admin();
    let borradas = 0;
    let offset = 0;
    for (;;) {
      const { data, error } = await admin.listSessions({ limit: 100, offset });
      if (error || !data) throw new Error('Falló la consulta de sesiones');
      if (!data.sessions.length) break;
      const fin = offset + data.sessions.length >= data.total;
      for (const sesion of data.sessions) {
        const vence = fechaDe(sesion.expiresAt);
        const inicio = fechaDe(sesion.createdAt);
        if (
          (vence && vence <= ahora) ||
          (inicio && inicio <= ahora && (await caducada?.(sesion.userId, inicio)))
        ) {
          const revocada = await admin.revokeSession({ token: sesion.token });
          if (revocada.error) throw new Error('Falló la revocación de una sesión');
          borradas++;
        } else {
          // La página siguiente solo debe saltar las filas que siguen allí.
          offset++;
        }
      }
      if (fin) break;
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
      password: datos.contrasenaTemporal ?? claveTemporal(),
    });
    if (error || !data.user) throw new Error('No se pudo invitar a la persona');
    return { id: data.user.id, correo: datos.correo.toLowerCase() };
  }

  async reiniciarSegundoFactor(funcionarioId: string): Promise<void> {
    const admin = this.#admin();
    const cambio = await admin.updateUser({
      userId: funcionarioId,
      data: { twoFactorEnabled: false },
    });
    const cierre = await admin.revokeUserSessions({ userId: funcionarioId });
    if (cambio.error || cierre.error) throw new Error('No se pudo reiniciar el segundo factor');
  }

  async darDeBaja(funcionarioId: string): Promise<void> {
    const admin = this.#admin();
    const { error } = await admin.banUser({ userId: funcionarioId });
    if (error) throw new Error('No se pudo dar de baja a la persona');
  }

  #admin() {
    return createServerAdmin({ baseUrl: this.#authUrl, fetch: this.#fetch });
  }

  #origen(): string {
    return new URL(this.#authUrl).origin;
  }

  #cliente(capturada: { cookie: string }, cookieInicial?: string, origen?: OrigenSesion) {
    const fetchCaptura: typeof fetch = async (entrada, init) => {
      const respuesta = await this.#fetch(entrada, init);
      const jar = respuesta.headers.get('x-amplifygen3-set-session');
      const nuevas = jar ? lineasDeJar(jar) : (respuesta.headers.getSetCookie?.() ?? []);
      // Las filas vacías son borrados de cookie (p. ej. un `get-session` con la sesión anterior): no pisan la nueva.
      const valores = nuevas
        .map((linea) => linea.split(';', 1)[0]?.trim() ?? '')
        .filter((par) => par.includes('=') && !par.endsWith('='));
      if (valores.length > 0) capturada.cookie = valores.join('; ');
      const sesion = respuesta.headers.get('x-amplifygen3-session');
      if (sesion && !capturada.cookie) capturada.cookie = `x-amplifygen3-session=${sesion}`;
      return respuesta;
    };
    return createAuthClient({
      url: this.#authUrl,
      headers: {
        apikey: this.#opciones.clavePublicable,
        origin: this.#origen(),
        ...(cookieInicial ? { cookie: cookieInicial } : {}),
        ...(origen?.ip && { 'x-forwarded-for': origen.ip }),
        ...(origen?.navegador && { 'user-agent': origen.navegador }),
      },
      // Con cookie propia no se manda también `x-amplifygen3-session` (TOKEN_MODE_WITH_COOKIE).
      authMode: cookieInicial ? 'cookie' : 'token',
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
    readonly twoFactorEnabled?: boolean;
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
    return (
      metodo === 'totp' ||
      metodo === 'mfa/totp' ||
      metodo === 'backup_code' ||
      metodo === 'backup-code'
    );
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

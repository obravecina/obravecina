import sesionDocker from '../../../platform/docker/sesion.json' with { type: 'json' };
import { createHmac, randomBytes } from 'node:crypto';
import { betterAuth } from 'better-auth';
import { memoryAdapter, type MemoryDB } from 'better-auth/adapters/memory';
import { admin } from 'better-auth/plugins/admin';
import { twoFactor } from 'better-auth/plugins/two-factor';
import { Pool } from 'pg';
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
 * Identidad de funcionarios con Better Auth propio (T008; D-18, D-51). El SDK vive solo en
 * este paquete. Las tablas van en el esquema `identidad`, no en `public`. La IP y el
 * navegador se quedan en la fila de sesión y la purga las borra con ella.
 */

const BASE = 'http://identidad.local';
const RUTA = '/auth';

export interface OpcionesIdentidadBetterAuth {
  /** Secreto de firma. Llega del entorno; este módulo no lo registra. */
  readonly secreto: string;
  readonly memoria?: MemoryDB;
  /** Duración máxima de la sesión, en segundos. El uso no la alarga. */
  readonly duracionSesionSegundos: number;
  /** Reloj del adaptador. Por defecto, el del sistema. */
  readonly ahora?: () => Date;
  /** Cadena de PostgreSQL. Sin ella, las tablas viven en memoria. */
  readonly urlBase?: string;
  /**
   * Cuenta del botón de demostración. Las credenciales llegan del entorno o de la prueba,
   * nunca de este archivo.
   */
  readonly demostracion?: { readonly correo: string; readonly contrasena: string };
}

export interface IdentidadBetterAuth extends IdentidadFuncionarios {
  /** Crea una cuenta de prueba. El alta real pasa por `invitar`. */
  crearCuenta(datos: {
    readonly correo: string;
    readonly nombre: string;
    readonly contrasena: string;
    readonly demostracion?: boolean;
  }): Promise<{ readonly id: string }>;
  /** Activa el segundo factor y devuelve un código TOTP vigente para la prueba. */
  activarSegundoFactor(correo: string, contrasena: string): Promise<string>;
  sesionesGuardadas(): number;
  cerrar(): Promise<void>;
}

export function opcionesIdentidadDesdeEntorno(
  entorno: Readonly<Record<string, string | undefined>> = process.env,
  duracionSesionSegundos: number,
): OpcionesIdentidadBetterAuth {
  const secreto = entorno['BETTER_AUTH_SECRET'];
  if (!secreto) throw new Error('Falta la variable BETTER_AUTH_SECRET');
  const correo = entorno['OBRAVECINA_DEMO_CORREO'];
  const contrasena = entorno['OBRAVECINA_DEMO_CONTRASENA'];
  return {
    secreto,
    duracionSesionSegundos,
    ...(entorno['DATABASE_URL'] ? { urlBase: entorno['DATABASE_URL'] } : {}),
    ...(correo && contrasena ? { demostracion: { correo, contrasena } } : {}),
  };
}

export function crearIdentidadBetterAuth(
  opciones: OpcionesIdentidadBetterAuth,
): IdentidadBetterAuth {
  return new IdentidadBetterAuthLocal(opciones);
}

class IdentidadBetterAuthLocal implements IdentidadBetterAuth {
  readonly #opciones: OpcionesIdentidadBetterAuth;
  readonly #memoria: MemoryDB | undefined;
  readonly #pool: Pool | undefined;
  readonly #auth: {
    handler(request: Request): Promise<Response>;
    readonly $context: Promise<{
      internalAdapter: {
        createUser(
          user: Record<string, unknown>,
          source: Record<string, unknown>,
        ): Promise<{ id: string }>;
        linkAccount(account: Record<string, unknown>): Promise<unknown>;
        updateUser(id: string, data: Record<string, unknown>): Promise<unknown>;
        deleteUserSessions(id: string): Promise<unknown>;
      };
      password: { hash(value: string): Promise<string> };
    }>;
  };
  readonly #ahora: () => Date;

  constructor(opciones: OpcionesIdentidadBetterAuth) {
    this.#opciones = opciones;
    this.#ahora = opciones.ahora ?? (() => new Date());
    if (opciones.urlBase) {
      this.#pool = new Pool({
        connectionString: opciones.urlBase,
        options: '-c search_path=identidad',
      });
    } else {
      this.#memoria = opciones.memoria ?? {
        user: [],
        session: [],
        account: [],
        verification: [],
        twoFactor: [],
      };
    }
    const duracion = Math.min(opciones.duracionSesionSegundos, sesionDocker.expiresIn);
    this.#auth = betterAuth({
      baseURL: BASE,
      basePath: RUTA,
      secret: opciones.secreto,
      trustedOrigins: [BASE],
      database: this.#pool ?? memoryAdapter(this.#memoria ?? {}),
      emailAndPassword: {
        enabled: true,
        disableSignUp: true,
        minPasswordLength: 12,
      },
      user: {
        additionalFields: {
          demostracion: { type: 'boolean', defaultValue: false, input: false },
          deBaja: { type: 'boolean', defaultValue: false, input: false },
        },
      },
      // Usa la misma lectura de reloj en las dos fechas de la fila, incluso
      // cuando el SDK toma muestras a ambos lados de un cambio de milisegundo.
      databaseHooks: {
        session: {
          create: {
            before: async (sesion) => ({
              data: {
                ...sesion,
                expiresAt: new Date(sesion.createdAt.getTime() + duracion * 1000),
              },
            }),
          },
        },
      },
      session: {
        expiresIn: duracion,
        updateAge: sesionDocker.updateAge,
        disableSessionRefresh: true,
      },
      plugins: [
        twoFactor({
          backupCodeOptions: {
            // Better Auth compara y consume el valor almacenado. Comparamos resúmenes
            // y conservamos los restantes al volver a guardar la lista tras cada uso.
            storeBackupCodes: {
              encrypt: async (json) =>
                JSON.stringify(
                  (JSON.parse(json) as string[]).map((c) =>
                    c.startsWith('h:') ? c : this.#hash(c),
                  ),
                ),
              decrypt: async (json) => json,
            },
          },
        }),
        admin(),
      ],
    });
  }

  async crearCuenta(datos: {
    readonly correo: string;
    readonly nombre: string;
    readonly contrasena: string;
    readonly demostracion?: boolean;
  }): Promise<{ readonly id: string }> {
    const ctx = await this.#auth.$context;
    const usuario = await ctx.internalAdapter.createUser(
      {
        email: datos.correo.toLowerCase(),
        name: datos.nombre,
        emailVerified: true,
        demostracion: datos.demostracion === true,
        deBaja: false,
      },
      { method: 'email-password' },
    );
    await ctx.internalAdapter.linkAccount({
      userId: usuario.id,
      providerId: 'credential',
      accountId: usuario.id,
      password: await ctx.password.hash(datos.contrasena),
    });
    return { id: usuario.id };
  }

  async activarSegundoFactor(correo: string, contrasena: string): Promise<string> {
    const inicio = await this.#pedir('POST', '/sign-in/email', {
      email: correo,
      password: contrasena,
    });
    const cookie = cookieDe(inicio);
    const habilitado = await this.#pedir(
      'POST',
      '/two-factor/enable',
      { password: contrasena },
      cookie,
    );
    const cuerpo = (await habilitado.json()) as { totpURI?: string };
    const secreto = cuerpo.totpURI ? new URL(cuerpo.totpURI).searchParams.get('secret') : null;
    if (!secreto) throw new Error('No se pudo activar el segundo factor');
    const codigo = await codigoTotp(secreto);
    const verificado = await this.#pedir(
      'POST',
      '/two-factor/verify-totp',
      { code: codigo },
      cookie,
    );
    if (!verificado.ok) throw new Error('El código del segundo factor no se verificó');
    return codigoTotp(secreto);
  }

  sesionesGuardadas(): number {
    return this.#memoria?.['session']?.length ?? 0;
  }

  async cerrar(): Promise<void> {
    await this.#pool?.end();
  }

  async sesion(cabeceras: CabecerasPedido): Promise<SesionFuncionario | null> {
    const cookie = cabeceras.get('cookie');
    if (!cookie) return null;
    const respuesta = await this.#pedir('GET', '/get-session', undefined, cookie);
    if (!respuesta.ok) return null;
    const cuerpo = (await respuesta.json()) as SesionBetterAuth | null;
    return this.#desdeCuerpo(cuerpo);
  }

  async iniciarSesion(
    correo: string,
    contrasena: string,
    codigo?: string,
    origen?: OrigenSesion,
    recuperacion?: string,
  ): Promise<ResultadoInicioSesion> {
    const respuesta = await this.#pedir(
      'POST',
      '/sign-in/email',
      {
        email: correo,
        password: contrasena,
      },
      undefined,
      origen,
    );
    const cuerpo = (await respuesta.json()) as {
      twoFactorRedirect?: boolean;
      user?: UsuarioBetterAuth;
    };
    if (!respuesta.ok) return { tipo: 'rechazado' };
    if (cuerpo.user?.deBaja) {
      await this.#pedir('POST', '/sign-out', {}, cookieDe(respuesta));
      return { tipo: 'rechazado' };
    }
    if (cuerpo.twoFactorRedirect) {
      const pendiente = cookieDe(respuesta);
      if (codigo === undefined && recuperacion === undefined)
        return { tipo: 'segundo_factor', cookie: pendiente };
      const verificado = await this.#pedir(
        'POST',
        recuperacion === undefined ? '/two-factor/verify-totp' : '/two-factor/verify-backup-code',
        { code: recuperacion === undefined ? codigo : this.#hash(recuperacion) },
        pendiente,
        origen,
      );
      if (!verificado.ok) return { tipo: 'rechazado' };
      return this.#resultadoSesion(verificado);
    }
    return this.#resultadoSesion(respuesta);
  }

  #hash(codigo: string) {
    return (
      'h:' +
      createHmac('sha256', this.#opciones.secreto)
        .update('recuperacion:' + codigo)
        .digest('hex')
    );
  }

  async configurarFactor(
    cookie: string,
    contrasena: string,
    codigo: string | undefined,
    origen: OrigenSesion,
  ): Promise<AltaFactor> {
    if (!codigo) {
      const alta = await this.#pedir(
        'POST',
        '/two-factor/enable',
        { password: contrasena, issuer: 'ObraVecina' },
        cookie,
        origen,
      );
      if (!alta.ok) return { tipo: 'rechazado' };
      const { totpURI } = (await alta.json()) as { totpURI: string };
      const secreto = new URL(totpURI).searchParams.get('secret');
      return secreto ? { tipo: 'configurar', secreto } : { tipo: 'rechazado' };
    }
    const verificada = await this.#pedir(
      'POST',
      '/two-factor/verify-totp',
      { code: codigo },
      cookie,
      origen,
    );
    if (!verificada.ok) return { tipo: 'rechazado' };
    const resultado = await this.#resultadoSesion(verificada);
    if (resultado.tipo !== 'sesion') return { tipo: 'rechazado' };
    const nuevos = await this.#pedir(
      'POST',
      '/two-factor/generate-backup-codes',
      { password: contrasena },
      resultado.cookie,
    );
    if (!nuevos.ok) {
      await this.cerrarSesion(new Headers({ cookie: resultado.cookie }));
      return { tipo: 'rechazado' };
    }
    const { backupCodes } = (await nuevos.json()) as { backupCodes: string[] };
    return { ...resultado, codigos: backupCodes };
  }

  async cerrarSesion(cabeceras: CabecerasPedido): Promise<void> {
    const cookie = cabeceras.get('cookie');
    if (!cookie) return;
    await this.#pedir('POST', '/sign-out', {}, cookie);
  }

  async purgarSesionesVencidas(ahora: Date, caducada?: SesionCaducada): Promise<number> {
    if (this.#memoria) {
      const filas = this.#memoria['session'] ?? [];
      const vigentes = [];
      for (const fila of filas) {
        const vence = fechaDe(fila['expiresAt']);
        const inicio = fechaDe(fila['createdAt']);
        if (
          vence &&
          vence > ahora &&
          !(inicio && inicio <= ahora && (await caducada?.(String(fila['userId']), inicio)))
        )
          vigentes.push(fila);
      }
      this.#memoria['session'] = vigentes;
      return filas.length - vigentes.length;
    }
    if (!this.#pool) return 0;
    const vencidas = await this.#pool.query(
      'delete from identidad."session" where "expiresAt" <= $1',
      [ahora],
    );
    let total = vencidas.rowCount ?? 0;
    if (caducada) {
      const { rows } = await this.#pool.query<{ id: string; userId: string; createdAt: Date }>(
        'select id, "userId", "createdAt" from identidad."session" where "createdAt" <= $1',
        [ahora],
      );
      const ids: string[] = [];
      for (const fila of rows) {
        if (await caducada(fila.userId, fila.createdAt)) ids.push(fila.id);
      }
      if (ids.length) {
        const inactivas = await this.#pool.query(
          'delete from identidad."session" where id = any($1::text[])',
          [ids],
        );
        total += inactivas.rowCount ?? 0;
      }
    }
    return total;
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
    const contrasena = datos.contrasenaTemporal ?? randomBytes(24).toString('base64url');
    const creada = await this.crearCuenta({
      correo: datos.correo,
      nombre: datos.nombre,
      contrasena,
    });
    return { id: creada.id, correo: datos.correo.toLowerCase() };
  }

  async reiniciarSegundoFactor(funcionarioId: string): Promise<void> {
    const ctx = await this.#auth.$context;
    await ctx.internalAdapter.updateUser(funcionarioId, { twoFactorEnabled: false });
    await ctx.internalAdapter.deleteUserSessions(funcionarioId);
    if (this.#memoria) {
      this.#memoria['twoFactor'] = (this.#memoria['twoFactor'] ?? []).filter(
        (fila) => (fila as { userId?: string }).userId !== funcionarioId,
      );
    } else if (this.#pool) {
      await this.#pool.query('delete from identidad."twoFactor" where "userId" = $1', [
        funcionarioId,
      ]);
    }
  }

  async darDeBaja(funcionarioId: string): Promise<void> {
    const ctx = await this.#auth.$context;
    await ctx.internalAdapter.updateUser(funcionarioId, { deBaja: true });
    await ctx.internalAdapter.deleteUserSessions(funcionarioId);
  }

  async #resultadoSesion(respuesta: Response): Promise<ResultadoInicioSesion> {
    const cookie = cookieDe(respuesta);
    const leida = await this.sesion({ get: (n) => (n.toLowerCase() === 'cookie' ? cookie : null) });
    if (!leida) return { tipo: 'rechazado' };
    return { tipo: 'sesion', sesion: leida, cookie };
  }

  #desdeCuerpo(cuerpo: SesionBetterAuth | null): SesionFuncionario | null {
    if (!cuerpo?.session || !cuerpo.user) return null;
    if (cuerpo.user.deBaja) return null;
    const inicio = fechaDe(cuerpo.session.createdAt);
    const venceEn = fechaDe(cuerpo.session.expiresAt);
    if (!inicio || !venceEn) return null;
    if (venceEn.getTime() <= this.#ahora().getTime()) return null;
    const demostracion = cuerpo.user.demostracion === true;
    return {
      funcionarioId: cuerpo.user.id,
      segundoFactor: demostracion ? false : cuerpo.user.twoFactorEnabled === true,
      demostracion,
      inicio,
      venceEn,
    };
  }

  async #pedir(
    metodo: string,
    ruta: string,
    cuerpo?: unknown,
    cookie?: string,
    origen?: OrigenSesion,
  ): Promise<Response> {
    const cabeceras = new Headers({
      origin: BASE,
      referer: `${BASE}/`,
    });
    if (cuerpo !== undefined) cabeceras.set('content-type', 'application/json');
    if (cookie) cabeceras.set('cookie', cookie);
    if (origen?.ip) cabeceras.set('x-forwarded-for', origen.ip);
    if (origen?.navegador) cabeceras.set('user-agent', origen.navegador);
    return this.#auth.handler(
      new Request(`${BASE}${RUTA}${ruta}`, {
        method: metodo,
        headers: cabeceras,
        ...(cuerpo !== undefined ? { body: JSON.stringify(cuerpo) } : {}),
      }),
    );
  }
}

interface UsuarioBetterAuth {
  readonly id: string;
  readonly twoFactorEnabled?: boolean;
  readonly demostracion?: boolean;
  readonly deBaja?: boolean;
}

interface SesionBetterAuth {
  readonly session?: { readonly createdAt?: unknown; readonly expiresAt?: unknown };
  readonly user?: UsuarioBetterAuth;
}

function cookieDe(respuesta: Response): string {
  const partes = respuesta.headers.getSetCookie?.() ?? [];
  return partes
    .map((linea) => linea.split(';', 1)[0]?.trim() ?? '')
    .filter((par) => par.includes('='))
    .join('; ');
}

function fechaDe(valor: unknown): Date | undefined {
  if (valor instanceof Date) return valor;
  if (typeof valor === 'string' || typeof valor === 'number') {
    const fecha = new Date(valor);
    if (!Number.isNaN(fecha.getTime())) return fecha;
  }
  return undefined;
}

/** Código TOTP de 6 dígitos, paso de 30 s. Solo lo usan las pruebas de este adaptador. */
async function codigoTotp(secretoBase32: string): Promise<string> {
  const cruda = base32(secretoBase32);
  const clave = new Uint8Array(new ArrayBuffer(cruda.length));
  clave.set(cruda);
  const paso = Math.floor(Date.now() / 1000 / 30);
  const mensaje = new ArrayBuffer(8);
  new DataView(mensaje).setUint32(4, paso);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    clave,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const firma = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, mensaje));
  const offset = byteEn(firma, firma.length - 1) & 0x0f;
  const bin =
    ((byteEn(firma, offset) & 0x7f) << 24) |
    ((byteEn(firma, offset + 1) & 0xff) << 16) |
    ((byteEn(firma, offset + 2) & 0xff) << 8) |
    (byteEn(firma, offset + 3) & 0xff);
  return String(bin % 1_000_000).padStart(6, '0');
}

function byteEn(bytes: Uint8Array, indice: number): number {
  const valor = bytes[indice];
  if (valor === undefined) throw new Error('Firma TOTP incompleta');
  return valor;
}

function base32(texto: string): Uint8Array {
  const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const limpio = texto.replace(/=+$/g, '').toUpperCase();
  let bits = 0;
  let valor = 0;
  const salida: number[] = [];
  for (const caracter of limpio) {
    const indice = alfabeto.indexOf(caracter);
    if (indice < 0) continue;
    valor = (valor << 5) | indice;
    bits += 5;
    if (bits >= 8) {
      salida.push((valor >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Uint8Array.from(salida);
}

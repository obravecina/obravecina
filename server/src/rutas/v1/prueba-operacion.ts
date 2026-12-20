import { Hono } from 'hono';
import {
  AlmacenFotosEnMemoria,
  IdentidadEnMemoria,
  MemoriaOperacion,
  RepositorioReducidasEnMemoria,
} from '@obravecina/adapters-local';
import type { IdentidadFuncionarios, Reloj } from '@obravecina/ports';
import { crearRutasOperacion } from './operacion.js';

/** Doble de prueba del panel de la instalación (009): identidad y repositorio en memoria. */
export const AHORA = new Date('2026-12-15T15:00:00Z');
export const CODIGO = '123456';
export const COOKIE_OPERACION = 'ov_operacion';

interface Cuenta {
  readonly id: string;
  readonly correo: string;
  readonly nombre: string;
  readonly contrasena: string;
}

export function crearEntorno() {
  const reloj: Reloj = { ahora: () => new Date(AHORA) };
  const operacion = new MemoriaOperacion({
    almacen: new AlmacenFotosEnMemoria(),
    reducidas: new RepositorioReducidasEnMemoria(),
  });
  const base = new IdentidadEnMemoria({
    ahora: () => new Date(AHORA),
    duracionSesionSegundos: 3600,
  });
  const cuentas = new Map<string, Cuenta>();
  /** Si no es `undefined`, `invitar` devuelve ese id (un correo que ya existe como funcionaria). */
  const estado: { idForzado?: string | undefined } = {};

  const identidad: IdentidadFuncionarios = {
    sesion: (c) => base.sesion(c),
    iniciarSesion: (correo, contrasena, codigo) => base.iniciarSesion(correo, contrasena, codigo),
    cerrarSesion: (c) => base.cerrarSesion(c),
    purgarSesionesVencidas: (a, c) => base.purgarSesionesVencidas(a, c),
    entrarComoDemostracion: () => base.entrarComoDemostracion(),
    reiniciarSegundoFactor: (id) => base.reiniciarSegundoFactor(id),
    darDeBaja: (id) => base.darDeBaja(id),
    async invitar(datos) {
      const creada = await base.invitar(datos);
      cuentas.set(creada.id, {
        id: creada.id,
        correo: datos.correo,
        nombre: datos.nombre,
        contrasena: datos.contrasenaTemporal ?? '',
      });
      return estado.idForzado ? { id: estado.idForzado, correo: creada.correo } : creada;
    },
    // Alta del TOTP: sin código entrega el secreto; con el código correcto abre la sesión con factor.
    async configurarFactor(cookie, contrasena, codigo) {
      const sesion = await base.sesion({ get: () => cookie });
      const cuenta = sesion && cuentas.get(sesion.funcionarioId);
      if (!cuenta || cuenta.contrasena !== contrasena) return { tipo: 'rechazado' };
      if (codigo === undefined) return { tipo: 'configurar', secreto: 'SECRETO-DE-PRUEBA' };
      if (codigo !== CODIGO) return { tipo: 'rechazado' };
      await base.cerrarSesion({ get: () => cookie });
      base.registrar({ ...cuenta, codigo: CODIGO });
      const abierta = await base.iniciarSesion(cuenta.correo, contrasena, CODIGO);
      if (abierta.tipo !== 'sesion') return { tipo: 'rechazado' };
      return {
        tipo: 'sesion',
        cookie: abierta.cookie,
        sesion: abierta.sesion,
        codigos: ['aaaa-1111', 'bbbb-2222'],
      };
    },
  };

  const app = new Hono();
  app.route(
    '/v1/operacion',
    crearRutasOperacion({ identidad, operacion, reloj, configuracion: operacion }),
  );

  /** Operador ya activo, con factor, que entra con contraseña y código. */
  async function operadorActivo(id: string, correo: string, nombre = 'Operador') {
    base.registrar({ id, correo, nombre, contrasena: 'secreto-1', codigo: CODIGO });
    cuentas.set(id, { id, correo, nombre, contrasena: 'secreto-1' });
    const alta = await operacion.crearOperador({
      id,
      correo,
      nombre,
      invitadoPor: null,
      creadoEn: AHORA,
    });
    if (alta !== 'ok') throw new Error(alta);
    await operacion.activarOperador(id);
    await operacion.confirmarFactor(id, AHORA);
  }

  async function entrar(correo: string, contrasena = 'secreto-1', codigo: string | null = CODIGO) {
    const r = await app.request('/v1/operacion/sesion', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ correo, contrasena, ...(codigo !== null && { codigo }) }),
    });
    const set = r.headers.get('set-cookie') ?? '';
    const valor = new RegExp(`${COOKIE_OPERACION}=([^;]+)`).exec(set)?.[1];
    return { r, cookie: valor ? `${COOKIE_OPERACION}=${valor}` : undefined, set };
  }

  return { app, operacion, identidad, base, estado, operadorActivo, entrar, cuentas };
}

export function conCookie(cookie: string | undefined, extra: Record<string, string> = {}) {
  return { headers: { ...(cookie && { cookie }), ...extra } };
}

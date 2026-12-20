import { Hono } from 'hono';
import type {
  ActorOperacion,
  IdentidadFuncionarios,
  OperadorPanel,
  OrigenPedido,
  Reloj,
  RepositorioOperacion,
  SesionFuncionario,
} from '@obravecina/ports';
import type { ErrorCampo } from '@obravecina/domain';
import {
  anonimizarEn,
  cabecerasOperacion,
  cookieOperacion,
  sesionOperador,
  type VariablesOperador,
} from '../../middleware/sesion-operador.js';
import { sinRegistroDeCuerpo } from '../../middleware/sin-registro-de-cuerpo.js';
import {
  armarEnlacePrimerIngreso,
  crearClaveTemporal,
  enlaceVigente,
} from '../../operacion/primer-ingreso.js';
import { problema, problemaValidacionApi } from '../../problema.js';

export interface OpcionesOperacion {
  readonly identidad: IdentidadFuncionarios;
  readonly operacion: RepositorioOperacion;
  readonly reloj: Reloj;
  /** IP y navegador del pedido, solo para la fila de sesión del proveedor (nunca se guardan aquí). */
  readonly origen?: OrigenPedido;
  /** Origen público (`https://…`) para armar enlaces absolutos; sin él, el enlace es relativo. */
  readonly origenPublico?: string;
}

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function vistaOperador(o: OperadorPanel) {
  return {
    id: o.id,
    nombre: o.nombre,
    correo: o.correo,
    estado: o.estado,
    factorConfigurado: o.factorConfirmadoEn !== null,
  };
}

function actorDe(operador: OperadorPanel, sesion: SesionFuncionario): ActorOperacion {
  return { id: operador.id, ...(sesion.credencial && { credencial: sesion.credencial }) };
}

/**
 * Rutas del panel de la instalación (`/v1/operacion`, 009 FR-001). Las de entrada (`POST` y
 * `DELETE /sesion`) van antes de `sesionOperador` porque quien entra aún no tiene sesión; todas las
 * demás pasan por él. Aquí no hay ninguna que toque opiniones, comentarios, preguntas, casos ni
 * fotos (FR-002).
 */
export function crearRutasOperacion({
  identidad,
  operacion,
  reloj,
  origen: origenDePedido,
  origenPublico,
}: OpcionesOperacion) {
  const app = new Hono<VariablesOperador>();
  app.use('*', sinRegistroDeCuerpo());
  app.use('*', async (c, siguiente) => {
    c.header('Cache-Control', 'no-store');
    if (c.req.method !== 'GET' && c.req.header('Sec-Fetch-Site') === 'cross-site')
      return problema(c, 403, 'prohibido', 'Forbidden');
    await siguiente();
  });

  // --- Entrada: contraseña, código y, la primera vez, el alta del doble factor (FR-001) ---
  app.post('/sesion', async (c) => {
    const fallo = () => problema(c, 401, 'credenciales_invalidas', 'Unauthorized');
    if (c.req.header('content-type')?.split(';')[0] !== 'application/json') return fallo();
    const cuerpo: unknown = await c.req.json().catch(() => null);
    if (!cuerpo || typeof cuerpo !== 'object') return fallo();
    const { correo, contrasena, codigo } = cuerpo as Record<string, unknown>;
    if (
      typeof correo !== 'string' ||
      !correo.trim() ||
      typeof contrasena !== 'string' ||
      !contrasena ||
      (codigo !== undefined && (typeof codigo !== 'string' || !/^\d{6}$/.test(codigo)))
    )
      return fallo();
    const ip = origenDePedido?.ipCliente({ cabeceras: c.req.raw.headers });
    const navegador = c.req.header('user-agent');
    const origen = { ...(ip && { ip }), ...(navegador && { navegador }) };
    const inicio = await identidad.iniciarSesion(correo.trim(), contrasena, codigo, origen);
    if (inicio.tipo === 'rechazado') return fallo();
    if (inicio.tipo === 'segundo_factor') return c.json({ paso: 'codigo' }, 202);
    let { cookie, sesion } = inicio;
    let codigos: readonly string[] | undefined;
    let entregada = false;
    try {
      const ahora = reloj.ahora();
      const op = await operacion.operador(sesion.funcionarioId);
      if (!op || op.estado === 'de_baja' || sesion.demostracion) return fallo();
      if (op.estado === 'invitado' && !enlaceVigente(op.creadoEn, ahora)) return fallo();
      if (!sesion.segundoFactor) {
        if (!identidad.configurarFactor) return fallo();
        const alta = await identidad.configurarFactor(cookie, contrasena, codigo, origen);
        if (alta.tipo === 'rechazado') return fallo();
        if (alta.tipo === 'configurar')
          return c.json({ paso: 'configurar', secreto: alta.secreto }, 202);
        ({ cookie, sesion, codigos } = alta);
      }
      const segundos = Math.floor((sesion.venceEn.getTime() - ahora.getTime()) / 1000);
      if (
        !cookie ||
        !sesion.segundoFactor ||
        sesion.funcionarioId !== op.id ||
        sesion.demostracion ||
        segundos <= 0 ||
        codigo === undefined
      )
        return fallo();
      const eraInvitado = op.estado === 'invitado';
      if (eraInvitado || op.factorConfirmadoEn === null) {
        // Primero `activo`: la base no admite un invitado con el factor confirmado.
        if (eraInvitado) await operacion.activarOperador(op.id);
        await operacion.confirmarFactor(op.id, ahora);
        if (eraInvitado) {
          await operacion.agregarAuditoriaInstalacion({
            operadorId: op.id,
            operadorNombre: op.nombre,
            accion: 'operador.activado',
            objetivoTipo: 'operador',
            objetivoId: op.id,
            creadaEn: ahora,
            anonimizarEn: anonimizarEn(ahora),
          });
        }
      }
      cookieOperacion(c, cookie, segundos);
      entregada = true;
      return c.json({
        operadorId: op.id,
        nombre: op.nombre,
        venceEn: sesion.venceEn.toISOString(),
        avisos: [],
        ...(codigos && { codigos }),
      });
    } finally {
      if (!entregada) await identidad.cerrarSesion(new Headers({ cookie }));
    }
  });

  app.delete('/sesion', async (c) => {
    await identidad.cerrarSesion(cabecerasOperacion(c));
    cookieOperacion(c, '', 0);
    return c.body(null, 204);
  });

  app.use('*', sesionOperador({ identidad, operacion, reloj }));

  app.get('/sesion', async (c) => {
    const operador = c.get('operador');
    const sesion = c.get('sesion');
    const avisos = await operacion.avisosPendientes(operador.id, actorDe(operador, sesion));
    return c.json({
      operadorId: operador.id,
      nombre: operador.nombre,
      venceEn: sesion.venceEn.toISOString(),
      avisos: avisos.map((a) => ({
        id: a.id,
        operadorNuevo: a.operadorNuevoNombre,
        creadoEn: a.creadoEn.toISOString(),
      })),
    });
  });

  app.post('/avisos/:avisoId/visto', async (c) => {
    const operador = c.get('operador');
    const ok = await operacion.marcarAvisoVisto(
      operador.id,
      c.req.param('avisoId'),
      reloj.ahora(),
      actorDe(operador, c.get('sesion')),
    );
    return ok ? c.body(null, 204) : problema(c, 404, 'no_encontrado', 'Not Found');
  });

  // --- Operadores (FR-023, FR-024) ---
  app.get('/operadores', async (c) =>
    c.json((await operacion.listarOperadores()).map(vistaOperador)),
  );

  app.post('/operadores', async (c) => {
    const actor = c.get('operador');
    const invalido = (errores: ErrorCampo[]) => problemaValidacionApi(c, errores);
    if (c.req.header('content-type')?.split(';')[0] !== 'application/json')
      return problema(c, 422, 'tipo_no_admitido', 'Unprocessable Entity');
    const cuerpo: unknown = await c.req.json().catch(() => null);
    if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo))
      return invalido([{ puntero: '', codigo: 'formato', detalle: '' }]);
    const errores: ErrorCampo[] = [];
    const {
      correo: correoCrudo,
      nombre: nombreCrudo,
      ...resto
    } = cuerpo as Record<string, unknown>;
    for (const extra of Object.keys(resto))
      errores.push({ puntero: `/${extra}`, codigo: 'formato', detalle: '' });
    const correo = typeof correoCrudo === 'string' ? correoCrudo.trim().toLowerCase() : undefined;
    const nombre = typeof nombreCrudo === 'string' ? nombreCrudo.trim() : undefined;
    if (correo === undefined)
      errores.push({ puntero: '/correo', codigo: 'requerido', detalle: '' });
    else if (!CORREO.test(correo) || correo.length > 254)
      errores.push({ puntero: '/correo', codigo: 'formato', detalle: '' });
    if (nombre === undefined)
      errores.push({ puntero: '/nombre', codigo: 'requerido', detalle: '' });
    else if (nombre.length < 1 || nombre.length > 120)
      errores.push({ puntero: '/nombre', codigo: 'fuera_de_rango', detalle: '' });
    if (errores.length > 0 || correo === undefined || nombre === undefined)
      return invalido(errores);

    if ((await operacion.listarOperadores()).some((o) => o.correo.toLowerCase() === correo))
      return problema(c, 409, 'correo_en_uso', 'Conflict');

    const clave = crearClaveTemporal();
    let invitado: { readonly id: string };
    try {
      invitado = await identidad.invitar({ correo, nombre, contrasenaTemporal: clave });
    } catch {
      return problema(c, 409, 'correo_en_uso', 'Conflict');
    }
    const ahora = reloj.ahora();
    const alta = await operacion.crearOperador({
      id: invitado.id,
      correo,
      nombre,
      invitadoPor: actor.id,
      creadoEn: ahora,
    });
    if (alta !== 'ok') {
      // La cuenta recién creada no se queda sin fila (solo si es nueva: nunca la de otra persona).
      if (alta === 'correo_repetido') await identidad.darDeBaja(invitado.id).catch(() => undefined);
      return problema(
        c,
        409,
        alta === 'es_funcionaria' ? 'es_funcionaria' : 'correo_en_uso',
        'Conflict',
      );
    }
    await operacion.avisarAltaOperador(invitado.id, ahora);
    await operacion.agregarAuditoriaInstalacion({
      operadorId: actor.id,
      operadorNombre: actor.nombre,
      accion: 'operador.invitado',
      objetivoTipo: 'operador',
      objetivoId: invitado.id,
      creadaEn: ahora,
      anonimizarEn: anonimizarEn(ahora),
    });
    const creado = await operacion.operador(invitado.id);
    return c.json(
      {
        ...vistaOperador(
          creado ?? {
            ...actor,
            id: invitado.id,
            correo,
            nombre,
            estado: 'invitado',
            factorConfirmadoEn: null,
          },
        ),
        enlacePrimerIngreso: armarEnlacePrimerIngreso(correo, clave, origenPublico),
      },
      201,
    );
  });

  app.delete('/operadores/:operadorId', async (c) => {
    const actor = c.get('operador');
    const id = c.req.param('operadorId');
    const ahora = reloj.ahora();
    const resultado = await operacion.darDeBajaOperador(id, ahora);
    const auditar = (accion: 'operador.baja' | 'operador.baja_rechazada') =>
      operacion.agregarAuditoriaInstalacion({
        operadorId: actor.id,
        operadorNombre: actor.nombre,
        accion,
        objetivoTipo: 'operador',
        objetivoId: id,
        creadaEn: ahora,
        anonimizarEn: anonimizarEn(ahora),
      });
    if (resultado === 'ultimo_operador') {
      await auditar('operador.baja_rechazada');
      return problema(c, 409, 'ultimo_operador', 'Conflict');
    }
    if (resultado !== 'ok') return problema(c, 404, 'no_encontrado', 'Not Found');
    await identidad.darDeBaja(id);
    await auditar('operador.baja');
    return c.body(null, 204);
  });

  return app;
}

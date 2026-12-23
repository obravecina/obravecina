import { Hono } from 'hono';
import type {
  AccionAuditoriaInstalacion,
  ActorOperacion,
  AdministradoraOperacion,
  EntradaAuditoria,
  EntradaAuditoriaInstalacion,
  IdentidadFuncionarios,
  MunicipalidadOperacion,
  OperadorPanel,
  OrigenPedido,
  Reloj,
  RepositorioConfiguracion,
  RepositorioOperacion,
  SesionFuncionario,
} from '@obravecina/ports';
import {
  bboxSugerido,
  validarRutaMapa,
  validarBbox,
  validarBytesMapa,
  puedeReiniciarFactor,
  validarInvitacion,
  validarNuevaMunicipalidad,
  validarReinicio,
  type ErrorCampo,
  type ErrorCampoOperacion,
} from '@obravecina/domain';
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
import { registrarRutasConfiguracionOperacion } from './configuracion.js';

export interface OpcionesOperacion {
  readonly identidad: IdentidadFuncionarios;
  readonly operacion: RepositorioOperacion;
  readonly reloj: Reloj;
  /** IP y navegador del pedido, solo para la fila de sesión del proveedor (nunca se guardan aquí). */
  readonly origen?: OrigenPedido;
  /** Origen público (`https://…`) para armar enlaces absolutos; sin él, el enlace es relativo. */
  readonly origenPublico?: string;
  /** Valores de configuración por nivel (009 US5). Sin él, `/configuracion` no existe. */
  readonly configuracion?: RepositorioConfiguracion;
}

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const POR_PAGINA = 50;
const ACCIONES: ReadonlySet<string> = new Set<AccionAuditoriaInstalacion>([
  'operador.instalado',
  'operador.invitado',
  'operador.activado',
  'operador.baja',
  'operador.baja_rechazada',
  'operador.factor_reiniciado',
  'municipalidad.creada',
  'municipalidad.mapa_vinculado',
  'municipalidad.mapa_desvinculado',
  'municipalidad.marca_rechazada',
  'administradora.invitada',
  'administradora.factor_reiniciado',
  'configuracion.cambiada',
  'configuracion.restablecida',
  'configuracion.ajustada',
  'acceso.rechazado',
]);
/** La auditoría municipal no tiene columna de canal: va en la nota interna con esta forma. */
const PREFIJO_CANAL = 'canal_verificacion=';

function vistaOperador(o: OperadorPanel) {
  return {
    id: o.id,
    nombre: o.nombre,
    correo: o.correo,
    estado: o.estado,
    factorConfigurado: o.factorConfirmadoEn !== null,
  };
}

function vistaMunicipalidad(m: MunicipalidadOperacion) {
  return { id: m.id, nombre: m.nombre, pais: m.pais, demostracion: m.esDemostracion };
}

/** Solo lo que declara `Administradora`: nunca otras columnas de la funcionaria (US3-2). */
function vistaAdministradora(a: AdministradoraOperacion) {
  return { id: a.id, nombre: a.nombre, correo: a.correo, estado: a.estado };
}

function vistaEntradaInstalacion(e: EntradaAuditoriaInstalacion) {
  return {
    id: e.id,
    accion: e.accion,
    personaNombre: e.operadorNombre,
    objetivoTipo: e.objetivoTipo,
    objetivoId: e.objetivoId,
    motivo: e.motivo ?? null,
    canalVerificacion: e.canalVerificacion ?? null,
    detalle: e.detalle,
    creadaEn: e.creadaEn.toISOString(),
  };
}

function vistaEntradaMunicipal(e: EntradaAuditoria) {
  const canal = e.notaInterna?.startsWith(PREFIJO_CANAL)
    ? e.notaInterna.slice(PREFIJO_CANAL.length)
    : null;
  return {
    id: e.id,
    accion: e.accion,
    personaNombre: e.personaNombre,
    objetivoTipo: e.elementoTipo,
    objetivoId: e.elementoId,
    motivo: e.motivo,
    canalVerificacion: canal,
    detalle: {},
    creadaEn: e.creadaEn.toISOString(),
  };
}

/** Errores del dominio (`campo` + `motivo`) como errores de campo de la API (RFC 9457). */
function erroresDeDominio(
  errores: readonly ErrorCampoOperacion[],
  cuerpo: Record<string, unknown>,
): ErrorCampo[] {
  return errores.map((e) => ({
    puntero: `/${e.campo}`,
    codigo: !(e.campo in cuerpo)
      ? 'requerido'
      : e.motivo === 'longitud'
        ? 'fuera_de_rango'
        : 'formato',
    detalle: '',
  }));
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
  configuracion,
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
  if (configuracion) registrarRutasConfiguracionOperacion(app, { operacion, configuracion, reloj });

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

  // --- Municipalidades (FR-003, FR-006) ---
  /** Cuerpo JSON de un objeto sin propiedades de más, o los errores para un 422. */
  async function leerCuerpo(
    c: { req: { header(nombre: string): string | undefined; json(): Promise<unknown> } },
    permitidas: readonly string[],
  ): Promise<{ cuerpo: Record<string, unknown>; errores: ErrorCampo[] } | 'tipo'> {
    if (c.req.header('content-type')?.split(';')[0] !== 'application/json') return 'tipo';
    const crudo: unknown = await c.req.json().catch(() => null);
    if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo))
      return { cuerpo: {}, errores: [{ puntero: '', codigo: 'formato', detalle: '' }] };
    const cuerpo = crudo as Record<string, unknown>;
    const errores = Object.keys(cuerpo)
      .filter((k) => !permitidas.includes(k))
      .map((k): ErrorCampo => ({ puntero: `/${k}`, codigo: 'formato', detalle: '' }));
    return { cuerpo, errores };
  }

  app.get('/municipalidades', async (c) =>
    c.json((await operacion.listarMunicipalidades()).map(vistaMunicipalidad)),
  );

  app.post('/municipalidades', async (c) => {
    const actor = c.get('operador');
    const leido = await leerCuerpo(c, ['nombre', 'pais', 'demostracion']);
    if (leido === 'tipo') return problema(c, 422, 'tipo_no_admitido', 'Unprocessable Entity');
    const { cuerpo, errores } = leido;
    const valido = validarNuevaMunicipalidad({
      nombre: cuerpo.nombre,
      pais: cuerpo.pais,
      demostracion: cuerpo.demostracion,
    });
    if (!valido.ok) errores.push(...erroresDeDominio(valido.errores, cuerpo));
    if (errores.length > 0 || !valido.ok) return problemaValidacionApi(c, errores);
    const resultado = await operacion.crearMunicipalidad(
      valido.valor,
      { id: actor.id, nombre: actor.nombre },
      reloj.ahora(),
    );
    if (resultado.tipo === 'demostracion_existente')
      return problema(c, 409, 'demostracion_existente', 'Conflict');
    if (resultado.tipo === 'pais_desconocido')
      return problemaValidacionApi(c, [{ puntero: '/pais', codigo: 'formato', detalle: '' }]);
    return c.json(vistaMunicipalidad(resultado.municipalidad), 201);
  });

  app.get('/municipalidades/:municipalidadId', async (c) => {
    const id = c.req.param('municipalidadId');
    const ficha = UUID.test(id)
      ? await operacion.fichaMunicipalidad(id, actorDe(c.get('operador'), c.get('sesion')))
      : undefined;
    if (!ficha) return problema(c, 404, 'no_encontrado', 'Not Found');
    return c.json({
      ...vistaMunicipalidad(ficha),
      administradoras: ficha.administradoras.map(vistaAdministradora),
    });
  });

  const rutaMapa = '/municipalidades/:municipalidadId/mapa';
  async function auditarMapa(
    actor: OperadorPanel,
    id: string,
    accion: 'municipalidad.mapa_vinculado' | 'municipalidad.mapa_desvinculado',
  ) {
    const ahora = reloj.ahora();
    const fin = anonimizarEn(ahora);
    await operacion.agregarAuditoriaInstalacion({
      operadorId: actor.id,
      operadorNombre: actor.nombre,
      accion,
      municipalidadId: id,
      objetivoTipo: 'municipalidad',
      objetivoId: id,
      creadaEn: ahora,
      anonimizarEn: fin,
    });
    await operacion.auditarMunicipal({
      municipalidad_id: id,
      persona_id: actor.id,
      persona_nombre: actor.nombre,
      accion,
      elemento_tipo: 'municipalidad',
      elemento_id: id,
      creada_en: ahora.toISOString(),
      anonimizar_en: fin.toISOString(),
    });
  }

  app.get(rutaMapa, async (c) => {
    const id = c.req.param('municipalidadId');
    const estado = UUID.test(id) ? await operacion.mapaMunicipalidad(id) : undefined;
    if (!estado) return problema(c, 404, 'no_encontrado', 'Not Found');
    return c.json({ ...estado, bboxSugerido: bboxSugerido(await operacion.areasDeObras(id)) });
  });

  app.put(rutaMapa, async (c) => {
    const id = c.req.param('municipalidadId');
    if (!UUID.test(id)) return problema(c, 404, 'no_encontrado', 'Not Found');
    const leido = await leerCuerpo(c, ['pmtilesUrl', 'bbox', 'bytes']);
    if (leido === 'tipo') return problema(c, 422, 'tipo_no_admitido', 'Unprocessable Entity');
    const {
      cuerpo: { pmtilesUrl, bbox, bytes },
      errores,
    } = leido;
    const rutaValida = validarRutaMapa(pmtilesUrl);
    const limitesValidos = validarBbox(bbox);
    const tamanoValido = validarBytesMapa(bytes);
    if (!rutaValida) errores.push({ puntero: '/pmtilesUrl', codigo: 'formato', detalle: '' });
    if (!limitesValidos) errores.push({ puntero: '/bbox', codigo: 'fuera_de_rango', detalle: '' });
    if (!tamanoValido) errores.push({ puntero: '/bytes', codigo: 'fuera_de_rango', detalle: '' });
    if (!rutaValida || !limitesValidos || !tamanoValido || errores.length)
      return problemaValidacionApi(c, errores);
    const mapa = await operacion.vincularMapa(id, { pmtilesUrl, bbox, bytes });
    if (!mapa) return problema(c, 404, 'no_encontrado', 'Not Found');
    await auditarMapa(c.get('operador'), id, 'municipalidad.mapa_vinculado');
    return c.json(mapa);
  });

  app.delete(rutaMapa, async (c) => {
    const id = c.req.param('municipalidadId');
    if (!UUID.test(id) || !(await operacion.quitarMapa(id)))
      return problema(c, 404, 'no_encontrado', 'Not Found');
    await auditarMapa(c.get('operador'), id, 'municipalidad.mapa_desvinculado');
    return c.body(null, 204);
  });

  // La marca de demostración no cambia nunca: se rechaza siempre y el rechazo se audita en un
  // pedido aparte, porque la excepción de la base deshace la transacción (US2-5, D-136).
  app.patch('/municipalidades/:municipalidadId', async (c) => {
    const actor = c.get('operador');
    const id = c.req.param('municipalidadId');
    const existe = UUID.test(id) && (await operacion.fichaMunicipalidad(id)) !== undefined;
    if (!existe) return problema(c, 404, 'no_encontrado', 'Not Found');
    const cuerpo: unknown = await c.req.json().catch(() => null);
    const pedida =
      cuerpo && typeof cuerpo === 'object' && 'demostracion' in cuerpo
        ? (cuerpo as { demostracion: unknown }).demostracion
        : undefined;
    if (typeof pedida === 'boolean') await operacion.cambiarMarcaDemostracion(id, pedida);
    const ahora = reloj.ahora();
    await operacion.agregarAuditoriaInstalacion({
      operadorId: actor.id,
      operadorNombre: actor.nombre,
      accion: 'municipalidad.marca_rechazada',
      municipalidadId: id,
      objetivoTipo: 'municipalidad',
      objetivoId: id,
      creadaEn: ahora,
      anonimizarEn: anonimizarEn(ahora),
    });
    await operacion.auditarMunicipal({
      municipalidad_id: id,
      persona_id: actor.id,
      persona_nombre: actor.nombre,
      accion: 'municipalidad.marca_rechazada',
      elemento_tipo: 'municipalidad',
      elemento_id: id,
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn(ahora).toISOString(),
    });
    return problema(c, 409, 'marca_demostracion_fija', 'Conflict');
  });

  app.post('/municipalidades/:municipalidadId/administradoras', async (c) => {
    const actor = c.get('operador');
    const municipalidadId = c.req.param('municipalidadId');
    if (!UUID.test(municipalidadId) || !(await operacion.fichaMunicipalidad(municipalidadId)))
      return problema(c, 404, 'no_encontrado', 'Not Found');
    const leido = await leerCuerpo(c, ['correo', 'nombre']);
    if (leido === 'tipo') return problema(c, 422, 'tipo_no_admitido', 'Unprocessable Entity');
    const { cuerpo, errores } = leido;
    const valido = validarInvitacion({ correo: cuerpo.correo, nombre: cuerpo.nombre });
    if (!valido.ok) errores.push(...erroresDeDominio(valido.errores, cuerpo));
    if (errores.length > 0 || !valido.ok) return problemaValidacionApi(c, errores);
    const { correo, nombre } = valido.valor;

    // Se comprueba antes de crear la cuenta, para no dejar cuentas sin fila.
    if ((await operacion.listarOperadores()).some((o) => o.correo.toLowerCase() === correo))
      return problema(c, 409, 'correo_de_operador', 'Conflict');
    if ((await operacion.contarAdministradorasActivas(municipalidadId)) > 0)
      return problema(c, 409, 'ya_tiene_administradora', 'Conflict');

    let invitada: { readonly id: string };
    try {
      invitada = await identidad.invitar({ correo, nombre });
    } catch {
      return problema(c, 409, 'correo_en_uso', 'Conflict');
    }
    const ahora = reloj.ahora();
    const alta = await operacion.crearPrimeraAdministradora(
      municipalidadId,
      { id: invitada.id, correo, nombre },
      actor.id,
      ahora,
    );
    if (alta !== 'ok') {
      await identidad.darDeBaja(invitada.id).catch(() => undefined);
      if (alta === 'municipalidad_no_encontrada')
        return problema(c, 404, 'no_encontrado', 'Not Found');
      return problema(
        c,
        409,
        alta === 'correo_de_operador' ? 'correo_de_operador' : 'ya_tiene_administradora',
        'Conflict',
      );
    }
    await operacion.agregarAuditoriaInstalacion({
      operadorId: actor.id,
      operadorNombre: actor.nombre,
      accion: 'administradora.invitada',
      municipalidadId,
      objetivoTipo: 'funcionario',
      objetivoId: invitada.id,
      creadaEn: ahora,
      anonimizarEn: anonimizarEn(ahora),
    });
    await operacion.auditarMunicipal({
      municipalidad_id: municipalidadId,
      persona_id: actor.id,
      persona_nombre: actor.nombre,
      accion: 'administradora.invitada',
      elemento_tipo: 'funcionario',
      elemento_id: invitada.id,
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn(ahora).toISOString(),
    });
    return c.json(
      vistaAdministradora({
        id: invitada.id,
        municipalidadId,
        nombre,
        correo,
        estado: 'invitado',
      }),
      201,
    );
  });

  // Reinicio del doble factor de la única administradora activa (FR-004, D-137). Nunca envía un
  // enlace: la persona se verifica por un canal fuera del sistema y configura el factor al entrar.
  app.post(
    '/municipalidades/:municipalidadId/administradoras/:funcionarioId/reinicio-factor',
    async (c) => {
      const actor = c.get('operador');
      const municipalidadId = c.req.param('municipalidadId');
      const funcionarioId = c.req.param('funcionarioId');
      const leido = await leerCuerpo(c, ['motivo', 'canal']);
      if (leido === 'tipo') return problema(c, 422, 'tipo_no_admitido', 'Unprocessable Entity');
      const { cuerpo, errores } = leido;
      const valido = validarReinicio({ motivo: cuerpo.motivo, canal: cuerpo.canal });
      if (!valido.ok) errores.push(...erroresDeDominio(valido.errores, cuerpo));
      if (errores.length > 0 || !valido.ok) return problemaValidacionApi(c, errores);

      const ficha = UUID.test(municipalidadId)
        ? await operacion.fichaMunicipalidad(municipalidadId)
        : undefined;
      const objetivo = ficha?.administradoras.find((a) => a.id === funcionarioId);
      if (!ficha || objetivo?.estado !== 'activo')
        return problema(c, 404, 'no_encontrado', 'Not Found');
      const regla = puedeReiniciarFactor(await operacion.contarAdministradorasActivas(ficha.id));
      if (!regla.ok)
        return regla.motivo === 'otra_administradora'
          ? problema(c, 409, 'otra_administradora', 'Conflict')
          : problema(c, 404, 'no_encontrado', 'Not Found');

      const { motivo, canal } = valido.valor;
      await identidad.reiniciarSegundoFactor(objetivo.id);
      const ahora = reloj.ahora();
      await operacion.agregarAuditoriaInstalacion({
        operadorId: actor.id,
        operadorNombre: actor.nombre,
        accion: 'administradora.factor_reiniciado',
        municipalidadId: ficha.id,
        objetivoTipo: 'funcionario',
        objetivoId: objetivo.id,
        motivo,
        canalVerificacion: canal,
        creadaEn: ahora,
        anonimizarEn: anonimizarEn(ahora),
      });
      await operacion.auditarMunicipal({
        municipalidad_id: ficha.id,
        persona_id: actor.id,
        persona_nombre: actor.nombre,
        accion: 'administradora.factor_reiniciado',
        elemento_tipo: 'funcionario',
        elemento_id: objetivo.id,
        motivo,
        nota_interna: `${PREFIJO_CANAL}${canal}`,
        creada_en: ahora.toISOString(),
        anonimizar_en: anonimizarEn(ahora).toISOString(),
      });
      return c.body(null, 204);
    },
  );

  // --- Auditoría (FR-006): del propio operador en una municipalidad, y la de la instalación ---
  const cursorNumerico = (valor: string | undefined): number | null | undefined => {
    if (valor === undefined || valor === '') return null;
    return /^\d{1,9}$/.test(valor) ? Number(valor) : undefined;
  };

  app.get('/municipalidades/:municipalidadId/auditoria', async (c) => {
    const operador = c.get('operador');
    const id = c.req.param('municipalidadId');
    const desde = cursorNumerico(c.req.query('cursor'));
    if (desde === undefined)
      return problemaValidacionApi(c, [{ puntero: '/cursor', codigo: 'formato', detalle: '' }]);
    if (!UUID.test(id) || !(await operacion.fichaMunicipalidad(id)))
      return problema(c, 404, 'no_encontrado', 'Not Found');
    const propias = await operacion.auditoriaMunicipalPropia(
      operador.id,
      id,
      actorDe(operador, c.get('sesion')),
    );
    // Filtro explícito además del de la base: aquí solo salen las acciones del propio operador.
    const orden = propias
      .filter((e) => e.personaId === operador.id)
      .sort((a, b) => b.creadaEn.getTime() - a.creadaEn.getTime());
    const inicio = desde ?? 0;
    const pagina = orden.slice(inicio, inicio + POR_PAGINA);
    return c.json({
      entradas: pagina.map(vistaEntradaMunicipal),
      siguiente: inicio + POR_PAGINA < orden.length ? String(inicio + POR_PAGINA) : null,
    });
  });

  app.get('/auditoria', async (c) => {
    const operador = c.get('operador');
    const accion = c.req.query('accion');
    const cursor = c.req.query('cursor');
    const errores: ErrorCampo[] = [];
    if (accion !== undefined && (accion.length > 80 || !ACCIONES.has(accion)))
      errores.push({ puntero: '/accion', codigo: 'formato', detalle: '' });
    if (cursorNumerico(cursor) === undefined)
      errores.push({ puntero: '/cursor', codigo: 'formato', detalle: '' });
    if (errores.length > 0) return problemaValidacionApi(c, errores);
    const pagina = await operacion.paginaAuditoriaInstalacion(
      accion ? { accion: accion as AccionAuditoriaInstalacion } : {},
      cursor ? cursor : null,
      POR_PAGINA,
      actorDe(operador, c.get('sesion')),
    );
    return c.json({
      entradas: pagina.entradas.map(vistaEntradaInstalacion),
      siguiente: pagina.siguiente,
    });
  });

  return app;
}

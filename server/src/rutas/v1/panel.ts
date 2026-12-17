import { Hono } from 'hono';
import { esRolPanel, numeroVigente, puedeAdministrar } from '@obravecina/domain';
import type {
  IdentidadFuncionarios,
  OrigenPedido,
  PerfilPanel,
  Reloj,
  RepositorioPanel,
  SesionFuncionario,
} from '@obravecina/ports';
import {
  cabecerasPanel,
  cookiePanel,
  exigirSegundoFactor,
  vencePanel,
  type VariablesPanel,
} from '../../middleware/segundo-factor.js';
import { sinRegistroDeCuerpo } from '../../middleware/sin-registro-de-cuerpo.js';
import { problema } from '../../problema.js';

export interface OpcionesPanel {
  readonly datos: RepositorioPanel;
  readonly identidad: IdentidadFuncionarios;
  readonly reloj: Reloj;
  readonly origen?: OrigenPedido;
}

function publica(p: PerfilPanel, s: SesionFuncionario, ahora: Date) {
  const vence = Math.min(s.venceEn.getTime(), vencePanel(p, s.inicio));
  const minutos = numeroVigente('panel.sesion_inactividad_min', {
    municipalidad: p.inactividadMin,
  });
  return {
    funcionarioId: p.id,
    municipalidadId: p.municipalidadId,
    rol: p.rol,
    demostracion: s.demostracion,
    funcionarioPrueba: p.funcionarioPrueba,
    venceEn: new Date(vence).toISOString(),
    inactivaEn: new Date(Math.min(vence, ahora.getTime() + minutos * 60000)).toISOString(),
  };
}

export function crearRutasPanel(opciones: OpcionesPanel) {
  const { identidad, datos, reloj } = opciones;
  const app = new Hono<VariablesPanel>();
  app.use('*', sinRegistroDeCuerpo());
  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    if (c.req.method !== 'GET' && c.req.header('Sec-Fetch-Site') === 'cross-site')
      return problema(c, 403, 'prohibido', 'Forbidden');
    await next();
  });

  app.post('/sesion', async (c) => {
    const fallo = () => problema(c, 401, 'credenciales_invalidas', 'Unauthorized');
    if (c.req.header('content-type')?.split(';')[0] !== 'application/json') return fallo();
    const cuerpo: unknown = await c.req.json().catch(() => null);
    if (!cuerpo || typeof cuerpo !== 'object') return fallo();
    const { correo, contrasena, codigo, recuperacion } = cuerpo as Record<string, unknown>;
    if (
      typeof correo !== 'string' ||
      !correo.trim() ||
      typeof contrasena !== 'string' ||
      !contrasena ||
      (codigo !== undefined && (typeof codigo !== 'string' || !/^\d{6}$/.test(codigo))) ||
      (recuperacion !== undefined &&
        (codigo !== undefined || typeof recuperacion !== 'string' || !recuperacion))
    )
      return fallo();
    const ip = opciones.origen?.ipCliente({ cabeceras: c.req.raw.headers });
    const navegador = c.req.header('user-agent');
    const origen = { ...(ip && { ip }), ...(navegador && { navegador }) };
    const inicio = await identidad.iniciarSesion(
      correo.trim(),
      contrasena,
      codigo,
      origen,
      recuperacion,
    );
    if (inicio.tipo === 'rechazado') return fallo();
    if (inicio.tipo === 'segundo_factor') return c.json({ paso: 'codigo' }, 202);
    let { cookie, sesion } = inicio;
    let codigos: readonly string[] | undefined;
    let entregada = false;
    try {
      const p = await datos.perfil(sesion.funcionarioId);
      if (!p || !esRolPanel(p.rol) || p.estado === 'de_baja' || p.cuentaDemo || sesion.demostracion)
        return fallo();
      if (!sesion.segundoFactor) {
        if (!identidad.configurarFactor || recuperacion !== undefined) return fallo();
        const alta = await identidad.configurarFactor(cookie, contrasena, codigo, origen);
        if (alta.tipo === 'rechazado') return fallo();
        if (alta.tipo === 'configurar')
          return c.json({ paso: 'configurar', secreto: alta.secreto }, 202);
        ({ cookie, sesion, codigos } = alta);
      }
      const ahora = reloj.ahora();
      const vista = publica(p, sesion, ahora);
      const segundos = Math.floor((Date.parse(vista.venceEn) - ahora.getTime()) / 1000);
      if (
        !cookie ||
        !sesion.segundoFactor ||
        sesion.funcionarioId !== p.id ||
        sesion.demostracion ||
        segundos <= 0
      )
        return fallo();
      if (codigo === undefined && recuperacion === undefined) return fallo();
      if (p.estado === 'invitado') await datos.activar(p.id);
      await datos.registrar(p.id, { inicio: sesion.inicio, ultimoUso: ahora });
      cookiePanel(c, cookie, segundos);
      entregada = true;
      return c.json({ ...vista, ...(codigos && { codigos }) });
    } finally {
      if (!entregada) await identidad.cerrarSesion(new Headers({ cookie }));
    }
  });
  app.delete('/sesion', async (c) => {
    await identidad.cerrarSesion(cabecerasPanel(c));
    cookiePanel(c, '', 0);
    return c.body(null, 204);
  });

  app.use('*', exigirSegundoFactor(opciones));
  app.get('/sesion', (c) => c.json(publica(c.get('perfil'), c.get('sesion'), reloj.ahora())));
  app.post('/funcionarios/:id/reiniciar-segundo-factor', async (c) => {
    const actor = c.get('perfil');
    const id = c.req.param('id');
    if (
      !puedeAdministrar(actor.rol) ||
      actor.cuentaDemo ||
      actor.funcionarioPrueba ||
      actor.id === id
    )
      return problema(c, 403, 'prohibido', 'Forbidden');
    const destino = await datos.perfil(id);
    if (
      !destino ||
      destino.municipalidadId !== actor.municipalidadId ||
      destino.cuentaDemo ||
      destino.estado !== 'activo'
    )
      return problema(c, 404, 'no_encontrado', 'Not Found');
    const ahora = reloj.ahora();
    const fin = new Date(ahora);
    fin.setUTCFullYear(
      fin.getUTCFullYear() +
        numeroVigente('auditoria.conservacion_anios', { municipalidad: actor.conservacionAnios }),
    );
    await identidad.reiniciarSegundoFactor(id);
    await datos.auditar({
      municipalidad_id: actor.municipalidadId,
      persona_id: actor.id,
      persona_nombre: actor.nombre,
      accion: 'segundo_factor.reiniciado',
      elemento_tipo: 'funcionario',
      elemento_id: id,
      creada_en: ahora.toISOString(),
      anonimizar_en: fin.toISOString(),
    });
    return c.body(null, 204);
  });
  return app;
}

import { randomInt, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  IdentidadEnMemoria,
  MemoriaOperacion,
  RelojFijo,
  RepositorioReducidasEnMemoria,
} from '@obravecina/adapters-local';
import type {
  ActividadPanel,
  EntradaAuditoriaNueva,
  PerfilPanel,
  RepositorioPanel,
} from '@obravecina/ports';
import { crearApp } from '../../app.js';
import { AHORA } from './prueba-apoyo.js';

/**
 * T076 (FR-011 a FR-014; US5-1 a US5-6): la configuración del panel municipal. Cualquier rol ve
 * el catálogo del nivel; solo administración cambia, dentro del rango y sin bajar la privacidad;
 * cada cambio queda auditado con el valor anterior y el nuevo y rige desde el siguiente pedido.
 */

function perfil(id: string, rol: PerfilPanel['rol'], municipalidadId: string): PerfilPanel {
  return {
    id,
    nombre: `Persona ${rol}`,
    municipalidadId,
    rol,
    estado: 'activo',
    cuentaDemo: false,
    municipioDemo: false,
    funcionarioPrueba: false,
    maxHoras: 12,
    inactividadMin: 30,
    conservacionAnios: 5,
  };
}

interface Parametro {
  clave: string;
  vigente: number | string;
  origen: string;
  valorPropio: number | string | null;
  rango: { min: number; max: number } | { permitidos: string[] };
  puedeCambiar: boolean;
  ajustado: boolean;
  version: string | null;
  cambiaDesde: string;
}

async function preparar() {
  const reloj = new RelojFijo(AHORA);
  const config = new MemoriaOperacion({
    almacen: new AlmacenFotosEnMemoria(),
    reducidas: new RepositorioReducidasEnMemoria(),
  });
  await config.crearOperador({
    id: 'op-1',
    correo: 'op@demo.example',
    nombre: 'Operador',
    invitadoPor: null,
    creadoEn: AHORA,
  });
  await config.activarOperador('op-1');
  await config.confirmarFactor('op-1', AHORA);

  const crear = async (nombre: string, adm: string) => {
    const m = await config.crearMunicipalidad(
      { nombre, pais: 'pe', demostracion: false },
      { id: 'op-1', nombre: 'Operador' },
      AHORA,
    );
    if (m.tipo !== 'creada') throw new Error(m.tipo);
    await config.crearPrimeraAdministradora(m.municipalidad.id, {
      id: adm,
      correo: `${adm}@demo.example`,
      nombre: adm,
    });
    await config.siembra.activarAdministradora(adm);
    const obra = await config.siembraConservacion.obraConPunto(m.municipalidad.id);
    return { id: m.municipalidad.id, ...obra };
  };
  const a = await crear('Municipalidad Demo A', 'admin');
  const b = await crear('Municipalidad Demo B', 'admin-b');

  const identidad = new IdentidadEnMemoria({ ahora: () => AHORA, duracionSesionSegundos: 43200 });
  const perfiles = new Map<string, PerfilPanel>([
    ['admin', perfil('admin', 'administracion', a.id)],
    ['mod', perfil('mod', 'moderacion', a.id)],
    ['lect', perfil('lect', 'lectura', a.id)],
  ]);
  const contrasena = randomUUID();
  const codigos = new Map<string, string>();
  for (const id of perfiles.keys()) {
    const codigo = String(randomInt(100000, 1000000));
    codigos.set(id, codigo);
    identidad.registrar({ id, correo: `${id}@example.test`, nombre: id, contrasena, codigo });
  }
  const actividad = new Map<string, ActividadPanel>();
  const auditoria: EntradaAuditoriaNueva[] = [];
  const obras = new Map([
    [a.obraId, { municipalidad: a.id, punto: a.puntoId }],
    [b.obraId, { municipalidad: b.id, punto: b.puntoId }],
  ]);
  const datos = {
    perfil: async (id: string) => perfiles.get(id) ?? null,
    actividad: async (id: string) => actividad.get(id) ?? null,
    registrar: async (id: string, valor: ActividadPanel) => void actividad.set(id, valor),
    activar: async () => {},
    auditar: async (e: EntradaAuditoriaNueva) => void auditoria.push(e),
    obra: async (municipalidadId: string, obraId: string) => {
      const o = obras.get(obraId);
      return o && o.municipalidad === municipalidadId
        ? { obra: { id: obraId }, puntos: [{ id: o.punto, ultimaFoto: null }] }
        : null;
    },
  } as unknown as RepositorioPanel;
  const app = crearApp({ panel: { identidad, reloj, datos, configuracion: config } });

  async function enviar(id: string, ruta: string, metodo = 'GET', cuerpo?: unknown, extra = {}) {
    const r = await app.request('/api/v1/panel/sesion', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ correo: `${id}@example.test`, contrasena, codigo: codigos.get(id) }),
    });
    const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    return app.request(`/api/v1/panel${ruta}`, {
      method: metodo,
      headers: {
        cookie,
        ...(cuerpo !== undefined && { 'content-type': 'application/json' }),
        ...extra,
      },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
    });
  }
  const lista = async (r: Response) =>
    new Map(((await r.json()) as { parametros: Parametro[] }).parametros.map((p) => [p.clave, p]));
  const codigoDe = async (r: Response) => ((await r.json()) as { codigo: string }).codigo;
  return { app, config, a, b, auditoria, enviar, lista, codigoDe };
}

const MUNI = '/configuracion?nivel=municipalidad';

describe('GET /v1/panel/configuracion (US5-1, US5-6)', () => {
  it('cada rol ve todos los parámetros del nivel con vigente, origen, rango y ajustado', async () => {
    const t = await preparar();
    for (const rol of ['admin', 'mod', 'lect']) {
      const r = await t.enviar(rol, MUNI);
      expect(r.status, rol).toBe(200);
      const cuerpo = (await r.json()) as { nivel: string; parametros: Parametro[] };
      expect(cuerpo.nivel).toBe('municipalidad');
      const p = cuerpo.parametros.find((x) => x.clave === 'opinion.ventana_semanas');
      expect(p).toMatchObject({
        vigente: 4,
        origen: 'codigo',
        rango: { min: 2, max: 12 },
        ajustado: false,
        valorPropio: null,
      });
      expect(cuerpo.parametros.length).toBeGreaterThan(50);
    }
  });

  it('solo administración puede cambiar; y solo lo que el catálogo deja cambiar en el nivel', async () => {
    const t = await preparar();
    const admin = await t.lista(await t.enviar('admin', MUNI));
    expect(admin.get('opinion.ventana_semanas')?.puedeCambiar).toBe(true);
    // Se cambia desde la instalación o desde el código: no desde la municipalidad.
    expect(admin.get('difuminado.margen_pct')?.puedeCambiar).toBe(false);
    expect(admin.get('captura.fotos_por_telefono_punto_dia')?.puedeCambiar).toBe(false);
    for (const rol of ['mod', 'lect']) {
      const otros = await t.lista(await t.enviar(rol, MUNI));
      expect(
        [...otros.values()].some((p) => p.puedeCambiar),
        rol,
      ).toBe(false);
    }
  });

  it('los niveles obra y punto exigen sus ids y solo dejan ver lo propio', async () => {
    const t = await preparar();
    const obra = await t.enviar('admin', `/configuracion?nivel=obra&obraId=${t.a.obraId}`);
    expect(obra.status).toBe(200);
    expect((await t.lista(obra)).get('obra.puntos_max_activos')?.puedeCambiar).toBe(true);
    const punto = await t.enviar(
      'admin',
      `/configuracion?nivel=punto&obraId=${t.a.obraId}&puntoId=${t.a.puntoId}`,
    );
    expect(punto.status).toBe(200);
    expect((await t.enviar('admin', '/configuracion?nivel=obra')).status).toBe(400);
    expect((await t.enviar('admin', '/configuracion?nivel=cielo')).status).toBe(400);
    expect((await t.enviar('admin', '/configuracion')).status).toBe(400);
    // La obra de otra municipalidad no existe para esta sesión.
    expect((await t.enviar('admin', `/configuracion?nivel=obra&obraId=${t.b.obraId}`)).status).toBe(
      404,
    );
  });

  it('sin sesión da 401', async () => {
    const t = await preparar();
    const r = await t.app.request(`/api/v1/panel${MUNI}`);
    expect(r.status).toBe(401);
  });
});

describe('PUT /v1/panel/configuracion/{clave} (US5-2 a US5-4, FR-011, FR-012)', () => {
  const cambio = (valor: number | string, extra: object = {}) => ({
    nivel: 'municipalidad',
    valor,
    ...extra,
  });

  it('SC-004: guarda, audita el valor anterior y el nuevo, y el siguiente pedido ya usa el valor', async () => {
    const t = await preparar();
    const r = await t.enviar('admin', '/configuracion/opinion.ventana_semanas', 'PUT', cambio(8));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ vigente: 8, origen: 'municipalidad', valorPropio: 8 });
    expect(t.auditoria.at(-1)).toMatchObject({
      municipalidad_id: t.a.id,
      accion: 'configuracion.cambiada',
      elemento_tipo: 'configuracion',
      detalle: { clave: 'opinion.ventana_semanas', anterior: null, nuevo: 8 },
    });
    // Sin caché que lo retrase (FR-011).
    expect(
      (await t.lista(await t.enviar('lect', MUNI))).get('opinion.ventana_semanas'),
    ).toMatchObject({
      vigente: 8,
      origen: 'municipalidad',
    });
    await t.enviar('admin', '/configuracion/opinion.ventana_semanas', 'PUT', cambio(6));
    expect(t.auditoria.at(-1)?.detalle).toMatchObject({ anterior: 8, nuevo: 6 });
  });

  it('en una obra y en un punto guarda en su nivel y no toca la municipalidad', async () => {
    const t = await preparar();
    const r = await t.enviar('admin', '/configuracion/obra.puntos_max_activos', 'PUT', {
      nivel: 'obra',
      obraId: t.a.obraId,
      valor: 9,
    });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ vigente: 9, origen: 'obra' });
    const punto = await t.enviar('admin', '/configuracion/captura.radio_validacion_m', 'PUT', {
      nivel: 'punto',
      obraId: t.a.obraId,
      puntoId: t.a.puntoId,
      valor: 22,
    });
    expect(punto.status).toBe(200);
    expect(await punto.json()).toMatchObject({ vigente: 22, origen: 'punto' });
    const muni = await t.lista(await t.enviar('admin', MUNI));
    expect(muni.get('obra.puntos_max_activos')?.vigente).toBe(12);
  });

  it('422 fuera_de_rango con el rango permitido', async () => {
    const t = await preparar();
    const r = await t.enviar('admin', '/configuracion/opinion.ventana_semanas', 'PUT', cambio(99));
    expect(r.status).toBe(422);
    expect(r.headers.get('content-type')).toContain('application/problem+json');
    expect(await r.json()).toMatchObject({ codigo: 'fuera_de_rango', rango: { min: 2, max: 12 } });
    expect(t.auditoria).toHaveLength(0);
  });

  it('422 menos_privado si el valor protege menos que el heredado', async () => {
    const t = await preparar();
    const operador = { id: 'op-1' };
    await t.config.fijar(operador, 'instalacion', {}, 'opinion.minimo_publicar', 20);
    const r = await t.enviar('admin', '/configuracion/opinion.minimo_publicar', 'PUT', cambio(15));
    expect(r.status).toBe(422);
    expect(await t.codigoDe(r)).toBe('menos_privado');
    const sube = await t.enviar(
      'admin',
      '/configuracion/opinion.minimo_publicar',
      'PUT',
      cambio(25),
    );
    expect(sube.status).toBe(200);
  });

  it('422 nivel_no_autorizado y 403 solo_codigo', async () => {
    const t = await preparar();
    const nivel = await t.enviar(
      'admin',
      '/configuracion/difuminado.margen_pct',
      'PUT',
      cambio(30),
    );
    expect(nivel.status).toBe(422);
    expect(await t.codigoDe(nivel)).toBe('nivel_no_autorizado');
    const codigo = await t.enviar(
      'admin',
      '/configuracion/captura.fotos_por_telefono_punto_dia',
      'PUT',
      cambio(1),
    );
    expect(codigo.status).toBe(403);
    expect(await t.codigoDe(codigo)).toBe('solo_codigo');
  });

  it('422 con un tipo que no es del parámetro y 404 con una clave que no existe', async () => {
    const t = await preparar();
    expect(
      (await t.enviar('admin', '/configuracion/opinion.ventana_semanas', 'PUT', cambio('x')))
        .status,
    ).toBe(422);
    expect(
      (
        await t.enviar('admin', '/configuracion/opinion.ventana_semanas', 'PUT', {
          nivel: 'municipalidad',
        })
      ).status,
    ).toBe(422);
    expect(
      (await t.enviar('admin', '/configuracion/opinion.no_existe', 'PUT', cambio(1))).status,
    ).toBe(404);
  });

  it('403 sin_permiso para moderación y lectura, y para la obra de otra municipalidad', async () => {
    const t = await preparar();
    for (const rol of ['mod', 'lect']) {
      const r = await t.enviar(rol, '/configuracion/opinion.ventana_semanas', 'PUT', cambio(8));
      expect(r.status, rol).toBe(403);
      expect(await t.codigoDe(r)).toBe('sin_permiso');
    }
    const ajena = await t.enviar('admin', '/configuracion/obra.puntos_max_activos', 'PUT', {
      nivel: 'obra',
      obraId: t.b.obraId,
      valor: 9,
    });
    expect(ajena.status).toBe(403);
    expect(await t.codigoDe(ajena)).toBe('sin_permiso');
    expect(t.auditoria).toHaveLength(0);
  });

  it('409 version_cambiada con un If-Match viejo; con la versión vigente pasa', async () => {
    const t = await preparar();
    await t.enviar('admin', '/configuracion/opinion.ventana_semanas', 'PUT', cambio(8));
    const viejo = await t.enviar(
      'admin',
      '/configuracion/opinion.ventana_semanas',
      'PUT',
      cambio(7),
      {
        'If-Match': '"0"',
      },
    );
    expect(viejo.status).toBe(409);
    expect(await t.codigoDe(viejo)).toBe('version_cambiada');
    const version = (await t.lista(await t.enviar('admin', MUNI))).get(
      'opinion.ventana_semanas',
    )?.version;
    const ok = await t.enviar('admin', '/configuracion/opinion.ventana_semanas', 'PUT', cambio(7), {
      'If-Match': `"${version}"`,
    });
    expect(ok.status).toBe(200);
  });

  it('el rango que deja a los de abajo se guarda y limita a la obra (FR-009)', async () => {
    const t = await preparar();
    const r = await t.enviar(
      'admin',
      '/configuracion/obra.puntos_max_activos',
      'PUT',
      cambio(10, { rangoAbajo: { min: 5, max: 15 } }),
    );
    expect(r.status).toBe(200);
    const obra = await t.enviar('admin', '/configuracion/obra.puntos_max_activos', 'PUT', {
      nivel: 'obra',
      obraId: t.a.obraId,
      valor: 20,
    });
    expect(obra.status).toBe(422);
    expect(await obra.json()).toMatchObject({
      codigo: 'fuera_de_rango',
      rango: { min: 5, max: 15 },
    });
  });
});

describe('DELETE /v1/panel/configuracion/{clave} (US5-5)', () => {
  it('vuelve al heredado y deja configuracion.restablecida', async () => {
    const t = await preparar();
    await t.enviar('admin', '/configuracion/opinion.ventana_semanas', 'PUT', {
      nivel: 'municipalidad',
      valor: 8,
    });
    const r = await t.enviar(
      'admin',
      `${MUNI}`.replace('?', '/opinion.ventana_semanas?'),
      'DELETE',
    );
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ vigente: 4, origen: 'codigo', valorPropio: null });
    expect(t.auditoria.at(-1)).toMatchObject({
      accion: 'configuracion.restablecida',
      detalle: { clave: 'opinion.ventana_semanas', anterior: 8, nuevo: null },
    });
  });

  it('403 para lectura y moderación', async () => {
    const t = await preparar();
    for (const rol of ['mod', 'lect']) {
      const r = await t.enviar(rol, `${MUNI}`.replace('?', '/opinion.ventana_semanas?'), 'DELETE');
      expect(r.status, rol).toBe(403);
    }
  });
});

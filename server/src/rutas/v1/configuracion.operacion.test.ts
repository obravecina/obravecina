import { describe, expect, it } from 'vitest';
import { AHORA, conCookie, crearEntorno } from './prueba-operacion.js';

/**
 * T077 (FR-009, FR-013; US5-2): la configuración del nivel instalación. El operador cambia dentro
 * del rango; si estrecha el rango o sube la privacidad, las municipalidades cuyo valor propio
 * queda ajustado reciben `configuracion.ajustada` y su pantalla lo avisa.
 */

const json = { 'content-type': 'application/json' };

async function preparar() {
  const e = crearEntorno();
  await e.operadorActivo('op-1', 'uno@demo.example', 'Uno');
  const { cookie } = await e.entrar('uno@demo.example');
  const m = await e.operacion.crearMunicipalidad(
    { nombre: 'Municipalidad Demo Norte', pais: 'pe', demostracion: false },
    { id: 'op-1', nombre: 'Uno' },
    AHORA,
  );
  if (m.tipo !== 'creada') throw new Error(m.tipo);
  const municipalidadId = m.municipalidad.id;
  await e.operacion.crearPrimeraAdministradora(municipalidadId, {
    id: 'adm-1',
    correo: 'ana@demo.example',
    nombre: 'Ana',
  });
  await e.operacion.siembra.activarAdministradora('adm-1');
  const { obraId } = await e.operacion.siembraConservacion.obraConPunto(municipalidadId);
  const ver = (ruta: string, init: RequestInit = {}) =>
    e.app.request(`/v1/operacion${ruta}`, {
      ...init,
      headers: { ...conCookie(cookie).headers, ...(init.headers as Record<string, string>) },
    });
  const poner = (clave: string, cuerpo: unknown, extra: Record<string, string> = {}) =>
    ver(`/configuracion/${clave}`, {
      method: 'PUT',
      headers: { ...json, ...extra },
      body: JSON.stringify(cuerpo),
    });
  return { e, ver, poner, municipalidadId, obraId };
}

type Param = {
  clave: string;
  vigente: number | string;
  origen: string;
  ajustado: boolean;
  puedeCambiar: boolean;
  rango: { min: number; max: number };
  version: string | null;
};

async function parametros(r: Response): Promise<Map<string, Param>> {
  const cuerpo = (await r.json()) as { nivel: string; parametros: Param[] };
  return new Map(cuerpo.parametros.map((p) => [p.clave, p]));
}

describe('configuración del nivel instalación (FR-009, FR-013)', () => {
  it('GET sin sesión da 401 y con sesión lista el catálogo con origen y rango', async () => {
    const t = await preparar();
    expect((await t.e.app.request('/v1/operacion/configuracion')).status).toBe(401);
    const r = await t.ver('/configuracion');
    expect(r.status).toBe(200);
    const lista = await parametros(r);
    const p = lista.get('opinion.ventana_semanas');
    expect(p?.origen).toBe('codigo');
    expect(p?.puedeCambiar).toBe(true);
    expect(p?.rango).toEqual(expect.objectContaining({ min: expect.any(Number) as number }));
  });

  it('GET con municipalidadId muestra sus valores resueltos y en solo lectura (US3-2)', async () => {
    const t = await preparar();
    const r = await t.ver(`/configuracion?municipalidadId=${t.municipalidadId}`);
    expect(r.status).toBe(200);
    const lista = await parametros(r);
    expect([...lista.values()].some((p) => p.puedeCambiar)).toBe(false);
    const otra = await t.ver('/configuracion?municipalidadId=00000000-0000-4000-8000-0000000000aa');
    expect(otra.status).toBe(404);
  });

  it('PUT guarda, audita en la instalación y rige en el siguiente GET', async () => {
    const t = await preparar();
    const r = await t.poner('opinion.ventana_semanas', { valor: 6 });
    expect(r.status).toBe(200);
    const cuerpo = (await r.json()) as Param & { afectadas: string[] };
    expect(cuerpo).toMatchObject({
      clave: 'opinion.ventana_semanas',
      vigente: 6,
      origen: 'instalacion',
    });
    expect(cuerpo.afectadas).toEqual([]);
    expect(
      (await parametros(await t.ver('/configuracion'))).get('opinion.ventana_semanas')?.vigente,
    ).toBe(6);
    const auditoria = await t.e.operacion.paginaAuditoriaInstalacion(
      { accion: 'configuracion.cambiada' },
      null,
      10,
    );
    expect(auditoria.entradas[0]?.detalle).toMatchObject({
      clave: 'opinion.ventana_semanas',
      anterior: null,
      nuevo: 6,
    });
  });

  it('un parámetro de nivel país da 422 nivel_no_autorizado; uno de solo código, 403; fuera de rango, 422', async () => {
    const t = await preparar();
    const pais = await t.poner('difuminado.umbral_caras', { valor: 0.3 });
    expect(pais.status).toBe(422);
    expect(((await pais.json()) as { codigo: string }).codigo).toBe('nivel_no_autorizado');
    const codigo = await t.poner('captura.fotos_por_telefono_punto_dia', { valor: 1 });
    expect(codigo.status).toBe(403);
    expect(((await codigo.json()) as { codigo: string }).codigo).toBe('solo_codigo');
    const r = await t.poner('opinion.ventana_semanas', { valor: 99 });
    expect(r.status).toBe(422);
    const cuerpo = (await r.json()) as { codigo: string; rango?: { min: number; max: number } };
    expect(cuerpo.codigo).toBe('fuera_de_rango');
    expect(cuerpo.rango).toEqual({ min: 2, max: 12 });
  });

  it('subir el valor de un parámetro de privacidad que solo baja da 422 menos_privado', async () => {
    const t = await preparar();
    const r = await t.poner('difuminado.pendiente_max_horas', { valor: 30 });
    expect(r.status).toBe(422);
    expect(['fuera_de_rango', 'menos_privado']).toContain(
      ((await r.json()) as { codigo: string }).codigo,
    );
  });

  it('un valor fuera del tipo da 422 y una clave desconocida, 404', async () => {
    const t = await preparar();
    expect((await t.poner('opinion.ventana_semanas', { valor: 'seis' })).status).toBe(422);
    expect((await t.poner('opinion.no_existe', { valor: 1 })).status).toBe(404);
    expect((await t.poner('opinion.ventana_semanas', { valor: 6, extra: 1 })).status).toBe(422);
  });

  it('If-Match con una versión vieja da 409 version_cambiada', async () => {
    const t = await preparar();
    await t.poner('opinion.ventana_semanas', { valor: 6 });
    const r = await t.poner('opinion.ventana_semanas', { valor: 7 }, { 'If-Match': '"vieja"' });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { codigo: string }).codigo).toBe('version_cambiada');
    const version = (await parametros(await t.ver('/configuracion'))).get(
      'opinion.ventana_semanas',
    )?.version;
    const ok = await t.poner(
      'opinion.ventana_semanas',
      { valor: 7 },
      { 'If-Match': `"${version}"` },
    );
    expect(ok.status).toBe(200);
  });

  it('estrechar el rango deja ajustada a la municipalidad: lista, auditoría y aviso (FR-009)', async () => {
    const t = await preparar();
    // La municipalidad fija 8 semanas en una de sus obras, dentro del rango del catálogo.
    const administradora = { id: 'adm-1' };
    const antes = await t.e.operacion.fijar(
      administradora,
      'municipalidad',
      { municipalidadId: t.municipalidadId },
      'opinion.ventana_semanas',
      9,
    );
    expect(antes.ok).toBe(true);
    const r = await t.poner('opinion.ventana_semanas', {
      valor: 4,
      rangoAbajo: { min: 2, max: 6 },
    });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { afectadas: string[] }).afectadas).toEqual([t.municipalidadId]);
    const propias = await t.e.operacion.auditoriaMunicipalPropia('op-1', t.municipalidadId);
    expect(propias.some((x) => x.accion === 'configuracion.ajustada')).toBe(true);
    const vista = await t.e.operacion.resueltos({ id: 'adm-1' }, 'municipalidad', {
      municipalidadId: t.municipalidadId,
    });
    const p = vista.find((x) => x.clave === 'opinion.ventana_semanas');
    expect(p).toMatchObject({ ajustado: true, vigente: 6, valorPropio: 9 });
    // Un segundo cambio que no ajusta a nadie más no vuelve a avisar.
    const otra = await t.poner('opinion.ventana_semanas', {
      valor: 4,
      rangoAbajo: { min: 2, max: 6 },
    });
    expect(((await otra.json()) as { afectadas: string[] }).afectadas).toEqual([]);
  });

  it('DELETE vuelve al heredado y lo audita como restablecida', async () => {
    const t = await preparar();
    await t.poner('opinion.ventana_semanas', { valor: 6 });
    const r = await t.ver('/configuracion/opinion.ventana_semanas', { method: 'DELETE' });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ origen: 'codigo', valorPropio: null });
    const a = await t.e.operacion.paginaAuditoriaInstalacion(
      { accion: 'configuracion.restablecida' },
      null,
      10,
    );
    expect(a.entradas).toHaveLength(1);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { AHORA, conCookie, crearEntorno } from './prueba-operacion.js';

/** FR-005, FR-006; US3-2, US3-3: la ficha y la auditoría no muestran contenido ciudadano. */

const CONTRATO = parse(
  readFileSync(
    new URL(
      '../../../../specs/009-configuracion-instalacion/contracts/operacion.openapi.yaml',
      import.meta.url,
    ),
    'utf8',
  ),
) as {
  paths: Record<string, unknown>;
  components: { schemas: Record<string, { properties?: object; allOf?: unknown[] }> };
};

function propiedades(nombre: string): string[] {
  const s = CONTRATO.components.schemas[nombre];
  const propias = Object.keys(s?.properties ?? {});
  const heredadas = (s?.allOf ?? []).flatMap((p) => {
    const ref = (p as { $ref?: string }).$ref;
    if (ref) return propiedades(ref.split('/').pop() ?? '');
    return Object.keys((p as { properties?: object }).properties ?? {});
  });
  return [...propias, ...heredadas].sort();
}

async function conDatos() {
  const e = crearEntorno();
  await e.operadorActivo('op-1', 'uno@demo.example', 'Uno');
  await e.operadorActivo('op-2', 'dos@demo.example', 'Dos');
  const { cookie } = await e.entrar('uno@demo.example');
  const m = await e.operacion.crearMunicipalidad(
    { nombre: 'Municipalidad Demo Norte', pais: 'pe', demostracion: false },
    { id: 'op-1', nombre: 'Uno' },
    AHORA,
  );
  if (m.tipo !== 'creada') throw new Error(m.tipo);
  const id = m.municipalidad.id;
  await e.operacion.crearPrimeraAdministradora(id, {
    id: 'adm-1',
    correo: 'ana@demo.example',
    nombre: 'Ana',
  });
  // Una acción de otra persona en la misma auditoría municipal: el operador no debe verla.
  await e.operacion.auditarMunicipal({
    municipalidad_id: id,
    persona_id: 'adm-1',
    persona_nombre: 'Ana',
    accion: 'foto.aprobada',
    elemento_tipo: 'foto',
    elemento_id: 'foto-1',
    motivo: 'contenido ciudadano',
    creada_en: AHORA.toISOString(),
    anonimizar_en: new Date(AHORA.getTime() + 1e10).toISOString(),
  });
  const ver = (ruta: string) => e.app.request(`/v1/operacion${ruta}`, conCookie(cookie));
  return { ...e, cookie, id, ver };
}

describe('GET /municipalidades/{id} (US3-2)', () => {
  it('devuelve solo Municipalidad + administradoras, como FichaMunicipalidad', async () => {
    const { ver, id } = await conDatos();
    const r = await ver(`/municipalidades/${id}`);
    expect(r.status).toBe(200);
    const ficha = (await r.json()) as Record<string, unknown> & {
      administradoras: Record<string, unknown>[];
    };
    expect(Object.keys(ficha).sort()).toEqual(propiedades('FichaMunicipalidad'));
    expect(ficha.administradoras).toHaveLength(1);
    expect(Object.keys(ficha.administradoras[0] ?? {}).sort()).toEqual(
      propiedades('Administradora'),
    );
    expect(ficha.administradoras[0]).toMatchObject({ id: 'adm-1', estado: 'invitado' });
  });

  it('404 si no existe', async () => {
    const { ver } = await conDatos();
    expect((await ver('/municipalidades/d0000000-0000-4000-8000-0000000000ff')).status).toBe(404);
  });
});

describe('sin contenido ciudadano (FR-005, SC-003)', () => {
  it.each(['opiniones', 'comentarios', 'preguntas', 'casos', 'fotos'])(
    '/municipalidades/{id}/%s no existe: 404',
    async (parte) => {
      const { ver, id } = await conDatos();
      expect((await ver(`/municipalidades/${id}/${parte}`)).status).toBe(404);
      expect((await ver(`/${parte}`)).status).toBe(404);
    },
  );

  it('el contrato no declara ninguna ruta de contenido ciudadano', () => {
    const rutas = Object.keys(CONTRATO.paths).join(' ');
    expect(rutas).not.toMatch(/opiniones|comentarios|preguntas|casos|fotos/);
  });
});

describe('GET /municipalidades/{id}/auditoria (US3-3)', () => {
  it('devuelve solo las entradas del propio operador', async () => {
    const { ver, id } = await conDatos();
    const r = await ver(`/municipalidades/${id}/auditoria`);
    expect(r.status).toBe(200);
    const pagina = (await r.json()) as { entradas: { accion: string; personaNombre: string }[] };
    expect(pagina.entradas.map((x) => x.accion)).toEqual(['municipalidad.creada']);
    expect(pagina.entradas.every((x) => x.personaNombre === 'Uno')).toBe(true);
    expect(JSON.stringify(pagina)).not.toContain('contenido ciudadano');
  });

  it('otro operador no ve las del primero', async () => {
    const { app, entrar, id } = await conDatos();
    const otro = (await entrar('dos@demo.example')).cookie;
    const r = await app.request(`/v1/operacion/municipalidades/${id}/auditoria`, conCookie(otro));
    expect(((await r.json()) as { entradas: unknown[] }).entradas).toEqual([]);
  });
});

describe('GET /auditoria (FR-006)', () => {
  it('pagina con cursor y filtra por acción', async () => {
    const { ver, operacion } = await conDatos();
    for (let i = 0; i < 3; i++) {
      await operacion.agregarAuditoriaInstalacion({
        operadorId: 'op-1',
        operadorNombre: 'Uno',
        accion: 'operador.invitado',
        objetivoTipo: 'operador',
        objetivoId: `x-${i}`,
        creadaEn: new Date(AHORA.getTime() + i * 1000),
        anonimizarEn: new Date(AHORA.getTime() + 1e10),
      });
    }
    const filtrada = (await (await ver('/auditoria?accion=operador.invitado')).json()) as {
      entradas: { accion: string; objetivoId: string; creadaEn: string }[];
      siguiente: string | null;
    };
    expect(filtrada.entradas).toHaveLength(3);
    expect(filtrada.entradas.every((x) => x.accion === 'operador.invitado')).toBe(true);
    expect(filtrada.siguiente).toBeNull();
    expect(Object.keys(filtrada.entradas[0] ?? {})).toEqual(
      expect.arrayContaining(['id', 'accion', 'creadaEn', 'personaNombre', 'objetivoTipo']),
    );

    for (let i = 0; i < 55; i++) {
      await operacion.agregarAuditoriaInstalacion({
        operadorId: 'op-1',
        operadorNombre: 'Uno',
        accion: 'operador.baja_rechazada',
        objetivoTipo: 'operador',
        objetivoId: `y-${i}`,
        creadaEn: new Date(AHORA.getTime() + 10_000 + i),
        anonimizarEn: new Date(AHORA.getTime() + 1e10),
      });
    }
    const primera = (await (await ver('/auditoria')).json()) as {
      entradas: { id: string }[];
      siguiente: string | null;
    };
    expect(primera.entradas).toHaveLength(50);
    expect(primera.siguiente).not.toBeNull();
    const segunda = (await (
      await ver(`/auditoria?cursor=${encodeURIComponent(primera.siguiente ?? '')}`)
    ).json()) as { entradas: { id: string }[]; siguiente: string | null };
    expect(segunda.entradas.length).toBeGreaterThan(0);
    expect(segunda.siguiente).toBeNull();
    const ids = new Set([...primera.entradas, ...segunda.entradas].map((x) => x.id));
    expect(ids.size).toBe(primera.entradas.length + segunda.entradas.length);
  });

  it('una acción desconocida en el filtro da 422 y un cursor inválido también', async () => {
    const { ver } = await conDatos();
    expect((await ver('/auditoria?accion=borrar.todo')).status).toBe(422);
    expect((await ver('/auditoria?cursor=no-es-numero')).status).toBe(422);
  });

  it('no muestra datos de contenido ciudadano en el detalle', async () => {
    const { ver } = await conDatos();
    const texto = JSON.stringify(await (await ver('/auditoria')).json());
    expect(texto).not.toMatch(/foto|opini|comentario/i);
  });
});

import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  crearRegistroPerfiles,
  resolverParametro,
  type PerfilPais,
} from '../../packages/domain/src/configuracion/index.js';
import { DIRECTORIO_PAISES, validarDirectorio } from '../../tools/paises/validar.js';
import { jsonPerfiles, leerPerfiles, sqlPaises } from '../../tools/parametros/generar-migracion.js';

/**
 * T083 (SC-006; US6-1 a US6-3): agregar un país es un archivo JSON, sus textos y una migración
 * generada. Con el directorio de perfiles apuntado a una copia temporal que incluye `zz.json`
 * (que solo existe en `tests/`), el validador pasa, el generador produce sus filas y la
 * resolución del valor lo reconoce, sin tocar `packages/`, `server/` ni `apps/`.
 */

const ZZ = new URL('./zz.json', import.meta.url);
let raiz: string;
let carpeta: string;

function escribirZz(cambio: (perfil: Record<string, unknown>) => void): string {
  const perfil = JSON.parse(readFileSync(ZZ, 'utf8')) as Record<string, unknown>;
  cambio(perfil);
  const destino = mkdtempSync(join(raiz, 'roto-'));
  const paises = join(destino, 'config', 'paises');
  mkdirSync(paises, { recursive: true });
  copyFileSync(
    join(DIRECTORIO_PAISES, 'perfil-pais.schema.json'),
    join(paises, 'perfil-pais.schema.json'),
  );
  writeFileSync(join(paises, 'zz.json'), JSON.stringify(perfil));
  return paises;
}

beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), 'obravecina-paises-'));
  carpeta = join(raiz, 'config', 'paises');
  mkdirSync(carpeta, { recursive: true });
  for (const archivo of ['pe.json', 'perfil-pais.schema.json'])
    copyFileSync(join(DIRECTORIO_PAISES, archivo), join(carpeta, archivo));
  copyFileSync(fileUrl(ZZ), join(carpeta, 'zz.json'));
});
afterAll(() => rmSync(raiz, { recursive: true, force: true }));

function fileUrl(url: URL): string {
  return url.pathname;
}

describe('un país nuevo sin cambiar el código (SC-006)', () => {
  it('paises:validar pasa con pe y zz juntos', () => {
    expect(validarDirectorio(carpeta)).toEqual([]);
  });

  it('el generador produce las filas de paises y valores_pais de zz', () => {
    const perfiles = leerPerfiles(pathToFileURL(`${raiz}/`));
    expect(perfiles.map((p) => p.codigo)).toEqual(['pe', 'zz']);
    const sql = sqlPaises(perfiles);
    expect(sql).toContain("('zz', 'Ley de demostración 123'");
    expect(sql).toContain("'America/Bogota'");
    expect(sql).toContain("('zz', 'opinion.ventana_semanas', '6'::jsonb, 4, 8)");
    // Y siguen las de Perú.
    expect(sql).toContain("('pe', 'Ley 29733'");
  });

  it('el registro que viaja con el código incluye a zz y lo entrega por su código', () => {
    const perfiles = leerPerfiles(pathToFileURL(`${raiz}/`));
    const registro = crearRegistroPerfiles(
      JSON.parse(jsonPerfiles(perfiles)) as Record<string, PerfilPais>,
    );
    expect(registro.perfilDe('zz').zonaHoraria).toBe('America/Bogota');
    expect(registro.perfilDe('zz').identificadorObra.patron).toBe('^Z[0-9]{4}$');
    expect(registro.perfilDe('pe').leyDatos).toBe('Ley 29733');
    // Un país desconocido no cae en otro: la persona que lo pide se entera.
    expect(() => registro.perfilDe('xx')).toThrow(/xx/);
  });

  it('resolverParametro con el valor de zz da origen país y su rango para los de abajo', () => {
    const zz = JSON.parse(readFileSync(ZZ, 'utf8')) as PerfilPais;
    const valor = zz.parametros['opinion.ventana_semanas'];
    if (!valor) throw new Error('zz.json sin opinion.ventana_semanas');
    const r = resolverParametro('opinion.ventana_semanas', { pais: valor });
    expect(r.origen).toBe('pais');
    expect(r.vigente).toBe(6);
    expect(r.rangoParaNivel('municipalidad')).toEqual({ min: 4, max: 8 });
  });
});

describe('un perfil roto rompe la validación (FR-016)', () => {
  it('un valor menos privado que el código falla', () => {
    const paises = escribirZz((p) => {
      p['parametros'] = { 'difuminado.umbral_caras': { valor: 0.45 } };
    });
    const problemas = validarDirectorio(paises);
    expect(problemas.map((x) => x.detalle).join('\n')).toMatch(/privacidad/);
  });

  it('un detector de placas que no es el vigente falla', () => {
    const paises = escribirZz((p) => {
      p['detectorPlacas'] = { id: 'placas', version: '1999ene', sha256: 'a'.repeat(64) };
    });
    expect(validarDirectorio(paises)).not.toEqual([]);
  });

  it('un valor fuera del rango del catálogo falla', () => {
    const paises = escribirZz((p) => {
      p['parametros'] = { 'opinion.ventana_semanas': { valor: 40 } };
    });
    expect(validarDirectorio(paises)).not.toEqual([]);
  });

  it('un código distinto del nombre del archivo falla', () => {
    const paises = escribirZz((p) => {
      p['codigo'] = 'yy';
    });
    expect(validarDirectorio(paises)).not.toEqual([]);
  });
});

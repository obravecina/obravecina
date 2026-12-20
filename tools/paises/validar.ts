/**
 * Valida los perfiles de país de `config/paises/*.json` (009 FR-015, FR-016; research.md D-141):
 * primero la forma, con Ajv 2020 y `perfil-pais.schema.json`, y después lo que el esquema no puede
 * comprobar, con `validarPerfilPais` (claves, nivel, rango, privacidad y detector).
 *
 * Uso: `pnpm paises:validar` (sale con código 1 si algún perfil falla).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { catalogo, type Parametro } from '../../packages/domain/src/configuracion/catalogo.js';
import {
  validarPerfilPais,
  type DetectorManifiesto,
  type PerfilPais,
} from '../../packages/domain/src/configuracion/perfil-pais.js';
import { modelosVigentes } from '../../packages/edge-blur/src/manifiesto.js';

export const DIRECTORIO_PAISES = fileURLToPath(new URL('../../config/paises/', import.meta.url));
const ARCHIVO_ESQUEMA = 'perfil-pais.schema.json';

export interface ProblemaArchivo {
  readonly archivo: string;
  readonly ruta: string;
  readonly detalle: string;
}

/** Los detectores del manifiesto que viaja con el código. */
export const detectoresVigentes: readonly DetectorManifiesto[] = modelosVigentes.map((m) => ({
  nombre: m.nombre,
  version: m.version,
  sha256: m.sha256,
}));

function crearValidadorDeForma(esquema: object) {
  const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true });
  addFormats.default(ajv);
  return ajv.compile(esquema);
}

/**
 * Valida un perfil ya leído. `archivo` es el nombre sin extensión; `esquema` es el JSON Schema.
 * Es la función que usan el CLI y las pruebas con perfiles rotos en memoria.
 */
export function validarPerfil(
  perfil: unknown,
  archivo: string,
  esquema: object,
  cat: readonly Parametro[] = catalogo,
  detectores: readonly DetectorManifiesto[] = detectoresVigentes,
): ProblemaArchivo[] {
  const forma = crearValidadorDeForma(esquema);
  if (!forma(perfil)) {
    return (forma.errors ?? []).map((e) => ({
      archivo,
      ruta: e.instancePath || '/',
      detalle: e.message ?? 'forma inválida',
    }));
  }
  const r = validarPerfilPais(perfil as PerfilPais, cat, detectores, archivo);
  return r.ok ? [] : r.problemas.map((p) => ({ archivo, ruta: p.ruta, detalle: p.detalle }));
}

/** Lee y valida todos los `*.json` de `directorio`, menos el esquema. */
export function validarDirectorio(directorio: string = DIRECTORIO_PAISES): ProblemaArchivo[] {
  const esquema = JSON.parse(readFileSync(join(directorio, ARCHIVO_ESQUEMA), 'utf8')) as object;
  const problemas: ProblemaArchivo[] = [];
  const archivos = readdirSync(directorio)
    .filter((f) => f.endsWith('.json') && f !== ARCHIVO_ESQUEMA)
    .sort();
  if (archivos.length === 0) {
    problemas.push({ archivo: directorio, ruta: '/', detalle: 'No hay perfiles de país.' });
  }
  for (const archivo of archivos) {
    const perfil: unknown = JSON.parse(readFileSync(join(directorio, archivo), 'utf8'));
    problemas.push(...validarPerfil(perfil, basename(archivo, '.json'), esquema));
  }
  return problemas;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problemas = validarDirectorio();
  if (problemas.length > 0) {
    for (const p of problemas) console.error(`${p.archivo}.json ${p.ruta}: ${p.detalle}`);
    process.exit(1);
  }
  console.log('Perfiles de país válidos.');
}

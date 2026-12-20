import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DIRECTORIO_PAISES,
  validarDirectorio,
  validarPerfil,
  type ProblemaArchivo,
} from './validar.js';

/**
 * 009 T016 (FR-016): el validador pasa con `pe.json` y falla con perfiles rotos en memoria. El
 * esquema de `config/paises` es copia del contrato de la especificación.
 */
const esquema = JSON.parse(readFileSync(`${DIRECTORIO_PAISES}perfil-pais.schema.json`, 'utf8'));
const pe = JSON.parse(readFileSync(`${DIRECTORIO_PAISES}pe.json`, 'utf8')) as Record<
  string,
  unknown
>;

function detalles(perfil: unknown, archivo = 'pe'): string {
  return validarPerfil(perfil, archivo, esquema)
    .map((p: ProblemaArchivo) => `${p.ruta} ${p.detalle}`)
    .join('\n');
}

describe('validador de perfiles de país (FR-016)', () => {
  it('el esquema de config/paises es copia del contrato de la 009', () => {
    const contrato = JSON.parse(
      readFileSync(
        new URL(
          '../../specs/009-configuracion-instalacion/contracts/perfil-pais.schema.json',
          import.meta.url,
        ),
        'utf8',
      ),
    );
    // Misma estructura; el formato del archivo lo decide Prettier.
    expect(esquema).toEqual(contrato);
  });

  it('pasa con todos los perfiles del directorio (pe.json)', () => {
    expect(validarDirectorio()).toEqual([]);
  });

  it('falla si falta un campo obligatorio', () => {
    const sin = Object.fromEntries(Object.entries(pe).filter(([k]) => k !== 'leyDatos'));
    expect(validarPerfil(sin, 'pe', esquema)).not.toEqual([]);
  });

  it('falla con un campo que el esquema no conoce', () => {
    expect(validarPerfil({ ...pe, extra: 1 }, 'pe', esquema)).not.toEqual([]);
  });

  it('falla con una política que no es https', () => {
    expect(validarPerfil({ ...pe, politicaUrl: 'http://x.example/p' }, 'pe', esquema)).not.toEqual(
      [],
    );
  });

  it('falla con un servicio de emergencia que no es una clave del catálogo de mensajes', () => {
    const malo = { ...pe, emergencias: [{ numero: '105', servicio: 'Policía' }] };
    expect(validarPerfil(malo, 'pe', esquema)).not.toEqual([]);
  });

  it('falla con una clave que no existe en el catálogo', () => {
    const malo = { ...pe, parametros: { 'no.existe': { valor: 1 } } };
    expect(detalles(malo)).toContain('no.existe');
  });

  it('falla con un valor hacia menos privacidad', () => {
    const malo = { ...pe, parametros: { 'difuminado.umbral_caras': { valor: 0.45 } } };
    expect(detalles(malo)).toContain('difuminado.umbral_caras');
  });

  it('falla con un detector de sha256 distinto del manifiesto', () => {
    const malo = {
      ...pe,
      detectorPlacas: { id: 'placas', version: '2023mar', sha256: 'a'.repeat(64) },
    };
    expect(detalles(malo)).toContain('detectorPlacas');
  });

  it('falla si el código no coincide con el nombre del archivo', () => {
    expect(detalles(pe, 'co')).toContain('co');
  });
});

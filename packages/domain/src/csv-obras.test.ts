import { describe, expect, it } from 'vitest';
import {
  COLUMNAS_CSV,
  TAMANO_TRAMO_CSV,
  filaAObra,
  leerCsvObras,
  parsearCsv,
  rechazoDeFila,
  tramo,
} from './csv-obras.js';
import { CUI_PATRON_DEMO } from './perfil-pais.js';

/** 008 T090 (FR-016, D-125, `contracts/csv-obras.md`): lectura y validación del CSV de obras. */

const CABECERA = COLUMNAS_CSV.join(',');
const AREA =
  '"{""type"":""Polygon"",""coordinates"":[[[-77.032,-12.102],[-77.031,-12.102],[-77.031,-12.103],[-77.032,-12.103],[-77.032,-12.102]]]}"';
const fila = (cui: string, resto: Partial<Record<(typeof COLUMNAS_CSV)[number], string>> = {}) => {
  const v: Record<string, string> = {
    cui,
    nombre: 'Losa de demostración',
    descripcion: 'Una losa de ejemplo',
    ejecutor: 'Ejecutora de demostración',
    monto: '1000.50',
    moneda: 'PEN',
    plazo_inicio: '2026-06-01',
    plazo_fin: '2027-01-31',
    avance_pct: '15',
    estado: 'activa',
    area_geojson: AREA,
    ...resto,
  };
  return COLUMNAS_CSV.map((c) => v[c]).join(',');
};
const csv = (...filas: string[]) => [CABECERA, ...filas].join('\n');

const opciones = {
  cuiPatron: CUI_PATRON_DEMO,
  limitesArea: { maxVertices: 500, maxKm2: 25 },
};

describe('parsearCsv (RFC 4180)', () => {
  it('separa por comas y por saltos de línea (LF y CRLF)', () => {
    expect(parsearCsv('a,b\r\nc,d\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });

  it('respeta comillas con comas, saltos de línea y comillas dobles dentro del campo', () => {
    expect(parsearCsv('a,"b,1","x\ny","dijo ""hola"""\n')).toEqual([
      ['a', 'b,1', 'x\ny', 'dijo "hola"'],
    ]);
  });

  it('ignora la marca BOM del principio', () => {
    expect(parsearCsv('﻿a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('un campo con comillas sin cerrar es un error', () => {
    expect(() => parsearCsv('a,"b\n')).toThrow();
  });
});

describe('leerCsvObras', () => {
  it('acepta la cabecera exacta y numera las filas de datos desde 1', () => {
    const r = leerCsvObras(csv(fila('DEMO-0001'), fila('DEMO-0002')));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.filas.map((f) => [f.fila, f.valores.cui])).toEqual([
      [1, 'DEMO-0001'],
      [2, 'DEMO-0002'],
    ]);
  });

  it.each([
    ['una columna desconocida', `${CABECERA},extra\n`],
    ['una columna que falta', CABECERA.replace(',moneda', '') + '\n'],
    ['otro orden', ['nombre', 'cui', ...COLUMNAS_CSV.slice(2)].join(',') + '\n'],
    ['un archivo vacío', ''],
  ])('rechaza el archivo entero por %s', (_nombre, texto) => {
    expect(leerCsvObras(texto)).toEqual({ ok: false, codigo: 'cabecera_invalida' });
  });

  it('ignora las filas vacías pero las cuenta para numerar', () => {
    const r = leerCsvObras(
      `${CABECERA}\n${fila('DEMO-0001')}\n\n,,,,,,,,,,\n${fila('DEMO-0002')}\n`,
    );
    expect(r.ok && r.filas.map((f) => f.fila)).toEqual([1, 4]);
  });

  it('una fila con otro número de columnas queda marcada y no se aplica', () => {
    const r = leerCsvObras(`${CABECERA}\nDEMO-0001,solo,tres\n`);
    expect(r.ok && r.filas[0]?.columnasDistintas).toBe(true);
  });

  it('marca como repetidos los CUI que ya salieron antes en el archivo', () => {
    const r = leerCsvObras(csv(fila('DEMO-0001'), fila('DEMO-0002'), fila('DEMO-0001')));
    expect(r.ok && r.filas.map((f) => f.repetida)).toEqual([false, false, true]);
  });

  it('lee la fila de la plantilla del contrato y es una obra válida', () => {
    // Copia de `contracts/plantilla-obras.csv`: coma y comillas dentro de campos, área entre comillas.
    const texto = [
      'cui,nombre,descripcion,ejecutor,monto,moneda,plazo_inicio,plazo_fin,avance_pct,estado,area_geojson',
      'DEMO-0002,Losa deportiva de demostración,"Construcción de una losa deportiva de ejemplo, con graderías y luminarias",Constructora Ejemplo S. A. C. (demostración),480000.00,PEN,2026-06-01,2027-01-31,15,activa,"{""type"":""Polygon"",""coordinates"":[[[-77.0320,-12.1020],[-77.0312,-12.1020],[-77.0312,-12.1027],[-77.0320,-12.1027],[-77.0320,-12.1020]]]}"',
    ].join('\n');
    const r = leerCsvObras(texto);
    expect(r.ok && r.filas).toHaveLength(1);
    if (!r.ok) return;
    const unica = r.filas[0] as (typeof r.filas)[number];
    expect(unica.valores.descripcion).toContain('ejemplo, con graderías');
    expect(filaAObra(unica, opciones).ok).toBe(true);
  });
});

describe('filaAObra', () => {
  const leer = (f: string) => {
    const r = leerCsvObras(csv(f));
    if (!r.ok) throw new Error('cabecera');
    return r.filas[0] as (typeof r.filas)[number];
  };

  it('arma la ObraEntrada con el área parseada y los números como números', () => {
    const r = filaAObra(leer(fila('DEMO-0001')), opciones);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.cui).toBe('DEMO-0001');
    expect(r.obra).toMatchObject({
      nombre: 'Losa de demostración',
      monto: { valor: 1000.5, moneda: 'PEN' },
      plazo: { inicio: '2026-06-01', fin: '2027-01-31' },
      avance_pct: 15,
      estado: 'activa',
    });
    expect(r.obra.area.type).toBe('Polygon');
  });

  it('la moneda y el estado vacíos toman PEN y activa', () => {
    const r = filaAObra(leer(fila('DEMO-0001', { moneda: '', estado: '' })), opciones);
    expect(r.ok && r.obra.monto.moneda).toBe('PEN');
    expect(r.ok && r.obra.estado).toBe('activa');
  });

  it('un área que no es JSON da un error de formato en /area', () => {
    const r = filaAObra(leer(fila('DEMO-0001', { area_geojson: 'no es json' })), opciones);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errores).toEqual([
      expect.objectContaining({ puntero: '/area', codigo: 'formato' }),
    ]);
  });

  it('un número con coma decimal o separador de miles es un error de formato', () => {
    const r = filaAObra(leer(fila('DEMO-0001', { monto: '"1,000.50"' })), opciones);
    expect(!r.ok && r.errores.map((e) => [e.puntero, e.codigo])).toContainEqual([
      '/monto/valor',
      'formato',
    ]);
  });

  it('devuelve los errores de validarObraEntrada (CUI, rango, plazo)', () => {
    const r = filaAObra(
      leer(fila('1234', { avance_pct: '120', plazo_fin: '2025-01-01' })),
      opciones,
    );
    expect(!r.ok && r.errores.map((e) => e.codigo).sort()).toEqual([
      'cui_invalido',
      'fuera_de_rango',
      'plazo_incoherente',
    ]);
  });

  it('un campo de texto vacío es fuera de rango en su campo', () => {
    const r = filaAObra(leer(fila('DEMO-0001', { nombre: '' })), opciones);
    expect(!r.ok && r.errores).toEqual([
      expect.objectContaining({ puntero: '/nombre', codigo: 'fuera_de_rango' }),
    ]);
  });

  it('el CUI repetido en el archivo se rechaza con cui_repetido_en_archivo', () => {
    const r = leerCsvObras(csv(fila('DEMO-0001'), fila('DEMO-0001')));
    if (!r.ok) throw new Error('cabecera');
    const segunda = filaAObra(r.filas[1] as (typeof r.filas)[number], opciones);
    expect(!segunda.ok && segunda.errores).toEqual([
      expect.objectContaining({ puntero: '/cui', codigo: 'cui_repetido_en_archivo' }),
    ]);
  });
});

describe('rechazoDeFila', () => {
  it('es un problema RFC 9457 con la fila (desde 1) y los errores por campo', () => {
    const p = rechazoDeFila(
      7,
      [{ puntero: '/area/coordinates/0', codigo: 'poligono_abierto', detalle: 'abierto' }],
      'es',
    );
    expect(p).toMatchObject({ fila: 7, status: 422, codigo: 'datos_invalidos' });
    expect(p.errors).toHaveLength(1);
  });
});

describe('tramos', () => {
  it('TAMANO_TRAMO_CSV es 100, constante de protocolo panel-servidor (D-125)', () => {
    expect(TAMANO_TRAMO_CSV).toBe(100);
  });

  it('tramo(filas, n) corta de 100 en 100 desde 0 y el último trae el resto', () => {
    const filas = Array.from({ length: 250 }, (_, i) => i);
    expect(tramo(filas, 0)).toHaveLength(100);
    expect(tramo(filas, 1)[0]).toBe(100);
    expect(tramo(filas, 2)).toHaveLength(50);
    expect(tramo(filas, 3)).toEqual([]);
  });
});

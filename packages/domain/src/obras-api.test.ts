import { describe, expect, it } from 'vitest';
import {
  columnasObra,
  formaCanonica,
  hashContenido,
  interpretarIfMatch,
  validarObraEntrada,
} from './obras-api.js';
import { CUI_PATRON_DEMO, CUI_PATRON_PE } from './perfil-pais.js';

const cuadrado = {
  type: 'Polygon',
  coordinates: [
    [
      [-77.05, -12.05],
      [-77.04, -12.05],
      [-77.04, -12.04],
      [-77.05, -12.04],
      [-77.05, -12.05],
    ],
  ],
};
const valida = (): Record<string, unknown> => ({
  nombre: 'Parque de demostración',
  descripcion: 'Renovación del parque.',
  ejecutor: 'Constructora Demo S.A.',
  monto: { valor: 1500000.5, moneda: 'PEN' },
  plazo: { inicio: '2026-01-15', fin: '2026-12-31' },
  avance_pct: 40,
  area: cuadrado,
  estado: 'activa',
});
const opciones = {
  cuiPatron: CUI_PATRON_PE,
  limitesArea: { maxVertices: 500, maxKm2: 25 },
};
const errs = (cui: unknown, entrada: unknown, o = opciones) => {
  const r = validarObraEntrada(cui, entrada, o);
  return r.ok ? [] : r.errores.map((e) => `${e.codigo}@${e.puntero}`);
};

describe('validarObraEntrada (D-122, FR-002, FR-003)', () => {
  it('acepta una obra válida y aplica los valores por defecto', () => {
    const e = valida();
    delete e.estado;
    (e.monto as Record<string, unknown>).moneda = undefined;
    delete (e.monto as Record<string, unknown>).moneda;
    const r = validarObraEntrada('1234567', e, opciones);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.obra.estado).toBe('activa');
      expect(r.obra.monto.moneda).toBe('PEN');
      expect(r.obra.area.type).toBe('Polygon');
    }
  });

  it('devuelve todos los errores por campo a la vez', () => {
    const c = errs('12', {
      nombre: '',
      descripcion: 5,
      monto: { valor: -1, moneda: 'pen' },
      plazo: { inicio: '2026-12-31', fin: '2026-01-01' },
      avance_pct: 101,
      estado: 'borrada',
      area: null,
    });
    expect(c).toEqual(
      expect.arrayContaining([
        'cui_invalido@/cui',
        'fuera_de_rango@/nombre',
        'formato@/descripcion',
        'requerido@/ejecutor',
        'fuera_de_rango@/monto/valor',
        'moneda_invalida@/monto/moneda',
        'plazo_incoherente@/plazo/fin',
        'fuera_de_rango@/avance_pct',
        'valor_no_permitido@/estado',
        'formato@/area',
      ]),
    );
    expect(c.length).toBe(10);
  });

  it('CUI según el perfil de país: Perú y demostración', () => {
    expect(errs('1234567', valida())).toEqual([]);
    expect(errs('DEMO-0001', valida())).toEqual(['cui_invalido@/cui']);
    expect(errs('DEMO-0001', valida(), { ...opciones, cuiPatron: CUI_PATRON_DEMO })).toEqual([]);
    expect(errs('1234567', valida(), { ...opciones, cuiPatron: CUI_PATRON_DEMO })).toEqual([
      'cui_invalido@/cui',
    ]);
    expect(errs('12345678', valida())).toEqual(['cui_invalido@/cui']);
    expect(errs(1234567, valida())).toEqual(['cui_invalido@/cui']);
  });

  it('rechaza propiedades desconocidas y objetos mal formados', () => {
    expect(errs('1234567', { ...valida(), extra: 1 })).toEqual(['propiedad_desconocida@/extra']);
    expect(errs('1234567', 'x')).toEqual(['formato@']);
    expect(errs('1234567', { ...valida(), monto: 3 })).toEqual(['formato@/monto']);
  });

  it('plazo: fechas reales AAAA-MM-DD; fin igual al inicio es válido', () => {
    expect(
      errs('1234567', { ...valida(), plazo: { inicio: '2026-02-30', fin: '2026-03-01' } }),
    ).toEqual(['formato@/plazo/inicio']);
    expect(
      errs('1234567', { ...valida(), plazo: { inicio: '2026-05-01', fin: '2026-05-01' } }),
    ).toEqual([]);
  });

  it('moneda inválida', () => {
    expect(errs('1234567', { ...valida(), monto: { valor: 1, moneda: 'SOLES' } })).toEqual([
      'moneda_invalida@/monto/moneda',
    ]);
  });

  it('errores del área con puntero bajo /area', () => {
    const e = { ...valida(), area: { type: 'MultiPolygon', coordinates: [] } };
    expect(errs('1234567', e)).toEqual(['geometria_no_admitida@/area/type']);
  });

  it('formaCanonica y hashContenido son estables ante el orden de claves y los espacios', async () => {
    const a = validarObraEntrada('1234567', valida(), opciones);
    const reordenada = JSON.parse(
      JSON.stringify({
        estado: 'activa',
        area: cuadrado,
        avance_pct: 40,
        plazo: { fin: '2026-12-31', inicio: '2026-01-15' },
        monto: { moneda: 'PEN', valor: 1500000.5 },
        ejecutor: '  Constructora Demo S.A.  ',
        descripcion: 'Renovación del parque.',
        nombre: 'Parque de demostración',
      }),
    ) as unknown;
    const b = validarObraEntrada('1234567', reordenada, opciones);
    if (!a.ok || !b.ok) throw new Error('debían ser válidas');
    expect(formaCanonica(a.obra)).toBe(formaCanonica(b.obra));
    const h = await hashContenido(a.obra);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashContenido(b.obra)).toBe(h);
    const c = validarObraEntrada('1234567', { ...valida(), avance_pct: 41 }, opciones);
    if (!c.ok) throw new Error('debía ser válida');
    expect(await hashContenido(c.obra)).not.toBe(h);
  });

  it('la forma canónica ordena las claves en todos los niveles', () => {
    const r = validarObraEntrada('1234567', valida(), opciones);
    if (!r.ok) throw new Error('debía ser válida');
    const f = formaCanonica(r.obra);
    expect(f.startsWith('{"area":')).toBe(true);
    expect(f.indexOf('"avance_pct"')).toBeLessThan(f.indexOf('"descripcion"'));
    expect(f).not.toMatch(/\s(?=[{"])/);
  });

  it('mapea a columnas según data-model.md', () => {
    const r = validarObraEntrada('1234567', valida(), opciones);
    if (!r.ok) throw new Error('debía ser válida');
    const k = columnasObra(r.obra);
    expect(k.obras).toEqual({
      nombre: 'Parque de demostración',
      estado: 'activa',
      area: r.obra.area,
    });
    expect(k.fichas_obra).toEqual({
      que_se_construye: 'Renovación del parque.',
      ejecutor: 'Constructora Demo S.A.',
      monto: 1500000.5,
      moneda: 'PEN',
      plazo_inicio: '2026-01-15',
      plazo_fin: '2026-12-31',
      avance_pct: 40,
    });
  });
});

describe('interpretarIfMatch (D-122)', () => {
  it('lee la versión de un ETag fuerte', () => {
    expect(interpretarIfMatch('"3"')).toBe(3);
    expect(interpretarIfMatch(' "12" ')).toBe(12);
  });
  it.each(['3', '"0"', '"-1"', '"1.5"', 'W/"3"', '*', '"a"', '""', '"3", "4"', '', '"01"'])(
    'rechaza %j',
    (valor) => {
      expect(interpretarIfMatch(valor)).toBeNull();
    },
  );
});

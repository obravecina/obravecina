import { describe, expect, it } from 'vitest';
import { armarInstantanea, type EntradaInstantanea } from '@obravecina/domain';
import { conVistaPrevia, escaparHtml, etiquetasOg } from './og.js';

/** 007 FR-016, D-101: etiquetas de la vista previa en redes, con escape HTML. */
const AHORA = new Date('2026-12-19T15:00:00Z');

function inst(nombre: string, conFoto: boolean) {
  const entrada: EntradaInstantanea = {
    obra: { cui: 'DEMO-0001', nombre, estado: 'activa', municipalidad: 'Muni "Demo" & Cía' },
    ficha: null,
    resultados: {
      obra: { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null },
      puntos: {},
    },
    temas: [],
    puntos: [{ id: 'p1', codigo: 'K7MPQ2RX', nombre: 'Entrada', estado: 'activo' }],
    fotos: conFoto
      ? [
          { puntoId: 'p1', clave: 'A'.repeat(22), capturadaEn: new Date('2026-12-01T10:00:00Z') },
          { puntoId: 'p1', clave: 'B'.repeat(22), capturadaEn: new Date('2026-12-10T10:00:00Z') },
        ]
      : [],
    respuestas: [],
    preguntasFrecuentes: [],
  };
  return armarInstantanea(entrada, AHORA, { minimoPublicar: 10, rachaMinSemanas: 2 });
}

describe('FR-016: og.ts', () => {
  it('escapa HTML en el nombre de la obra (<script>)', () => {
    const html = etiquetasOg(inst('<script>alert(1)</script>', true), 'https://o.example');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(escaparHtml(`"'&<>`)).toBe('&quot;&#39;&amp;&lt;&gt;');
  });

  it('og:image es la ampliada del último cuadro, con URL absoluta', () => {
    const html = etiquetasOg(inst('Obra', true), 'https://o.example/');
    expect(html).toContain(
      `content="https://o.example/api/v1/publica/imagenes/${'B'.repeat(22)}-1280.webp"`,
    );
    expect(html).toContain('summary_large_image');
  });

  it('una obra sin fotos no lleva og:image', () => {
    const html = etiquetasOg(inst('Obra', false), 'https://o.example');
    expect(html).not.toContain('og:image');
    expect(html).toContain('og:title');
    expect(html).toContain('name="twitter:card" content="summary"');
  });

  it('inserta antes de </head> y deja intacto un HTML sin </head>', () => {
    const i = inst('Obra', true);
    const con = conVistaPrevia(
      '<html><head><title>x</title></head><body></body></html>',
      i,
      'https://o',
    );
    expect(con.indexOf('og:title')).toBeLessThan(con.indexOf('</head>'));
    expect(conVistaPrevia('<html></html>', i, 'https://o')).toBe('<html></html>');
  });
});

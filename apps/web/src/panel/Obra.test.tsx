// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n, type Idioma } from '../i18n/index.js';
import { Obra } from './Obra.js';
import { codigoInsercion } from './insertar.js';

/** 007 T034: código de inserción listo para copiar en la pantalla de la obra del panel. */

const OBRA = '00000000-0000-4000-8000-000000000011';

function vista(extra: Record<string, unknown> = {}) {
  return {
    obra: { id: OBRA, nombre: 'Parque de demostración' },
    base: 0,
    pocasOpiniones: true,
    promedio: null,
    contadores: { fotos: 0, comentarios: 0, preguntas: 0, propuestas: 0 },
    puntosSinFotos: [],
    grupoAdvertencia: null,
    ...extra,
  };
}

function montar(datos: unknown, idioma: Idioma = 'es') {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(datos), { status: 200 }));
  return render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <Obra obraId={OBRA} rol="moderacion" />
    </I18nextProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async () => {}) } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('007 T034: código de inserción', () => {
  it('muestra una caja de texto con el iframe, con el title en el idioma de la interfaz', async () => {
    montar(vista({ cuiPublico: 'DEMO-0001' }));
    const caja = (await screen.findByLabelText('Código de inserción')) as HTMLTextAreaElement;
    expect(caja.readOnly).toBe(true);
    expect(caja.value).toContain(
      `src="${window.location.origin}/insertar/obras/DEMO-0001?lang=es"`,
    );
    expect(caja.value).toContain('title="ObraVecina: time-lapse y ánimo del barrio de la obra"');
    expect(caja.value).toContain(
      'sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"',
    );
    expect(caja.value).not.toContain('allow-same-origin');
    expect(caja.value.split('\n')).toHaveLength(1);
  });

  it('en inglés, el title y lang=en salen del catálogo en inglés', async () => {
    montar(vista({ cuiPublico: 'DEMO-0001' }), 'en');
    const caja = (await screen.findByLabelText('Embed code')) as HTMLTextAreaElement;
    expect(caja.value).toContain('?lang=en"');
    expect(caja.value).toContain('title="ObraVecina: work time-lapse and neighborhood mood"');
  });

  it('copiar escribe el código en el portapapeles y avisa', async () => {
    montar(vista({ cuiPublico: 'DEMO-0001' }));
    const caja = (await screen.findByLabelText('Código de inserción')) as HTMLTextAreaElement;
    fireEvent.click(screen.getByRole('button', { name: 'Copiar código' }));
    expect(await screen.findByText('Código copiado.')).toBeTruthy();
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(caja.value);
  });

  it('una obra sin página pública no muestra el código', async () => {
    montar(vista());
    await screen.findByRole('heading', { name: 'Parque de demostración' });
    expect(screen.queryByLabelText('Código de inserción')).toBeNull();
  });
});

describe('009 T082: enlaces a la configuración', () => {
  it('la obra enlaza a su configuración y cada punto a la suya', async () => {
    const PUNTO = '00000000-0000-4000-8000-000000000021';
    montar(vista({ puntosSinFotos: [{ puntoId: PUNTO, nombre: 'Entrada', ultimaFoto: null }] }));
    const obra = await screen.findByRole('link', { name: 'Configuración de la obra' });
    expect(obra.getAttribute('href')).toBe(`/panel/obras/${OBRA}/configuracion`);
    const punto = screen.getByRole('link', { name: 'Configuración del punto' });
    expect(punto.getAttribute('href')).toBe(`/panel/obras/${OBRA}/puntos/${PUNTO}/configuracion`);
  });
});

describe('codigoInsercion', () => {
  it('escapa el título y el CUI para que no rompan el atributo', () => {
    const html = codigoInsercion({
      origen: 'https://app.example',
      cui: 'A B"C',
      lang: 'es',
      titulo: 'Obra "x" <y> & z',
    });
    expect(html).toContain('title="Obra &quot;x&quot; &lt;y&gt; &amp; z"');
    expect(html).toContain('src="https://app.example/insertar/obras/A%20B%22C?lang=es"');
  });
});

// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { Panel } from './Panel.js';
import { Preguntas } from './Preguntas.js';
import { seccionActual } from './seccion.js';

/** 010 Lote 5: NavPildoras, chip de dato oculto y borrador de IA en el panel (FR-025, FR-026). */

const OBRA = '00000000-0000-4000-8000-000000000011';
const CASO = {
  id: 'c1',
  via: 'consulta',
  marca: null,
  barrera: null,
  estado: 'abierto',
  idioma: 'es',
  idiomaNoSoportado: false,
  requierePersona: false,
  vencido: false,
  prioridad: 1,
  pregunta: 'Mi vecino [dato oculto] pregunta por el avance',
  creadoEn: '2026-12-01T10:00:00Z',
};

function respuestas(rutas: Record<string, unknown>) {
  vi.stubGlobal('fetch', async (url: string) => {
    const clave = Object.keys(rutas).find((k) => url.endsWith(k));
    return clave === undefined
      ? new Response('{}', { status: 404 })
      : new Response(JSON.stringify(rutas[clave]), { status: 200 });
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('FR-025: NavPildoras del panel', () => {
  it('FR-025: marca la sección actual con aria-current="page"', async () => {
    respuestas({
      '/panel/sesion': { rol: 'administracion', venceEn: '2099-01-01T00:00:00Z' },
      '/panel/obras': [],
    });
    render(
      <I18nextProvider i18n={crearI18n('es')}>
        <Panel ruta="/panel/configuracion" />
      </I18nextProvider>,
    );
    const nav = await screen.findByRole('navigation', { name: 'Navegación del panel' });
    const actuales = [...nav.querySelectorAll('[aria-current="page"]')];
    expect(actuales).toHaveLength(1);
    expect(actuales[0]?.getAttribute('href')).toBe('/panel/configuracion');
  });

  it('FR-025: las obras y el resto de rutas caen en su sección, la más larga gana', () => {
    const enlaces = [
      { href: '/panel' },
      { href: '/panel/configuracion' },
      { href: '/panel/configuracion/preguntas' },
    ];
    expect(seccionActual(`/panel/obras/${OBRA}/fotos`, enlaces)).toBe('/panel');
    expect(seccionActual('/panel/configuracion/', enlaces)).toBe('/panel/configuracion');
    expect(seccionActual('/panel/configuracion/preguntas', enlaces)).toBe(
      '/panel/configuracion/preguntas',
    );
  });
});

describe('FR-025: marcador de dato oculto en preguntas', () => {
  it('FR-025: el texto con [dato oculto] se muestra con ChipDatoOculto', async () => {
    respuestas({
      '/casos/totales': {
        porEstado: { abierto: 1 },
        porVia: {},
        derivadosPorBarrera: {},
        vencidos: 0,
      },
      '/casos': [CASO],
    });
    render(
      <I18nextProvider i18n={crearI18n('es')}>
        <Preguntas obraId={OBRA} rol="moderacion" />
      </I18nextProvider>,
    );
    const chip = await screen.findByLabelText('Dato oculto');
    expect(chip.textContent).toBe('[dato oculto]');
    expect(chip.className).toContain('chip-oculto');
  });
});

describe('FR-026: borrador de IA', () => {
  it('FR-026: muestra la insignia de IA, el modelo y la fecha, sin fuentes, citas ni verificación', async () => {
    respuestas({
      '/casos/totales': {
        porEstado: { abierto: 1 },
        porVia: {},
        derivadosPorBarrera: {},
        vencidos: 0,
      },
      '/casos': [CASO],
      '/panel/casos/c1': {
        ...CASO,
        borrador: {
          id: 'b1',
          texto: 'Borrador de ejemplo',
          idioma: 'es',
          fueraDeTema: false,
          idiomaNoSoportado: false,
          modelo: 'modelo-demo',
          creadoEn: '2026-12-02T10:00:00Z',
        },
        respuestas: [],
        ficha: null,
        puedeBorrador: true,
      },
    });
    render(
      <I18nextProvider i18n={crearI18n('es')}>
        <Preguntas obraId={OBRA} rol="administracion" />
      </I18nextProvider>,
    );
    (await screen.findByRole('button', { name: 'Abrir' })).click();
    expect(await screen.findByText('Borrador de IA')).toBeTruthy();
    expect(screen.getByText(/Modelo: modelo-demo/)).toBeTruthy();
    expect(screen.getByText(/Generado el/)).toBeTruthy();
    const cuerpo = document.body.textContent ?? '';
    expect(cuerpo).not.toMatch(/fuentes|citas|verificad/i);
  });
});

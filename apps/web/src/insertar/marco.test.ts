// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { idiomaDelMarco, montar, puntoInicial } from './main.js';

/** FR-012, FR-013: el marco insertable (contracts/insertar.md). */

const vista = {
  obra: { cui: 'DEMO-0001', nombre: 'Obra <b>demo</b>', estado: 'activa', municipalidad: 'Muni' },
  resultado: {
    ventana: 'ultimas_4_semanas',
    base: 0,
    pocasOpiniones: true,
    promedio: null,
    temasTop: null,
  },
  puntos: [
    {
      codigo: 'K7MPQ2RX',
      nombre: 'Entrada',
      total: 2,
      ultimo: { clave: 'A'.repeat(22), capturadaEn: '2026-12-01T15:00:00Z' },
    },
    {
      codigo: 'H4TWN8CE',
      nombre: 'Esquina',
      total: 3,
      ultimo: { clave: 'B'.repeat(22), capturadaEn: '2026-12-10T15:00:00Z' },
    },
  ],
  respuestas: [
    {
      id: 'r1',
      publicadaEn: '2026-12-05T15:00:00Z',
      texto: { texto: 'Ya reparamos', idioma: 'es' },
    },
  ],
};

const cuadros = (n: number) => ({
  cuadros: Array.from({ length: n }, (_, i) => ({
    clave: String.fromCharCode(67 + i).repeat(22),
    capturadaEn: `2026-12-0${n - i}T15:00:00Z`,
  })),
});

function pedidor(v: unknown = vista, c: unknown = cuadros(2)) {
  const llamadas: string[] = [];
  const pedir = vi.fn((url: string | URL | Request) => {
    const u = String(url);
    llamadas.push(u);
    const cuerpo = u.includes('/cuadros') ? c : v;
    return Promise.resolve(new Response(JSON.stringify(cuerpo), { status: 200 }));
  }) as unknown as typeof fetch;
  return { pedir, llamadas };
}

let raiz: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '<div id="marco"></div>';
  raiz = document.getElementById('marco') as HTMLElement;
});

const opciones = (consulta: string, pedir: typeof fetch, navegador: string[] = ['es-PE']) => ({
  consulta,
  cui: 'DEMO-0001',
  navegador,
  pedir,
  reducido: true,
});

describe('FR-012: punto con el que abre el marco', () => {
  it('sin `punto` abre el de la foto más reciente', async () => {
    const { pedir, llamadas } = pedidor();
    await montar(raiz, opciones('', pedir));
    expect(llamadas.some((u) => u.includes('/puntos/H4TWN8CE/cuadros'))).toBe(true);
    expect((raiz.querySelector('select') as HTMLSelectElement).value).toBe('H4TWN8CE');
  });

  it('con `punto=K7MPQ2RX` abre ese', async () => {
    const { pedir, llamadas } = pedidor();
    await montar(raiz, opciones('?punto=K7MPQ2RX', pedir));
    expect(llamadas.some((u) => u.includes('/puntos/K7MPQ2RX/cuadros'))).toBe(true);
    expect((raiz.querySelector('select') as HTMLSelectElement).value).toBe('K7MPQ2RX');
  });

  it('con un `punto` inválido o de otra obra abre el por defecto', () => {
    expect(puntoInicial(vista.puntos, 'ZZZZZZZZ')?.codigo).toBe('H4TWN8CE');
    expect(puntoInicial(vista.puntos, '<script>')?.codigo).toBe('H4TWN8CE');
    expect(puntoInicial(vista.puntos, null)?.codigo).toBe('H4TWN8CE');
    expect(puntoInicial([], 'K7MPQ2RX')).toBeUndefined();
  });

  it('el selector es un <select> nativo con un <label>', async () => {
    const { pedir } = pedidor();
    await montar(raiz, opciones('', pedir));
    const select = raiz.querySelector('select');
    expect(select?.tagName).toBe('SELECT');
    expect(select?.options).toHaveLength(2);
    expect(raiz.querySelector(`label[for="${select?.id}"]`)).not.toBeNull();
  });
});

describe('FR-013: idioma del marco', () => {
  it('`lang=en` en inglés y `lang=es` en español', async () => {
    const en = pedidor();
    await montar(raiz, opciones('?lang=en', en.pedir, ['es-PE']));
    expect(raiz.textContent).toContain('See the full work page');
    expect(en.llamadas[0]).toContain('?lang=en');
    const es = pedidor();
    await montar(raiz, opciones('?lang=es', es.pedir, ['en-US']));
    expect(raiz.textContent).toContain('Ver la obra completa');
    expect(es.llamadas[0]).toContain('?lang=es');
  });

  it('sin `lang` sigue a navigator.language', () => {
    expect(idiomaDelMarco('', ['es-PE'])).toBe('es');
    expect(idiomaDelMarco('', ['en-US'])).toBe('en');
    expect(idiomaDelMarco('', ['fr'])).toBe('en');
    expect(idiomaDelMarco('?lang=xx', ['es'])).toBe('es');
  });
});

describe('FR-012: contenido del marco', () => {
  it('el enlace a la obra completa abre en otra pestaña con noopener', async () => {
    const { pedir } = pedidor();
    await montar(raiz, opciones('?lang=en', pedir));
    const a = raiz.querySelector('a') as HTMLAnchorElement;
    expect(a.getAttribute('href')).toBe('/obras/DEMO-0001?lang=en');
    expect(a.target).toBe('_blank');
    expect(a.rel).toBe('noopener');
  });

  it('pinta el texto antes que las imágenes', async () => {
    let soltar: (r: Response) => void = () => undefined;
    const pedir = vi.fn((url: string | URL | Request) =>
      String(url).includes('/cuadros')
        ? new Promise<Response>((r) => {
            soltar = r;
          })
        : Promise.resolve(new Response(JSON.stringify(vista), { status: 200 })),
    ) as unknown as typeof fetch;
    const listo = montar(raiz, opciones('', pedir));
    await vi.waitFor(() => expect(raiz.querySelector('h1')).not.toBeNull());
    expect(raiz.querySelector('img')).toBeNull();
    expect(raiz.textContent).toContain('Ya reparamos');
    soltar(new Response(JSON.stringify(cuadros(2)), { status: 200 }));
    await listo;
    expect(raiz.querySelectorAll('img')).toHaveLength(2);
  });

  it('el nombre de la obra se pinta como texto, nunca como HTML', async () => {
    const { pedir } = pedidor();
    await montar(raiz, opciones('', pedir));
    expect(raiz.querySelector('h1')?.textContent).toBe('Obra <b>demo</b>');
    expect(raiz.querySelector('h1 b')).toBeNull();
  });

  it('las imágenes llevan alt, width/height y los cuadros no iniciales son lazy', async () => {
    const { pedir } = pedidor(vista, cuadros(3));
    await montar(raiz, opciones('', pedir));
    const imgs = [...raiz.querySelectorAll('img')];
    expect(imgs).toHaveLength(3);
    for (const img of imgs) {
      expect(img.alt).toMatch(/Esquina, /);
      expect(img.width).toBe(480);
      expect(img.height).toBe(360);
    }
    expect(imgs.filter((i) => i.loading === 'lazy')).toHaveLength(2);
    expect(raiz.querySelectorAll('img:not([hidden])')).toHaveLength(1);
  });

  it('con movimiento reducido no arranca solo y las flechas recorren los cuadros', async () => {
    const { pedir } = pedidor(vista, cuadros(3));
    await montar(raiz, opciones('', pedir));
    const grupo = raiz.querySelector('[role="group"]') as HTMLElement;
    const visible = () => [...raiz.querySelectorAll('img')].findIndex((i) => !i.hidden);
    expect(visible()).toBe(2);
    grupo.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(visible()).toBe(1);
    expect(raiz.querySelector('[aria-live="polite"]')?.textContent).toContain('2');
    grupo.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(visible()).toBe(2);
  });

  it('un punto sin fotos dice que todavía no hay fotos', async () => {
    const sin = { ...vista, puntos: [{ ...vista.puntos[0], total: 0, ultimo: null }] };
    const { pedir } = pedidor(sin);
    await montar(raiz, opciones('?lang=en', pedir));
    expect(raiz.textContent).toContain('There are no photos of this spot yet');
  });

  it('una obra inexistente muestra «No encontramos esta obra»', async () => {
    const pedir = vi.fn(() =>
      Promise.resolve(new Response('{}', { status: 404 })),
    ) as unknown as typeof fetch;
    await montar(raiz, opciones('', pedir));
    expect(raiz.textContent).toContain('No encontramos esta obra');
  });
});

describe('principio IX: ningún texto fijo fuera del extracto generado', () => {
  it('main.ts y reproductor.ts no tienen texto visible entre comillas fuera de claves', () => {
    for (const archivo of ['main.ts', 'reproductor.ts']) {
      const fuente = readFileSync(resolve(process.cwd(), 'apps/web/src/insertar', archivo), 'utf8');
      // Todo `textContent`/`alt`/`aria-label` sale de `t(...)` o de datos de la API.
      expect(fuente).not.toMatch(/textContent\s*=\s*['"][^'"]*[A-Za-zÁ-ú]{3}/);
      expect(fuente).not.toMatch(/el\('[a-z0-9]+',\s*['"`]/);
    }
  });
});

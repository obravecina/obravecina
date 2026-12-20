// @vitest-environment happy-dom
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n, type Idioma } from '../i18n/index.js';
import { IDBFactory } from 'fake-indexeddb';
import { Denuncia } from '../caso/Denuncia.js';
import { Emergencia } from '../caso/Emergencia.js';
import { MisCasos } from '../caso/MisCasos.js';
import { Preguntar } from '../caso/Preguntar.js';
import { PreguntasFrecuentes as PreguntasFrecuentesCaso } from '../caso/PreguntasFrecuentes.js';
import { Pendientes } from '../cola/Pendientes.js';
import { Opinion } from '../opinion/Opinion.js';
import { AvisoPrivacidad, PaginaPrivacidad } from '../privacidad/AvisoPrivacidad.js';
import { MisPropuestas } from '../propuesta/MisPropuestas.js';
import { ComoFunciona } from '../como/ComoFunciona.js';
import { Inicio } from '../inicio/Inicio.js';
import { PaginaObra } from './PaginaObra.js';

/**
 * 007 SC-005 y SC-001: axe sobre la página completa en ES y EN, y una comprobación automática de
 * que `PaginaObra` no arrastra el mapa, ONNX ni el panel en su carga inicial.
 */

// `axe-core` es dependencia de `@axe-core/playwright`, no de `apps/web`: se resuelve desde ahí.
const requerir = createRequire(createRequire(import.meta.url).resolve('@axe-core/playwright'));
const axe = requerir('axe-core') as {
  run: (
    contexto: Element,
    opciones: object,
  ) => Promise<{
    violations: { id: string; impact?: string | null; nodes: { target: unknown }[] }[];
  }>;
};

const clave = (n: number) => String(n).padStart(22, 'A');
const SIN = { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null };

const VISTA = {
  obra: {
    cui: 'DEMO-0001',
    nombre: 'Parque de demostración',
    estado: 'activa',
    municipalidad: 'Municipalidad de Demostración',
  },
  ficha: {
    queSeConstruye: 'Mejoramiento del parque',
    ejecutor: 'Consorcio Ejemplo',
    monto: 1_250_000,
    moneda: 'PEN',
    plazoInicio: '2026-03-01',
    plazoFin: '2027-02-28',
    avancePct: 42.5,
    fuente: 'Datos de demostración',
    datosAl: '2026-12-01T17:00:00.000Z',
  },
  resultado: {
    ventana: 'ultimas_4_semanas',
    base: 25,
    pocasOpiniones: false,
    promedio: 4.2,
    distribucion: [1, 2, 3, 9, 10],
    temasTop: [{ tema: 'Ruido', cantidad: 9 }],
  },
  puntos: [
    {
      codigo: 'K7MPQ2RX',
      nombre: 'Entrada principal',
      estado: 'activo',
      resultado: SIN,
      total: 2,
      ultimo: { clave: clave(2), capturadaEn: '2026-12-14T15:00:00.000Z' },
    },
    {
      codigo: 'Z3VFB6JY',
      nombre: 'Esquina',
      estado: 'activo',
      resultado: SIN,
      total: 0,
      ultimo: null,
    },
  ],
  respuestas: [
    {
      id: 'r1',
      publicadaEn: '2026-12-10T15:00:00.000Z',
      texto: { texto: 'Ya se riega la calle.', idioma: 'es', etiqueta: null },
    },
  ],
  preguntasFrecuentes: [
    {
      id: 'q1',
      pregunta: { texto: '¿Hasta cuándo dura la obra?', idioma: 'es', etiqueta: null },
      respuesta: { texto: 'Hasta febrero de 2027.', idioma: 'es', etiqueta: null },
    },
  ],
  metas: [{ tipo: 'racha_semanas', valor: 3 }],
  generadaEn: '2026-12-19T15:00:00.000Z',
};

function montar(idioma: Idioma) {
  const ejecutar = (async () =>
    new Response(JSON.stringify(VISTA), { status: 200 })) as unknown as typeof fetch;
  return render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <PaginaObra cui="DEMO-0001" ejecutar={ejecutar} />
    </I18nextProvider>,
  );
}

beforeEach(() => {
  window.matchMedia = ((q: string) => ({
    matches: q.includes('prefers-reduced-motion'),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

describe('SC-005: accesibilidad de la página completa', () => {
  for (const idioma of ['es', 'en'] as const) {
    it(`axe no halla violaciones críticas ni serias (${idioma})`, async () => {
      const { container } = montar(idioma);
      await screen.findByRole('heading', { level: 1, name: 'Parque de demostración' });
      // Las metas se cargan de forma diferida: se espera a que estén.
      await screen.findByText(/\b3\b.*(semanas|weeks)/i);
      const resultado = await axe.run(container, {
        // happy-dom no calcula estilos ni diseño: el contraste y las regiones se revisan en el navegador.
        rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
      });
      const graves = resultado.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious',
      );
      expect(graves.map((v) => `${v.id}: ${JSON.stringify(v.nodes.map((n) => n.target))}`)).toEqual(
        [],
      );
    });
  }
});

describe('010 SC-002: accesibilidad de la portada y de la guía', () => {
  const OBRAS = {
    obras: [
      {
        cui: '1000001',
        nombre: 'Parque de demostración',
        estado: 'activa',
        municipalidad: 'Municipalidad de Demostración',
        demostracion: true,
        puntos: 2,
        ultimaFotoEn: '2026-12-12T15:00:00.000Z',
        generadaEn: '2026-12-19T15:00:00.000Z',
      },
    ],
    siguiente: '1000001',
  };
  const ejecutar = (async () =>
    new Response(JSON.stringify(OBRAS), { status: 200 })) as unknown as typeof fetch;
  const REGLAS = { 'color-contrast': { enabled: false }, region: { enabled: false } };

  for (const idioma of ['es', 'en'] as const) {
    it(`Inicio: axe no halla violaciones críticas ni serias (${idioma})`, async () => {
      const { container } = render(
        <I18nextProvider i18n={crearI18n(idioma)}>
          <Inicio ejecutar={ejecutar} />
        </I18nextProvider>,
      );
      await screen.findByText('Parque de demostración');
      const resultado = await axe.run(container, { rules: REGLAS });
      const graves = resultado.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious',
      );
      expect(graves.map((v) => `${v.id}: ${JSON.stringify(v.nodes.map((n) => n.target))}`)).toEqual(
        [],
      );
    });

    it(`ComoFunciona: axe no halla violaciones críticas ni serias (${idioma})`, async () => {
      const { container } = render(
        <I18nextProvider i18n={crearI18n(idioma)}>
          <ComoFunciona ejecutar={ejecutar} />
        </I18nextProvider>,
      );
      await screen.findByText('Parque de demostración');
      const resultado = await axe.run(container, { rules: REGLAS });
      const graves = resultado.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious',
      );
      expect(graves.map((v) => `${v.id}: ${JSON.stringify(v.nodes.map((n) => n.target))}`)).toEqual(
        [],
      );
    });
  }
});

describe('010 FR-024, SC-002: accesibilidad del resto de vistas públicas', () => {
  const sinRed = (async () => new Response('[]', { status: 200 })) as unknown as typeof fetch;
  const REGLAS = { 'color-contrast': { enabled: false }, region: { enabled: false } };
  const NO = () => undefined;
  // `Preguntar` lee la ficha guardada del navegador con el `indexedDB` global.
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const vistas: Record<string, () => React.ReactElement> = {
    preguntar: () => <Preguntar cui="1234567" ejecutar={sinRed} />,
    'preguntas frecuentes': () => <PreguntasFrecuentesCaso cui="1234567" ejecutar={sinRed} />,
    'mis casos': () => <MisCasos fabrica={new IDBFactory()} ejecutar={sinRed} />,
    denuncia: () => <Denuncia cui="1234567" alSeguir={NO} alVolver={NO} ejecutar={sinRed} />,
    emergencia: () => <Emergencia cui="1234567" alSeguir={NO} alVolver={NO} ejecutar={sinRed} />,
    opinión: () => <Opinion capturaId={null} municipalidadId={undefined} />,
    'aviso de privacidad': () => <AvisoPrivacidad horas={24} onAceptar={NO} />,
    privacidad: () => <PaginaPrivacidad />,
    pendientes: () => <Pendientes fabrica={new IDBFactory()} />,
    'mis propuestas': () => <MisPropuestas fabrica={new IDBFactory()} ejecutar={sinRed} />,
  };
  for (const idioma of ['es', 'en'] as const) {
    for (const [nombre, vista] of Object.entries(vistas)) {
      it(`${nombre}: axe no halla violaciones críticas ni serias (${idioma})`, async () => {
        const { container } = render(
          <I18nextProvider i18n={crearI18n(idioma)}>{vista()}</I18nextProvider>,
        );
        await new Promise((r) => setTimeout(r, 20));
        const resultado = await axe.run(container, { rules: REGLAS });
        const graves = resultado.violations.filter(
          (v) => v.impact === 'critical' || v.impact === 'serious',
        );
        expect(
          graves.map((v) => `${v.id}: ${JSON.stringify(v.nodes.map((n) => n.target))}`),
        ).toEqual([]);
      });
    }
  }
});

/** Importaciones estáticas de un archivo (no cuenta `import()` diferidos). */
function importacionesEstaticas(archivo: string): string[] {
  const fuente = readFileSync(archivo, 'utf8');
  const especificadores = [
    ...fuente.matchAll(/^\s*(?:import|export)\s[^;]*?\sfrom\s+['"]([^'"]+)['"]/gm),
    ...fuente.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm),
  ];
  return especificadores.map((m) => m[1] ?? '');
}

function resolverRelativa(desde: string, especificador: string): string | undefined {
  const base = resolve(dirname(desde), especificador.replace(/\.js$/, ''));
  return ['.tsx', '.ts', '/index.tsx', '/index.ts'].map((x) => base + x).find((r) => existsSync(r));
}

describe('SC-001: PaginaObra no trae el mapa, ONNX ni el panel en la carga inicial', () => {
  it('ninguna importación estática de PaginaObra.tsx llega a ellos', () => {
    const entrada = resolve(process.cwd(), 'apps/web/src/publica/PaginaObra.tsx');
    const vistos = new Set<string>();
    const paquetes = new Set<string>();
    const pendientes = [entrada];
    while (pendientes.length > 0) {
      const archivo = pendientes.pop() as string;
      if (vistos.has(archivo)) continue;
      vistos.add(archivo);
      for (const esp of importacionesEstaticas(archivo)) {
        if (esp.startsWith('.')) {
          const destino = resolverRelativa(archivo, esp);
          if (destino) pendientes.push(destino);
        } else {
          paquetes.add(esp);
        }
      }
    }
    const archivos = [...vistos].map((a) => a.replace(`${process.cwd()}/`, ''));
    expect(archivos.filter((a) => /\/(panel|mapa|difuminado)\//.test(a))).toEqual([]);
    expect([...paquetes].filter((p) => /onnxruntime|maplibre|pmtiles|edge-blur/.test(p))).toEqual(
      [],
    );
    // La entrada sí está dentro del conjunto (la prueba no pasa en vacío).
    expect(archivos).toContain('apps/web/src/publica/PaginaObra.tsx');
    expect(archivos.length).toBeGreaterThan(3);
  });

  it('Metas se carga de forma diferida, no con una importación estática', () => {
    const fuente = readFileSync(
      resolve(process.cwd(), 'apps/web/src/publica/PaginaObra.tsx'),
      'utf8',
    );
    expect(fuente).toMatch(/lazy\(\(\) => import\('\.\/Metas\.js'\)\)/);
  });
});

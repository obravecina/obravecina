import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  IdentidadEnMemoria,
  NotificadorNulo,
  ProveedorClavesEnMemoria,
  RegistroCronEnMemoria,
  RelojFijo,
  LlmFija,
  RepositorioCapturasEnMemoria,
  RepositorioCasosEnMemoria,
  RepositorioDetectoresEnMemoria,
  RepositorioGruposEnMemoria,
  RepositorioHuellasEnMemoria,
  RepositorioOpinionesEnMemoria,
  RepositorioPuntosEnMemoria,
  RepositorioResultadosEnMemoria,
  RepositorioTemasEnMemoria,
  crearOrigenPedidoLocal,
} from '@obravecina/adapters-local';
import { conFallbackSpa, crearApp, leerIndiceSpa } from './app.js';
import { opcionesDeArranque } from './arranque.js';
import { ErrorConfiguracion, type Contenedor } from './contenedor.js';
import {
  rutasQueRegistrarianElCuerpo,
  type EntradaRegistro,
} from './middleware/sin-registro-de-cuerpo.js';
import { montar } from './rutas/v1/prueba-apoyo.js';

/** T024: API bajo /api, cabeceras de seguridad y errores RFC 9457 (001/research.md D-01 y D-02). */
const BACKEND = 'https://backend-de-prueba.example';

function app() {
  return crearApp({ urlBackend: BACKEND });
}

describe('API', () => {
  it('responde en /api/salud', async () => {
    const res = await app().request('/api/salud');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ estado: 'ok' });
  });

  it('no responde fuera de /api', async () => {
    const res = await app().request('/salud');
    expect(res.status).toBe(404);
  });

  it('envía las cabeceras de seguridad', async () => {
    const res = await app().request('/api/salud');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('strict-transport-security')).toMatch(/max-age=\d+/);
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
  });

  it('la CSP permite el backend en connect-src y nada de terceros', async () => {
    const res = await app().request('/api/salud');
    const csp = res.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toMatch(new RegExp(`connect-src 'self' ${BACKEND.replaceAll('.', '\\.')}`));
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(csp).not.toContain('*');
    expect(csp).not.toMatch(/script-src[^;]*https?:/);
    expect(csp).not.toMatch(/connect-src[^;]*https?:\/\/(?!backend-de-prueba\.example)/);
  });

  it('aísla el origen para los hilos de WASM (D-35)', async () => {
    const res = await app().request('/api/salud');
    expect(res.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(res.headers.get('cross-origin-embedder-policy')).toBe('credentialless');
  });

  it('sin URL de backend, connect-src queda en self', async () => {
    const res = await crearApp().request('/api/salud');
    const csp = res.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("connect-src 'self'");
  });

  it('una ruta que no existe responde un Problema (RFC 9457)', async () => {
    const res = await app().request('/api/no-existe');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    const cuerpo = (await res.json()) as Record<string, unknown>;
    expect(cuerpo).toMatchObject({ status: 404, codigo: 'no_encontrado' });
    expect(typeof cuerpo.title).toBe('string');
  });

  it('un error interno responde un Problema sin detalles internos', async () => {
    const conError = app();
    // La app ya tiene basePath('/api'): la ruta se registra sin el prefijo.
    conError.get('/prueba-error', () => {
      throw new Error('detalle interno que no debe salir');
    });
    const res = await conError.request('/api/prueba-error');
    expect(res.status).toBe(500);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    const texto = await res.text();
    expect(texto).not.toContain('detalle interno');
    expect(JSON.parse(texto)).toMatchObject({ status: 500, codigo: 'error_interno' });
  });
});

describe('API con /api/cron montado (ADR 0009)', () => {
  it('sin cron en las opciones, /api/cron no existe', async () => {
    const res = await app().request('/api/cron', { method: 'POST' });
    expect(res.status).toBe(404);
  });

  it('con cron en las opciones, /api/cron pide el secreto', async () => {
    const a = crearApp({
      cron: {
        secreto: 'secreto-de-prueba',
        reloj: { ahora: () => new Date('2026-12-15T13:00:00Z') },
        registro: new RegistroCronEnMemoria(),
        tareas: [],
      },
    });
    expect((await a.request('/api/cron', { method: 'POST' })).status).toBe(401);
    const res = await a.request('/api/cron', {
      method: 'POST',
      headers: { 'X-Cron-Secret': 'secreto-de-prueba' },
    });
    expect(res.status).toBe(200);
  });
});

describe('rutas de capturas sin registro del cuerpo (FR-004)', () => {
  const UBICACION = { lat: -12.098765, lng: -77.031234, precision: 7.25 };
  const PREFIJO = '/api/v1/capturas';

  /** La app con las rutas /v1 montadas sobre adaptadores en memoria. */
  function appConRegistro(): { a: ReturnType<typeof crearApp>; entradas: EntradaRegistro[] } {
    const { app: a, entradas } = montar();
    return { a, entradas };
  }

  it('FR-004: las tres rutas /v1/capturas* están montadas', () => {
    const finales = appConRegistro()
      .a.routes.filter((r) => r.path.startsWith(PREFIJO) && r.method === 'POST')
      .map((r) => r.path);
    expect(new Set(finales)).toEqual(
      new Set([`${PREFIJO}/disponibilidad`, PREFIJO, `${PREFIJO}/:id/confirmar`]),
    );
  });

  it('FR-004: toda ruta /v1/capturas* lleva sinRegistroDeCuerpo() y no abre el mensaje', () => {
    expect(rutasQueRegistrarianElCuerpo(appConRegistro().a.routes, PREFIJO)).toEqual([]);
  });

  it('FR-004: ninguna ruta /v1/capturas* anota algo del cuerpo, aunque falle', async () => {
    const { a, entradas } = appConRegistro();
    const finales = a.routes.filter(
      (r) => r.path.startsWith(PREFIJO) && !r.path.endsWith('*') && r.method !== 'ALL',
    );
    for (const r of finales) {
      const ruta = r.path.replace(/:[^/]+/g, '00000000-0000-4000-8000-000000000000');
      await a.request(ruta, {
        method: r.method,
        headers: { 'Content-Type': 'application/json' },
        ...(r.method !== 'GET' && { body: JSON.stringify(UBICACION) }),
      });
    }
    const texto = JSON.stringify(entradas);
    for (const valor of ['12.098765', '77.031234', '7.25']) expect(texto).not.toContain(valor);
  });
});

describe('rutas de casos (006 T044)', () => {
  const PREFIJO = '/api/v1/casos';

  it('FR-001: POST /v1/casos, POST /v1/casos/estado y GET /v1/obras/:cui/ficha están montadas', () => {
    const { app: a } = montar();
    const rutas = a.routes.map((r) => `${r.method} ${r.path}`);
    expect(rutas).toContain(`POST ${PREFIJO}`);
    expect(rutas).toContain(`POST ${PREFIJO}/estado`);
    expect(rutas).toContain('GET /api/v1/obras/:cui/ficha');
  });

  it('FR-013: toda ruta /v1/casos* lleva sinRegistroDeCuerpo() y no abre el mensaje', () => {
    expect(rutasQueRegistrarianElCuerpo(montar().app.routes, PREFIJO)).toEqual([]);
  });

  it('FR-001: sin repositorio de casos, las rutas no existen', async () => {
    const res = await crearApp({
      v1: {
        puntos: new RepositorioPuntosEnMemoria([]),
        capturas: new RepositorioCapturasEnMemoria(),
        claves: new ProveedorClavesEnMemoria(),
        almacen: new AlmacenFotosEnMemoria(),
        reloj: new RelojFijo(new Date('2026-12-15T15:00:00Z')),
      },
    }).request(`${PREFIJO}/estado`, { method: 'POST', body: '{}' });
    expect(res.status).toBe(404);
  });
});

describe('arranque del servidor (T078)', () => {
  const SECRETO = 'secreto-de-arranque-que-no-sale';

  function contenedorEnMemoria(datosExiste = true): Contenedor {
    const sinDatos = () => {
      throw new ErrorConfiguracion('El adaptador postgrest de OBRAVECINA_DATOS todavía no existe');
    };
    return {
      eleccion: {
        nube: 'aws',
        datos: 'amplify',
        archivos: 's3',
        ia: 'bedrock',
        identidad: 'amplify',
        correo: 'nulo',
      },
      identidad: () =>
        new IdentidadEnMemoria({ ahora: () => new Date(), duracionSesionSegundos: 43200 }),
      repositorioPanel: () => ({
        perfil: async () => null,
        actividad: async () => null,
        registrar: async () => {},
        activar: async () => {},
        auditar: async () => {},
        reiniciarDemostracion: async () => 0,
        obras: async () => [],
        obra: async () => null,
        colaFotos: async () => [],
        capturaParaModerar: async () => null,
        aprobarCaptura: async () => false,
        rechazarCaptura: async () => false,
        retirarCaptura: async () => false,
        comentariosPendientes: async () => [],
        comentarioParaModerar: async () => null,
        decidirComentario: async () => false,
        grupoParaDecidir: async () => null,
        decidirGrupo: async () => false,
        anonimizarAuditoria: async () => 0,
        respuestas: async () => [],
        respuesta: async () => null,
        crearRespuesta: async () => {
          throw new Error('no usado');
        },
        actualizarRespuesta: async () => false,
        publicarRespuesta: async () => false,
        retirarRespuesta: async () => false,
        comentariosAprobados: async () => [],
        capturasAprobadas: async () => [],
        publicarEnIngles: async () => false,
        fijarPublicarEnIngles: async () => {},
        auditoria: async () => [],
        funcionarios: async () => [],
        crearFuncionario: async () => {
          throw new Error('no usado');
        },
        cambiarRol: async () => false,
        darDeBajaFuncionario: async () => false,
      }),
      repositorioPuntos: datosExiste ? () => new RepositorioPuntosEnMemoria() : sinDatos,
      repositorioCapturas: () => new RepositorioCapturasEnMemoria(),
      repositorioDetectores: () => new RepositorioDetectoresEnMemoria(),
      repositorioTemas: () => new RepositorioTemasEnMemoria(),
      repositorioOpiniones: () => new RepositorioOpinionesEnMemoria(),
      repositorioResultados: () =>
        new RepositorioResultadosEnMemoria(
          new RepositorioOpinionesEnMemoria(),
          [],
          [],
          new RelojFijo(new Date('2026-12-15T13:00:00Z')),
        ),
      repositorioHuellas: () => new RepositorioHuellasEnMemoria(),
      repositorioGrupos: () => new RepositorioGruposEnMemoria(),
      origenPedido: () => crearOrigenPedidoLocal(),
      proveedorClaves: () => new ProveedorClavesEnMemoria(),
      registroCron: () => new RegistroCronEnMemoria(),
      almacenFotos: () => new AlmacenFotosEnMemoria(),
      llm: () => {
        throw new Error('sin IA en esta prueba');
      },
      notificador: () => new NotificadorNulo(),
      reloj: () => new RelojFijo(new Date('2026-12-15T13:00:00Z')),
    };
  }

  const appDe = (entorno: Record<string, string>, datosExiste = true) => {
    const { opciones, avisos } = opcionesDeArranque(entorno, () =>
      contenedorEnMemoria(datosExiste),
    );
    return { a: crearApp(opciones), avisos };
  };

  it('006 T036: conecta v1.casos, v1.preguntasFrecuentes y panel.casos con el traductor del panel', () => {
    const casos = new RepositorioCasosEnMemoria();
    const llm = new LlmFija({ modelosPermitidos: ['us.amazon.nova-2-lite-v1:0'] });
    const { opciones } = opcionesDeArranque(
      { OBRAVECINA_NUBE: 'aws', CRON_SECRET: SECRETO },
      () => ({
        ...contenedorEnMemoria(),
        repositorioCasos: () => casos,
        repositorioCasosPanel: () => casos,
        repositorioPreguntasFrecuentes: () => casos,
        llm: () => llm,
      }),
    );
    expect(opciones.v1?.casos).toBe(casos);
    expect(opciones.v1?.preguntasFrecuentes).toBe(casos);
    expect(opciones.panel?.casos).toBe(casos);
    // Reusa el traductor que ya existe: el mismo proveedor, sin otra dependencia `llm`.
    expect(opciones.panel?.traductor?.llm).toBe(llm);
  });

  it('006 T036: sin esos repositorios en el contenedor, no hay casos en v1 ni en el panel', () => {
    const { opciones } = opcionesDeArranque({ OBRAVECINA_NUBE: 'aws' }, () =>
      contenedorEnMemoria(),
    );
    expect(opciones.v1?.casos).toBeUndefined();
    expect(opciones.v1?.preguntasFrecuentes).toBeUndefined();
    expect(opciones.panel?.casos).toBeUndefined();
  });

  it('sin OBRAVECINA_NUBE solo sirve /api/salud y lo avisa', async () => {
    const { a, avisos } = appDe({ CRON_SECRET: SECRETO });
    expect((await a.request('/api/v1/puntos/K7MPQ2RX')).status).toBe(404);
    expect((await a.request('/api/cron', { method: 'POST' })).status).toBe(404);
    expect(avisos.join(' ')).toContain('OBRAVECINA_NUBE');
  });

  it('con la nube y sin CRON_SECRET monta /api/v1, no /api/cron, y lo avisa', async () => {
    const { a, avisos } = appDe({ OBRAVECINA_NUBE: 'aws' });
    const ficha = await a.request('/api/v1/puntos/K7MPQ2RX');
    expect(ficha.headers.get('content-type')).toContain('application/problem+json');
    expect(((await ficha.json()) as { codigo: string }).codigo).toBe('punto_no_encontrado');
    expect((await a.request('/api/cron', { method: 'POST' })).status).toBe(404);
    expect(avisos).toEqual([expect.stringContaining('CRON_SECRET')]);
  });

  it('FR-035: con la nube y CRON_SECRET monta /api/cron con sus tareas', async () => {
    const { a, avisos } = appDe({ OBRAVECINA_NUBE: 'aws', CRON_SECRET: SECRETO });
    expect(avisos).toEqual([]);
    expect((await a.request('/api/cron', { method: 'POST' })).status).toBe(401);
    const res = await a.request('/api/cron', {
      method: 'POST',
      headers: { 'X-Cron-Secret': SECRETO },
    });
    expect(res.status).toBe(200);
    const { tareas } = (await res.json()) as { tareas: { tarea: string; estado: string }[] };
    expect(tareas.map((t) => [t.tarea, t.estado])).toEqual([
      ['sesiones_vencidas', 'hecha'],
      ['reinicio_demostracion', 'hecha'],
      ['anonimizar_auditoria', 'hecha'],
      ['claves_vencidas', 'hecha'],
      ['huellas_vencidas', 'hecha'],
      ['reservas_vencidas', 'hecha'],
      ['revisiones_pendientes', 'hecha'],
    ]);
  });

  it('si el adaptador de datos no existe, no monta /api/v1 ni /api/cron y lo avisa', async () => {
    const { a, avisos } = appDe({ OBRAVECINA_NUBE: 'local', CRON_SECRET: SECRETO }, false);
    expect((await a.request('/api/v1/capturas/disponibilidad', { method: 'POST' })).status).toBe(
      404,
    );
    expect((await a.request('/api/cron', { method: 'POST' })).status).toBe(404);
    expect(avisos.join(' ')).toContain('OBRAVECINA_DATOS');
  });

  it('con el contenedor real y variables faltantes, avisa sus nombres y no monta /api/v1', async () => {
    const { opciones, avisos } = opcionesDeArranque({
      OBRAVECINA_NUBE: 'aws',
      CRON_SECRET: SECRETO,
      AMPLIFY_BACKEND_URL: 'https://backend-secreto.example',
    });
    const a = crearApp(opciones);
    expect((await a.request('/api/salud')).status).toBe(200);
    expect((await a.request('/api/v1/puntos/K7MPQ2RX')).status).toBe(404);
    const texto = avisos.join(' ');
    expect(texto).toContain('BUCKET_NAME');
    expect(texto).not.toContain(SECRETO);
    expect(texto).not.toContain('backend-secreto');
  });

  it('los avisos nunca muestran valores de las variables', () => {
    for (const entorno of [
      { CRON_SECRET: SECRETO },
      { OBRAVECINA_NUBE: 'aws', AMPLIFY_BACKEND_URL: 'https://backend-secreto.example' },
    ]) {
      const { avisos } = opcionesDeArranque(entorno, () => contenedorEnMemoria());
      const texto = avisos.join(' ');
      expect(texto).not.toContain(SECRETO);
      expect(texto).not.toContain('backend-secreto');
    }
  });
});

describe('fallback SPA', () => {
  const HTML = '<!doctype html><html><body><div id="root"></div></body></html>';

  it('sirve index.html en rutas cliente GET y deja intactas las rutas /api', async () => {
    const { app: api } = montar();
    const servidor = conFallbackSpa(api, HTML);

    const panel = await servidor.request('/panel/obras');
    expect(panel.status).toBe(200);
    expect(panel.headers.get('content-type')).toContain('text/html');
    expect(panel.headers.get('cache-control')).toBe('no-cache');
    expect(await panel.text()).toBe(HTML);

    const panelHead = await servidor.request('/panel/obras', { method: 'HEAD' });
    expect(panelHead.status).toBe(200);
    expect(panelHead.headers.get('content-type')).toContain('text/html');
    expect(await panelHead.text()).toBe('');

    const detalle = await servidor.request('/panel/obras/123?tab=info');
    expect(detalle.status).toBe(200);
    expect(await detalle.text()).toBe(HTML);

    const raiz = await servidor.request('/');
    expect(raiz.status).toBe(200);
    expect(await raiz.text()).toBe(HTML);

    const salud = await servidor.request('/api/salud');
    expect(salud.status).toBe(200);
    expect(salud.headers.get('content-type')).toContain('application/json');
    expect(await salud.json()).toEqual({ estado: 'ok' });

    const detectores = await servidor.request('/api/v1/detectores');
    expect(detectores.status).toBe(200);
    expect(detectores.headers.get('content-type')).toContain('application/json');
  });

  it('mantiene 404 RFC 9457 para /api, /health, archivos con extensión y métodos no GET/HEAD', async () => {
    const servidor = conFallbackSpa(app(), HTML);

    for (const [ruta, init] of [
      ['/api/no-existe', undefined],
      ['/api', undefined],
      ['/health', undefined],
      ['/health/live', undefined],
      ['/assets/faltante.js', undefined],
      ['/panel/obras', { method: 'POST' }],
    ] as const) {
      const res = await servidor.request(ruta, init);
      expect(res.status).toBe(404);
      expect(res.headers.get('content-type')).toContain('application/problem+json');
    }
  });

  it('resuelve index.html desde compute/default/static (cwd y Lambda) y .amplify/static', () => {
    const base = mkdtempSync(join(tmpdir(), 'obravecina-spa-'));
    try {
      const computeDir = join(base, 'compute', 'default');
      const mainLambda = join(computeDir, 'app', 'server', 'dist', 'main.js');
      mkdirSync(join(computeDir, 'app', 'server', 'dist'), { recursive: true });
      const baseUrl = pathToFileURL(mainLambda).href;
      expect(leerIndiceSpa(baseUrl, computeDir)).toBeUndefined();

      const staticHtml = '<html>static</html>';
      mkdirSync(join(base, 'static'), { recursive: true });
      writeFileSync(join(base, 'static', 'index.html'), staticHtml, 'utf8');
      expect(leerIndiceSpa(baseUrl, computeDir)).toBe(staticHtml);

      const computeHtml = '<html>compute-static</html>';
      mkdirSync(join(computeDir, 'static'), { recursive: true });
      writeFileSync(join(computeDir, 'static', 'index.html'), computeHtml, 'utf8');
      expect(leerIndiceSpa(baseUrl, computeDir)).toBe(computeHtml);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});

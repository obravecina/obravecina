import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { catalogo } from '../../packages/domain/src/configuracion/catalogo.js';

/**
 * T068, principio XIII y 001/research.md D-17: el catálogo del código coincide con el inventario
 * de la especificación 009 (defecto, rango, nivel y sentido de privacidad). Si uno cambia sin el
 * otro, esta prueba falla.
 */
interface FilaInventario {
  readonly defecto: string;
  readonly rango: string;
  readonly cambiaDesde: string;
  readonly privacidad: string;
}

function leerInventario(): Map<string, FilaInventario> {
  const ruta = new URL('../../specs/009-configuracion-instalacion/spec.md', import.meta.url);
  const filas = new Map<string, FilaInventario>();
  for (const linea of readFileSync(ruta, 'utf8').split('\n')) {
    const celdas = linea.split('|').map((celda) => celda.trim());
    const clave = /^`([a-z_]+\.[a-z_]+)`$/.exec(celdas[1] ?? '')?.[1];
    if (!clave) continue;
    filas.set(clave, {
      defecto: celdas[2] ?? '',
      rango: celdas[3] ?? '',
      cambiaDesde: celdas[4] ?? '',
      privacidad: celdas[5] ?? '',
    });
  }
  return filas;
}

/** Números de una celda: "0,20–0,50" → [0.2, 0.5]; "±5–20°" → [5, 20]. */
function numeros(celda: string): number[] {
  return [...celda.matchAll(/\d+(?:,\d+)?/g)].map((m) => Number(m[0].replace(',', '.')));
}

const NIVEL: Record<string, string> = {
  P: 'pais',
  I: 'instalacion',
  M: 'municipalidad',
  O: 'obra',
  'Solo código': 'solo_codigo',
};

const inventario = leerInventario();
const PREFIJOS = ['captura.', 'difuminado.', 'opinion.', 'cron.'];
const CLAVES_IA = [
  'ia.modelo_bedrock',
  'ia.modelo_vertex',
  'ia.tiempo_max_s',
  'ia.tope_mensual_usd',
];
/** Claves de la 006 que el inventario de la 009 ya trae (006 FR-001, FR-014 y FR-012). */
const CLAVES_CASO_009 = [
  'caso.pregunta_max_caracteres',
  'caso.preguntas_por_telefono_dia',
  'caso.cierre_sin_reaccion_dias',
];
/** Clave de la 007 que el inventario de la 009 ya trae (007 FR-010). */
const CLAVES_PUBLICA_009 = ['publica.actualizacion_max_min'];
/** Claves de la 008 que el inventario de la 009 ya trae (008 research.md D-127). */
const CLAVES_WEBHOOK_API_009 = [
  'webhook.reintentos_max_horas',
  'webhook.rotacion_secreto_horas',
  'webhook.tolerancia_marca_tiempo_min',
  'api.limite_sin_clave_por_min',
  'api.limite_con_clave_por_min',
];
const CLAVES_PANEL = [
  'panel.sesion_max_horas',
  'panel.sesion_inactividad_min',
  'auditoria.conservacion_anios',
  'panel.nota_rechazo_max_caracteres',
  'panel.respuesta_max_caracteres',
  'panel.punto_sin_fotos_dias',
  'fotos.cuarentena_max_dias',
  'fotos.aviso_por_vencer_dias',
  'demo.reinicio_horas',
];

/**
 * Claves de la 005 (puntos propuestos; plan.md, research.md D-66, D-70, D-71). El inventario de la
 * 009 las recibirá con su propia actualización, hecha fuera de la rama de la 005: hasta entonces se
 * comparan con esta tabla y no con la 009 (que además todavía trae `atrasada_dias` en 30 días).
 * Cuando la 009 las traiga, estas filas se borran y el inventario manda.
 */
const INVENTARIO_005: Record<
  string,
  { defecto: number; min: number; max: number; nivel: string; privacidad?: string }
> = {
  'propuesta.distancia_max_m': { defecto: 300, min: 100, max: 1000, nivel: 'obra' },
  'propuesta.duplicado_distancia_m': { defecto: 15, min: 5, max: 50, nivel: 'municipalidad' },
  'propuesta.duplicado_rumbo_grados': { defecto: 30, min: 10, max: 90, nivel: 'municipalidad' },
  'propuesta.por_telefono_obra_semana': { defecto: 1, min: 1, max: 3, nivel: 'municipalidad' },
  'propuesta.motivo_max_caracteres': {
    defecto: 200,
    min: 100,
    max: 500,
    nivel: 'municipalidad',
    privacidad: 'solo_bajar',
  },
  'propuesta.atrasada_dias': { defecto: 7, min: 3, max: 14, nivel: 'municipalidad' },
  'obra.puntos_max_activos': { defecto: 12, min: 3, max: 30, nivel: 'obra' },
  'propuesta.cupo_retencion_semanas': {
    defecto: 2,
    min: 1,
    max: 2,
    nivel: 'instalacion',
    privacidad: 'solo_bajar',
  },
  'propuesta.codigo_consulta_dias': {
    defecto: 90,
    min: 30,
    max: 180,
    nivel: 'municipalidad',
    privacidad: 'solo_bajar',
  },
};

/**
 * Claves de la 006 que el inventario de la 009 todavía no trae (D-92). Mismo trato que la 005:
 * cuando la 009 las traiga, estas filas se borran y el inventario manda.
 */
const INVENTARIO_006: Record<
  string,
  { defecto: number; min: number; max: number; nivel: string; privacidad?: string }
> = {
  'caso.retencion_dias': {
    defecto: 90,
    min: 30,
    max: 180,
    nivel: 'municipalidad',
    privacidad: 'solo_bajar',
  },
  'caso.respuesta_objetivo_dias': { defecto: 3, min: 1, max: 10, nivel: 'municipalidad' },
};

/**
 * Claves de la 007 que el inventario de la 009 todavía no trae (research.md D-108; se anotan en
 * specs/007-pagina-publica/checklists/requirements.md). Mismo trato que la 005 y la 006: cuando
 * la 009 las traiga, estas filas se borran y el inventario manda.
 */
const INVENTARIO_007: Record<
  string,
  { defecto: number; min: number; max: number; nivel: string; privacidad?: string }
> = {
  'publica.racha_min_semanas': { defecto: 2, min: 2, max: 12, nivel: 'municipalidad' },
  'publica.reducida_ancho_px': { defecto: 480, min: 480, max: 480, nivel: 'solo_codigo' },
  'publica.ampliada_ancho_px': { defecto: 1280, min: 1280, max: 1280, nivel: 'solo_codigo' },
  'publica.webp_calidad': { defecto: 70, min: 70, max: 70, nivel: 'solo_codigo' },
  'publica.reducidas_por_corrida': { defecto: 200, min: 50, max: 500, nivel: 'instalacion' },
};

/**
 * Claves nuevas de la 008 que el inventario de la 009 todavía no trae (research.md D-127; se anotan
 * en specs/008-api-webhooks/checklists/requirements.md). Mismo trato que la 005, 006 y 007.
 */
const INVENTARIO_008: Record<
  string,
  { defecto: number; min: number; max: number; nivel: string; privacidad?: string }
> = {
  'webhook.timeout_envio_seg': { defecto: 10, min: 2, max: 10, nivel: 'instalacion' },
  'obra.area_max_vertices': { defecto: 500, min: 4, max: 2000, nivel: 'instalacion' },
  'obra.area_max_km2': { defecto: 25, min: 0.01, max: 500, nivel: 'instalacion' },
};

describe('catálogo frente al inventario de la 009 (principio XIII)', () => {
  it('tiene todas las claves de 001 a 003, las de IA, las del cron y las de la 005, y ninguna otra', () => {
    const esperadas = [
      ...[...inventario.keys()].filter(
        (k) =>
          PREFIJOS.some((p) => k.startsWith(p)) ||
          CLAVES_IA.includes(k) ||
          CLAVES_CASO_009.includes(k) ||
          CLAVES_PUBLICA_009.includes(k) ||
          CLAVES_WEBHOOK_API_009.includes(k) ||
          CLAVES_PANEL.includes(k),
      ),
      ...Object.keys(INVENTARIO_005),
      ...Object.keys(INVENTARIO_006),
      ...Object.keys(INVENTARIO_007),
      ...Object.keys(INVENTARIO_008),
    ];
    expect([...new Set(catalogo.map((p) => p.clave))].sort()).toEqual(
      [...new Set(esperadas)].sort(),
    );
  });

  it.each(catalogo.map((p) => [p.clave, p] as const))('%s coincide con su fila', (clave, p) => {
    const de005 =
      INVENTARIO_005[clave] ??
      INVENTARIO_006[clave] ??
      INVENTARIO_007[clave] ??
      INVENTARIO_008[clave];
    if (de005) {
      expect(p.cambiaDesde).toBe(de005.nivel);
      expect(p.privacidad).toBe(de005.privacidad);
      if (p.tipo === 'texto') throw new Error(`${clave} debería ser numérico`);
      expect([p.defecto, p.min, p.max]).toEqual([de005.defecto, de005.min, de005.max]);
      return;
    }
    const fila = inventario.get(clave);
    if (!fila) throw new Error(`${clave} no está en el inventario de la 009`);
    const nivel = fila.cambiaDesde.startsWith('O') ? 'O' : fila.cambiaDesde;
    expect(p.cambiaDesde).toBe(NIVEL[nivel]);
    const sentido =
      fila.privacidad === '↓' ? 'solo_bajar' : fila.privacidad === '↑' ? 'solo_subir' : undefined;
    expect(p.privacidad).toBe(sentido);
    if (p.tipo === 'texto') {
      expect(fila.defecto).toBe(`\`${p.defecto}\``);
      return;
    }
    expect(numeros(fila.defecto)[0]).toBe(p.defecto);
    const rango = numeros(fila.rango);
    expect(p.min).toBe(rango[0]);
    expect(p.max).toBe(rango.at(-1));
  });
});

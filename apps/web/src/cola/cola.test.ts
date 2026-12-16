import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { abrirBd } from '../dispositivo/token.js';
import {
  borrar,
  encolar,
  enviarEnSegundoPlano,
  enviarPendientes,
  ErrorCola,
  listar,
  reintentarAlVolverLaConexion,
  vencer,
  type EntradaCola,
  type NuevaEntradaCola,
} from './cola.js';

/**
 * T037: la cola de envío del teléfono (001/data-model.md `cola_envio`; FR-012, FR-018 y el
 * principio I de la constitución 3.3.2). La ubicación de la captura solo vive aquí, y solo hasta
 * que la foto se envía, vence o el vecino la borra.
 */

const HORA = 3_600_000;
const MAX_HORAS = 24;
const CAPTURA = new Date('2026-12-15T15:00:00Z');
// Valores que no aparecen por casualidad en otro campo.
const UBICACION = { lat: -12.100012345, lng: -77.030098765, precisionM: 4.321 };

function nueva(cambios: Partial<NuevaEntradaCola> = {}): NuevaEntradaCola {
  return {
    puntoCodigo: 'K7MPQ2RX',
    capturadaEn: CAPTURA,
    modoGuia: 'completa',
    capturaManual: false,
    foto: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' }),
    difuminada: true,
    ubicacion: UBICACION,
    ...cambios,
  };
}

/** Todo lo que hay guardado en la base del teléfono, en texto, para buscar la ubicación. */
async function volcado(fabrica: IDBFactory): Promise<string> {
  const bd = await abrirBd(fabrica);
  try {
    const partes: unknown[] = [];
    for (const nombre of Array.from(bd.objectStoreNames)) {
      const filas = await new Promise<unknown[]>((resolver, rechazar) => {
        const pedido = bd.transaction(nombre, 'readonly').objectStore(nombre).getAll();
        pedido.onsuccess = () => resolver(pedido.result);
        pedido.onerror = () => rechazar(pedido.error);
      });
      partes.push({ nombre, filas });
    }
    return JSON.stringify(partes);
  } finally {
    bd.close();
  }
}

const sinUbicacion = (texto: string) => {
  for (const valor of ['12.100012345', '77.030098765', '4.321']) {
    expect(texto).not.toContain(valor);
  }
};

describe('cola_envio', () => {
  it('FR-012: solo acepta fotos marcadas como difuminadas por 002', async () => {
    const fabrica = new IDBFactory();
    await expect(encolar(nueva({ difuminada: false }), MAX_HORAS, fabrica)).rejects.toBeInstanceOf(
      ErrorCola,
    );
    expect(await listar(fabrica)).toEqual([]);
  });

  it('FR-018: guarda la captura con su ubicación hasta enviarla', async () => {
    const fabrica = new IDBFactory();
    await encolar(nueva(), MAX_HORAS, fabrica);
    expect(await volcado(fabrica)).toContain('12.100012345');
  });

  it('FR-018: permite listar sin la ubicación y borrar', async () => {
    const fabrica = new IDBFactory();
    const id = await encolar(nueva(), MAX_HORAS, fabrica);
    const lista = await listar(fabrica);
    expect(lista).toEqual([
      expect.objectContaining({
        id,
        puntoCodigo: 'K7MPQ2RX',
        capturadaEn: CAPTURA.toISOString(),
        venceEn: new Date(CAPTURA.getTime() + MAX_HORAS * HORA).toISOString(),
        intentos: 0,
      }),
    ]);
    sinUbicacion(JSON.stringify(lista));
    expect(Object.keys(lista[0] ?? {})).not.toContain('ubicacion');

    await borrar(id, fabrica);
    expect(await listar(fabrica)).toEqual([]);
  });

  it('principio I: al borrarla el vecino, la ubicación desaparece del teléfono', async () => {
    const fabrica = new IDBFactory();
    const id = await encolar(nueva(), MAX_HORAS, fabrica);
    await borrar(id, fabrica);
    sinUbicacion(await volcado(fabrica));
  });

  it('FR-018: borra lo vencido a las 24 h y dice cuántas, para el aviso', async () => {
    const fabrica = new IDBFactory();
    await encolar(nueva(), MAX_HORAS, fabrica);
    await encolar(
      nueva({ capturadaEn: new Date(CAPTURA.getTime() + 2 * HORA) }),
      MAX_HORAS,
      fabrica,
    );
    expect(await vencer(new Date(CAPTURA.getTime() + MAX_HORAS * HORA - 1), fabrica)).toBe(0);
    expect(await vencer(new Date(CAPTURA.getTime() + MAX_HORAS * HORA), fabrica)).toBe(1);
    expect(await listar(fabrica)).toHaveLength(1);
  });

  it('principio I: al vencer, la ubicación desaparece del teléfono', async () => {
    const fabrica = new IDBFactory();
    await encolar(nueva(), MAX_HORAS, fabrica);
    await vencer(new Date(CAPTURA.getTime() + MAX_HORAS * HORA), fabrica);
    sinUbicacion(await volcado(fabrica));
  });

  it('principio I: al enviarse, la ubicación desaparece del teléfono', async () => {
    const fabrica = new IDBFactory();
    await encolar(nueva(), MAX_HORAS, fabrica);
    const enviadas: EntradaCola[] = [];
    const resumen = await enviarPendientes(
      async (e) => {
        enviadas.push(e);
        return 'enviada';
      },
      new Date(CAPTURA.getTime() + HORA),
      fabrica,
    );
    expect(resumen).toEqual({ enviadas: 1, rechazadas: 0, pendientes: 0, vencidas: 0 });
    // El envío sí recibió la ubicación: el servidor la necesita para validar el radio.
    expect(enviadas[0]?.ubicacion).toEqual(UBICACION);
    sinUbicacion(await volcado(fabrica));
  });

  it('principio I: una foto que el servidor rechaza también se borra, con su ubicación', async () => {
    const fabrica = new IDBFactory();
    await encolar(nueva(), MAX_HORAS, fabrica);
    const resumen = await enviarPendientes(
      async () => 'rechazada',
      new Date(CAPTURA.getTime() + HORA),
      fabrica,
    );
    expect(resumen.rechazadas).toBe(1);
    sinUbicacion(await volcado(fabrica));
  });

  it('FR-018: si el envío falla, la deja con un intento más para reintentar', async () => {
    const fabrica = new IDBFactory();
    await encolar(nueva(), MAX_HORAS, fabrica);
    const resumen = await enviarPendientes(
      async () => 'reintentar',
      new Date(CAPTURA.getTime() + HORA),
      fabrica,
    );
    expect(resumen).toEqual({ enviadas: 0, rechazadas: 0, pendientes: 1, vencidas: 0 });
    expect((await listar(fabrica))[0]?.intentos).toBe(1);
  });

  it('principio I: encolar y sumar un intento no copian la ubicación fuera de su entrada', async () => {
    const fabrica = new IDBFactory();
    const consola = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    // Las pruebas corren en Node, sin Web Storage: lo simulamos para ver si alguien escribe.
    const guardado: Record<string, string> = {};
    const almacen = { setItem: (k: string, v: string) => (guardado[k] = v), getItem: () => null };
    vi.stubGlobal('localStorage', almacen);
    vi.stubGlobal('sessionStorage', almacen);
    try {
      const id = await encolar(nueva(), MAX_HORAS, fabrica);
      await enviarPendientes(async () => 'reintentar', new Date(CAPTURA.getTime() + HORA), fabrica);

      // Una sola base en el teléfono, y en ella la ubicación solo está en `ubicacion` de la entrada.
      expect((await fabrica.databases()).map((d) => d.name)).toEqual(['obravecina']);
      const almacenes = JSON.parse(await volcado(fabrica)) as {
        nombre: string;
        filas: { id?: string; ubicacion?: unknown }[];
      }[];
      for (const { nombre, filas } of almacenes) {
        if (nombre !== 'cola_envio') {
          sinUbicacion(JSON.stringify(filas));
          continue;
        }
        expect(filas.map((f) => f.id)).toEqual([id]);
        const [{ ubicacion, ...resto }] = filas as [{ ubicacion: unknown }];
        expect(ubicacion).toEqual(UBICACION);
        sinUbicacion(JSON.stringify(resto));
      }
      sinUbicacion(JSON.stringify(guardado));
      sinUbicacion(JSON.stringify(consola.flatMap((s) => s.mock.calls)));
    } finally {
      consola.forEach((s) => s.mockRestore());
      vi.unstubAllGlobals();
    }
  });

  it('FR-018: antes de enviar, borra lo vencido sin mandarlo', async () => {
    const fabrica = new IDBFactory();
    await encolar(nueva(), MAX_HORAS, fabrica);
    const enviar = vi.fn(async () => 'enviada' as const);
    const resumen = await enviarPendientes(
      enviar,
      new Date(CAPTURA.getTime() + 25 * HORA),
      fabrica,
    );
    expect(enviar).not.toHaveBeenCalled();
    expect(resumen.vencidas).toBe(1);
    sinUbicacion(await volcado(fabrica));
  });

  it('FR-018: reintenta al volver la conexión (online)', async () => {
    const fabrica = new IDBFactory();
    await encolar(nueva(), MAX_HORAS, fabrica);
    const ventana = new EventTarget();
    let avisar = () => {};
    const llamado = new Promise<void>((resolver) => (avisar = resolver));
    const soltar = reintentarAlVolverLaConexion(
      async () => {
        avisar();
        return 'enviada';
      },
      { ventana, fabrica, ahora: () => new Date(CAPTURA.getTime() + HORA) },
    );
    ventana.dispatchEvent(new Event('online'));
    await llamado;
    await vi.waitFor(async () => expect(await listar(fabrica)).toEqual([]));
    soltar();
  });

  it('FR-018: Background Sync envía lo pendiente y lanza si queda algo, para reintentar', async () => {
    const fabrica = new IDBFactory();
    await encolar(nueva(), MAX_HORAS, fabrica);
    const despues = new Date(CAPTURA.getTime() + HORA);
    await expect(enviarEnSegundoPlano(async () => 'reintentar', despues, fabrica)).rejects.toThrow(
      ErrorCola,
    );
    await enviarEnSegundoPlano(async () => 'enviada', despues, fabrica);
    expect(await listar(fabrica)).toEqual([]);
  });

  it('FR-018: Background Sync no toca lo vencido: lo borra la app, que avisa', async () => {
    const fabrica = new IDBFactory();
    await encolar(nueva(), MAX_HORAS, fabrica);
    const enviar = vi.fn(async () => 'enviada' as const);
    await enviarEnSegundoPlano(enviar, new Date(CAPTURA.getTime() + 25 * HORA), fabrica);
    expect(enviar).not.toHaveBeenCalled();
    expect(await listar(fabrica)).toHaveLength(1);
  });
});

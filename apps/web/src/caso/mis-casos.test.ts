import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import {
  guardarFichaCaso,
  leerFichaCaso,
  guardarMiCaso,
  listarMisCasos,
  quitarMiCaso,
  refrescarMisCasos,
} from './mis-casos.js';

/** T040: «Mis casos» guarda el código solo en IndexedDB y consulta todo en un pedido (006 FR-002, FR-003). */

const ENVIADO = '2026-12-15T15:00:00.000Z';

function servidor(respuesta: unknown, estado = 200) {
  const llamadas: { url: string; cuerpo: unknown }[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    llamadas.push({ url, cuerpo: JSON.parse(String(init?.body ?? 'null')) });
    return new Response(JSON.stringify(respuesta), {
      status: estado,
      headers: { 'content-type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return { f, llamadas };
}

describe('Mis casos', () => {
  it('FR-002: guarda el código y la obra, y nunca el token ni el texto de la pregunta', async () => {
    const fabrica = new IDBFactory();
    await guardarMiCaso({ codigo: 'AAAA-BBBB-CCCC', cui: '1234567', enviadoEn: ENVIADO }, fabrica);
    const [uno] = await listarMisCasos(fabrica);
    expect(uno?.codigo).toBe('AAAA-BBBB-CCCC');
    expect(Object.keys(uno ?? {}).sort()).toEqual(['codigo', 'cui', 'enviadoEn', 'id']);
  });

  it('FR-003: consulta todos los códigos en un solo POST, con el código en el cuerpo y no en la URL', async () => {
    const fabrica = new IDBFactory();
    await guardarMiCaso({ codigo: 'AAAA-BBBB-CCCC', cui: '1234567', enviadoEn: ENVIADO }, fabrica);
    await guardarMiCaso(
      { codigo: 'DDDD-EEEE-FFFF', cui: '1234567', enviadoEn: '2026-12-16T15:00:00.000Z' },
      fabrica,
    );
    const { f, llamadas } = servidor([
      { estado: 'en_revision', vencido: true },
      { estado: 'respondido', ultimaActualizacionEn: ENVIADO },
    ]);
    const r = await refrescarMisCasos(fabrica, f);
    expect(r.actualizado).toBe(true);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]?.url).toBe('/api/v1/casos/estado');
    expect(llamadas[0]?.url).not.toContain('AAAA');
    // De la más nueva a la más vieja: DDDD va primero.
    expect(llamadas[0]?.cuerpo).toEqual({ codigos: ['DDDD-EEEE-FFFF', 'AAAA-BBBB-CCCC'] });
    expect(r.lista.map((c) => [c.codigo, c.estado, c.vencido])).toEqual([
      ['DDDD-EEEE-FFFF', 'en_revision', true],
      ['AAAA-BBBB-CCCC', 'respondido', undefined],
    ]);
  });

  it('FR-003: sin conexión devuelve lo guardado y actualizado: false', async () => {
    const fabrica = new IDBFactory();
    await guardarMiCaso({ codigo: 'AAAA-BBBB-CCCC', cui: '1234567', enviadoEn: ENVIADO }, fabrica);
    const caida = (async () => {
      throw new TypeError('sin red');
    }) as unknown as typeof fetch;
    const r = await refrescarMisCasos(fabrica, caida);
    expect(r.actualizado).toBe(false);
    expect(r.lista).toHaveLength(1);
  });

  it('FR-003: un no_encontrado se puede quitar de la lista', async () => {
    const fabrica = new IDBFactory();
    const id = await guardarMiCaso(
      { codigo: 'AAAA-BBBB-CCCC', cui: '1234567', enviadoEn: ENVIADO },
      fabrica,
    );
    const { f } = servidor([{ estado: 'no_encontrado' }]);
    const r = await refrescarMisCasos(fabrica, f);
    expect(r.lista[0]?.estado).toBe('no_encontrado');
    await quitarMiCaso(id, fabrica);
    expect(await listarMisCasos(fabrica)).toHaveLength(0);
  });

  it('FR-004: la última ficha vista queda guardada para mostrarla sin conexión', async () => {
    const fabrica = new IDBFactory();
    const ficha = {
      queSeConstruye: 'Un parque',
      ejecutor: 'Constructora de Demostración',
      monto: 1,
      moneda: 'PEN',
      plazoInicio: '2026-03-01',
      plazoFin: '2027-03-01',
      avancePct: 10,
      fuente: 'Demostración',
      datosAl: ENVIADO,
    };
    await guardarFichaCaso('1234567', ficha, fabrica);
    expect(await leerFichaCaso('1234567', fabrica)).toEqual(ficha);
    expect(await leerFichaCaso('7654321', fabrica)).toBeUndefined();
  });
});

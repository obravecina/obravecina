import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { es } from '../i18n/es.js';
import { en } from '../i18n/en.js';
import {
  guardarMiPropuesta,
  listarMisPropuestas,
  refrescarMisPropuestas,
} from './mis-propuestas.js';

/** T047: «Mis propuestas» consulta el estado en un solo pedido, con el código en el cuerpo (005 FR-010). */

const ENVIADA = '2026-12-15T15:00:00.000Z';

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

describe('refrescarMisPropuestas', () => {
  it('FR-010: consulta todos los códigos en un pedido y guarda el último estado y el enlace', async () => {
    const fabrica = new IDBFactory();
    await guardarMiPropuesta(
      { cui: '1234567', enviadaEn: ENVIADA, codigo: 'AAAA-BBBB-CCCC' },
      fabrica,
    );
    await guardarMiPropuesta(
      { cui: '1234567', enviadaEn: '2026-12-16T15:00:00.000Z', codigo: 'DDDD-EEEE-FFFF' },
      fabrica,
    );
    await guardarMiPropuesta(
      { cui: '1234567', enviadaEn: ENVIADA, noAceptada: 'captura_vencida' },
      fabrica,
    );
    const { f, llamadas } = servidor([
      { estado: 'rechazada', motivoRechazo: 'lugar_privado' },
      { estado: 'aprobada', punto: { codigo: 'K7MPQ2RX', nombrePublico: 'Entrada' } },
    ]);
    const r = await refrescarMisPropuestas(fabrica, f);
    expect(r.actualizado).toBe(true);
    // Un solo pedido, el código en el cuerpo y no en la URL (D-62); las no aceptadas no se consultan.
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]?.url).toBe('/api/v1/propuestas/estado');
    expect(llamadas[0]?.cuerpo).toEqual({ codigos: ['DDDD-EEEE-FFFF', 'AAAA-BBBB-CCCC'] });
    const guardadas = await listarMisPropuestas(fabrica);
    expect(guardadas.find((p) => p.codigo === 'DDDD-EEEE-FFFF')).toMatchObject({
      estado: 'rechazada',
      motivoRechazo: 'lugar_privado',
    });
    expect(guardadas.find((p) => p.codigo === 'AAAA-BBBB-CCCC')).toMatchObject({
      estado: 'aprobada',
      puntoCodigo: 'K7MPQ2RX',
    });
  });

  it('FR-010: sin conexión devuelve lo guardado y lo dice', async () => {
    const fabrica = new IDBFactory();
    await guardarMiPropuesta(
      { cui: '1234567', enviadaEn: ENVIADA, codigo: 'AAAA-BBBB-CCCC', estado: 'en_revision' },
      fabrica,
    );
    const roto = (async () => {
      throw new TypeError('sin red');
    }) as unknown as typeof fetch;
    const r = await refrescarMisPropuestas(fabrica, roto);
    expect(r.actualizado).toBe(false);
    expect(r.lista[0]?.estado).toBe('en_revision');
  });

  it('FR-010: sin propuestas con código no hace ningún pedido', async () => {
    const fabrica = new IDBFactory();
    const { f, llamadas } = servidor([]);
    expect((await refrescarMisPropuestas(fabrica, f)).actualizado).toBe(true);
    expect(llamadas).toHaveLength(0);
  });
});

describe('textos de estado', () => {
  const estados = ['en_revision', 'aprobada', 'ajustada', 'fusionada', 'rechazada', 'archivada'];
  const motivos = [
    'no_muestra_la_obra',
    'ya_existe_punto',
    'lugar_no_seguro',
    'lugar_privado',
    'otro',
  ];
  it.each([
    ['es', es],
    ['en', en],
  ] as const)('FR-016: cada estado y cada motivo tienen texto en %s', (_idioma, catalogo) => {
    const mis = catalogo.propuesta.mis;
    for (const e of estados) expect(mis.estado[e as keyof typeof mis.estado]).toBeTruthy();
    for (const m of motivos) expect(mis.rechazo[m as keyof typeof mis.rechazo]).toBeTruthy();
  });
});

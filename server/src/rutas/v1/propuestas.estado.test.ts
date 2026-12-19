import { describe, expect, it } from 'vitest';
import { hashCodigoPropuesta } from '@obravecina/domain';
import type { FilaPropuestaEnMemoria } from '@obravecina/adapters-local';
import { AHORA, montar, PUNTO } from './prueba-apoyo.js';

/** T043: consulta del estado por código (005 FR-010, FR-025, SC-005). */

const OBRA_ID = PUNTO.obraId;
const CODIGOS = {
  revision: '2345-6789-ABCD',
  aprobada: '2345-6789-ABCE',
  rechazada: '2345-6789-ABCF',
  archivada: '2345-6789-ABCG',
  desconocido: '2345-6789-ABCH',
};
const MOTIVO_SECRETO = 'Motivo privado de la vecina que nadie más debe ver';

async function sembrar(
  m: ReturnType<typeof montar>,
  clave: keyof typeof CODIGOS,
  cambios: Partial<FilaPropuestaEnMemoria>,
) {
  m.propuestas.sembrarFila({
    id: crypto.randomUUID(),
    obraId: OBRA_ID,
    codigoHash: await hashCodigoPropuesta(CODIGOS[clave]),
    secretoSubidaHash: null,
    estado: 'en_revision',
    lat: -12.1,
    lng: -77.03,
    rumbo: 90,
    rumboOrigen: 'brujula',
    inclinacion: null,
    motivo: MOTIVO_SECRETO,
    capturadaEn: AHORA,
    objeto: 'revisadas/foto-privada.webp',
    fotoEstado: 'revisada',
    duplicadoPuntoId: null,
    duplicadoPropuestaId: null,
    areaRevisar: false,
    areaNoCumple: null,
    creadaEn: AHORA,
    ...cambios,
  });
}

async function montarConPropuestas() {
  const m = montar();
  await sembrar(m, 'revision', {});
  await sembrar(m, 'aprobada', { estado: 'aprobada', puntoId: PUNTO.id, decididaEn: AHORA });
  await sembrar(m, 'rechazada', {
    estado: 'rechazada',
    motivoRechazo: 'lugar_privado',
    decididaEn: AHORA,
  });
  await sembrar(m, 'archivada', {
    estado: 'aprobada',
    puntoId: PUNTO.id,
    decididaEn: AHORA,
    archivadaEn: AHORA,
    motivo: '',
  });
  return m;
}

const estado = (m: ReturnType<typeof montar>, codigos: unknown) =>
  m.post('/api/v1/propuestas/estado', { codigos });

describe('POST /api/v1/propuestas/estado', () => {
  it('FR-010: responde un resultado por código, en el mismo orden', async () => {
    const m = await montarConPropuestas();
    const r = await estado(m, [
      CODIGOS.aprobada,
      CODIGOS.revision,
      CODIGOS.rechazada,
      CODIGOS.desconocido,
    ]);
    expect(r.status).toBe(200);
    const cuerpo = (await r.json()) as { estado: string; motivoRechazo?: string }[];
    expect(cuerpo.map((x) => x.estado)).toEqual([
      'aprobada',
      'en_revision',
      'rechazada',
      'archivada',
    ]);
    expect(cuerpo[2]?.motivoRechazo).toBe('lugar_privado');
  });

  it('FR-010: si fue aprobada trae el enlace al punto y nunca foto, motivo ni ubicación', async () => {
    const m = await montarConPropuestas();
    const r = await estado(m, [CODIGOS.aprobada, CODIGOS.revision, CODIGOS.rechazada]);
    const cuerpo = (await r.json()) as Record<string, unknown>[];
    expect(cuerpo[0]).toEqual({
      estado: 'aprobada',
      punto: { codigo: PUNTO.codigo, nombrePublico: PUNTO.nombrePublico },
    });
    const texto = JSON.stringify(cuerpo);
    for (const prohibido of [MOTIVO_SECRETO, 'foto-privada', 'lat', 'lng', 'rumbo', 'objeto']) {
      expect(texto).not.toContain(prohibido);
    }
  });

  it('FR-025: una archivada sigue respondiendo con su enlace; una desconocida, sin enlace', async () => {
    const m = await montarConPropuestas();
    const r = await estado(m, [CODIGOS.archivada, CODIGOS.desconocido]);
    expect(await r.json()).toEqual([
      { estado: 'archivada', punto: { codigo: PUNTO.codigo, nombrePublico: PUNTO.nombrePublico } },
      { estado: 'archivada' },
    ]);
  });

  it('FR-025: una propuesta en revisión no vence aunque pase el plazo de consulta', async () => {
    const m = await montarConPropuestas();
    m.reloj.avanzar(400 * 86_400_000);
    const r = await estado(m, [CODIGOS.revision]);
    expect(await r.json()).toEqual([{ estado: 'en_revision' }]);
  });

  it('SC-005: acepta el código con o sin guiones y en minúsculas', async () => {
    const m = await montarConPropuestas();
    const r = await estado(m, ['23456789abcd', '2345 6789 ABCD']);
    expect(((await r.json()) as { estado: string }[]).map((x) => x.estado)).toEqual([
      'en_revision',
      'en_revision',
    ]);
  });

  it('SC-005: el código va en el cuerpo y no queda en el registro de acceso', async () => {
    const m = await montarConPropuestas();
    const r = await estado(m, [CODIGOS.revision]);
    expect(r.status).toBe(200);
    const registro = JSON.stringify(m.entradas);
    expect(registro).not.toContain('23456789ABCD');
    expect(registro).not.toContain('2345-6789-ABCD');
  });

  it('FR-010: rechaza pedidos que no cumplen el esquema con 400', async () => {
    const m = await montarConPropuestas();
    expect((await estado(m, [])).status).toBe(400);
    expect((await estado(m, Array(21).fill(CODIGOS.revision))).status).toBe(400);
    expect((await estado(m, ['no-es-un-codigo'])).status).toBe(400);
    expect((await estado(m, 'texto')).status).toBe(400);
    expect((await m.post('/api/v1/propuestas/estado', { codigos: [], otro: 1 })).status).toBe(400);
  });
});

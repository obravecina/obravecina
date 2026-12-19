import { describe, expect, it } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  RepositorioPropuestasPublicoEnMemoria,
} from '@obravecina/adapters-local';
import type { FilaPropuestaEnMemoria } from '@obravecina/adapters-local';
import { numeroVigente } from '@obravecina/domain';
import type { EntradaAuditoriaNueva } from '@obravecina/ports';
import { tareaFotosPropuestaVencidas, tareaPropuestasArchivadas } from './cron.js';

/** T044: archivo de propuestas y foto vencida (005 FR-025, D-69, D-70). */

const DIA_MS = 86_400_000;
const AHORA = new Date('2026-12-18T12:00:00Z');
const MUNICIPALIDAD = '00000000-0000-4000-8000-000000000001';
const OBRA = '00000000-0000-4000-8000-000000000100';
const CONSULTA_DIAS = numeroVigente('propuesta.codigo_consulta_dias');
const CUARENTENA_DIAS = numeroVigente('fotos.cuarentena_max_dias');

function fila(id: string, cambios: Partial<FilaPropuestaEnMemoria> = {}): FilaPropuestaEnMemoria {
  return {
    id,
    obraId: OBRA,
    codigoHash: `hash-${id}`,
    secretoSubidaHash: null,
    estado: 'en_revision',
    lat: -12.1,
    lng: -77.03,
    rumbo: 90,
    rumboOrigen: 'brujula',
    inclinacion: 3,
    motivo: 'motivo del vecino',
    capturadaEn: AHORA,
    objeto: `revisadas/${id}.webp`,
    fotoEstado: 'revisada',
    duplicadoPuntoId: null,
    duplicadoPropuestaId: null,
    areaRevisar: false,
    areaNoCumple: null,
    creadaEn: AHORA,
    ...cambios,
  };
}

function montar(filas: readonly FilaPropuestaEnMemoria[]) {
  const repo = new RepositorioPropuestasPublicoEnMemoria(
    [{ id: OBRA, municipalidadId: MUNICIPALIDAD, cui: '1234567', estado: 'activa', area: null }],
    () => AHORA,
  );
  for (const f of filas) repo.sembrarFila(f);
  const almacen = new AlmacenFotosEnMemoria();
  const auditoria: EntradaAuditoriaNueva[] = [];
  const datos = { auditar: async (e: EntradaAuditoriaNueva) => void auditoria.push(e) };
  return { repo, almacen, auditoria, datos };
}

describe('tareaPropuestasArchivadas', () => {
  it('FR-025: a propuesta.codigo_consulta_dias días archiva y anula ubicación y motivo', async () => {
    const decidida = (dias: number) => new Date(AHORA.getTime() - dias * DIA_MS);
    const { repo } = montar([
      fila('vieja', {
        estado: 'aprobada',
        puntoId: 'p1',
        motivoRechazo: null,
        decididaEn: decidida(CONSULTA_DIAS + 1),
      }),
      fila('reciente', {
        estado: 'rechazada',
        motivoRechazo: 'otro',
        decididaEn: decidida(CONSULTA_DIAS - 1),
      }),
      fila('pendiente', { creadaEn: decidida(CONSULTA_DIAS + 30) }),
    ]);
    const tarea = tareaPropuestasArchivadas(repo);
    expect(tarea.nombre).toBe('propuestas_archivadas');
    expect(await tarea.correr(AHORA)).toBe(1);
    const por = new Map(repo.filas().map((f) => [f.id, f]));
    expect(por.get('vieja')).toMatchObject({ archivadaEn: AHORA, motivo: '', puntoId: 'p1' });
    expect(por.get('reciente')?.archivadaEn ?? null).toBeNull();
    // D-69: mientras está en revisión no vence.
    expect(por.get('pendiente')?.archivadaEn ?? null).toBeNull();
  });

  it('D-69: es idempotente: una segunda pasada no encuentra nada', async () => {
    const { repo } = montar([
      fila('vieja', {
        estado: 'rechazada',
        motivoRechazo: 'otro',
        decididaEn: new Date(AHORA.getTime() - (CONSULTA_DIAS + 5) * DIA_MS),
      }),
    ]);
    const tarea = tareaPropuestasArchivadas(repo);
    expect(await tarea.correr(AHORA)).toBe(1);
    expect(await tarea.correr(AHORA)).toBe(0);
  });
});

describe('tareaFotosPropuestaVencidas', () => {
  const vencida = new Date(AHORA.getTime() - (CUARENTENA_DIAS + 1) * DIA_MS);

  it('D-70: borra la foto pasada de fotos.cuarentena_max_dias y la propuesta sigue en revisión', async () => {
    const { repo, almacen, datos } = montar([
      fila('vencida', { capturadaEn: vencida }),
      fila('vigente', { capturadaEn: new Date(AHORA.getTime() - DIA_MS) }),
    ]);
    await almacen.guardar('revisadas/vencida.webp', new Uint8Array([1]), 'image/webp');
    await almacen.guardar('revisadas/vigente.webp', new Uint8Array([1]), 'image/webp');
    const tarea = tareaFotosPropuestaVencidas({ propuestas: repo, almacen, datos });
    expect(tarea.nombre).toBe('fotos_propuesta_vencidas');
    expect(await tarea.correr(AHORA)).toBe(1);
    expect(await almacen.existe('revisadas/vencida.webp')).toBe(false);
    expect(await almacen.existe('revisadas/vigente.webp')).toBe(true);
    const por = new Map(repo.filas().map((f) => [f.id, f]));
    expect(por.get('vencida')).toMatchObject({
      estado: 'en_revision',
      fotoEstado: 'vencida',
      objeto: null,
    });
    expect(por.get('vigente')?.fotoEstado).toBe('revisada');
  });

  it('D-70: deja una fila de auditoría fotos.borradas_por_plazo por obra, sin ubicación', async () => {
    const { repo, almacen, datos, auditoria } = montar([
      fila('a', { capturadaEn: vencida }),
      fila('b', { capturadaEn: vencida }),
    ]);
    await tareaFotosPropuestaVencidas({ propuestas: repo, almacen, datos }).correr(AHORA);
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({
      accion: 'fotos.borradas_por_plazo',
      municipalidad_id: MUNICIPALIDAD,
      elemento_tipo: 'foto',
      detalle: { obraId: OBRA, cantidad: 2, origen: 'propuesta' },
    });
    expect(JSON.stringify(auditoria)).not.toContain('-12.1');
  });

  it('D-70: es idempotente y no toca las ya decididas', async () => {
    const { repo, almacen, datos, auditoria } = montar([
      fila('a', { capturadaEn: vencida }),
      fila('decidida', { capturadaEn: vencida, estado: 'rechazada', motivoRechazo: 'otro' }),
    ]);
    const tarea = tareaFotosPropuestaVencidas({ propuestas: repo, almacen, datos });
    expect(await tarea.correr(AHORA)).toBe(1);
    expect(await tarea.correr(AHORA)).toBe(0);
    expect(auditoria).toHaveLength(1);
  });
});

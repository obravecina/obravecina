import { describe, expect, it } from 'vitest';
import { numeroVigente } from '@obravecina/domain';
import { montar, PUNTO, PUNTO_CON_SILUETA, PUNTO_INACTIVO } from './prueba-apoyo.js';

/** T045: ficha pública de un punto (001 FR-001, FR-010; contracts/captura.openapi.yaml). */

describe('GET /api/v1/puntos/{codigo}', () => {
  it('FR-001: entrega la ficha sin sesión, con los parámetros vigentes', async () => {
    const m = montar();
    const res = await m.app.request(`/api/v1/puntos/${PUNTO.codigo}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({
      codigo: PUNTO.codigo,
      nombrePublico: PUNTO.nombrePublico,
      lat: PUNTO.lat,
      lng: PUNTO.lng,
      radioM: PUNTO.radioM,
      rumboRef: PUNTO.rumboRef,
      inclinacionRef: PUNTO.inclinacionRef,
      estado: 'activo',
      siluetaUrl: null,
      obra: { nombre: 'Obra en memoria', estado: 'activa' },
      municipalidadId: PUNTO.municipalidadId,
      parametros: {
        esperaGpsS: numeroVigente('captura.espera_gps_s'),
        disparoManualTrasS: numeroVigente('captura.disparo_manual_tras_s'),
        toleranciaRumboGrados: numeroVigente('captura.tolerancia_rumbo_grados'),
        toleranciaInclinacionGrados: numeroVigente('captura.tolerancia_inclinacion_grados'),
        envioPendienteMaxHoras: numeroVigente('captura.envio_pendiente_max_horas'),
      },
    });
  });

  it('FR-010: con foto de referencia entrega la silueta con una URL firmada', async () => {
    const m = montar();
    const res = await m.app.request(`/api/v1/puntos/${PUNTO_CON_SILUETA.codigo}`);
    const ficha = (await res.json()) as { siluetaUrl: string };
    expect(ficha.siluetaUrl).toMatch(/^https:\/\/.+-silueta\.webp\?firma=/);
  });

  it('un punto inactivo se entrega con su estado, para avisar en la pantalla', async () => {
    const m = montar();
    const res = await m.app.request(`/api/v1/puntos/${PUNTO_INACTIVO.codigo}`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { estado: string }).estado).toBe('inactivo');
  });

  it.each(['MMMMMMMM', 'k7mpq2rx', 'K7MPQ2RO', 'K7MPQ2R'])(
    'el código %s responde 404 punto_no_encontrado',
    async (codigo) => {
      const m = montar();
      const res = await m.app.request(`/api/v1/puntos/${codigo}`);
      expect(res.status).toBe(404);
      expect(res.headers.get('content-type')).toContain('application/problem+json');
      expect(((await res.json()) as { codigo: string }).codigo).toBe('punto_no_encontrado');
    },
  );
});

it('FR-004 SC-001 puntos sin geometría de obra ni caché', async () => {
  const r = await montar().app.request('/api/v1/mapa/puntos?bbox=-77.04,-12.11,-77.02,-12.09');
  expect(r.headers.get('cache-control')).toBe('no-store');
  const puntos = (await r.json()) as { obra: object }[];
  expect(puntos.length).toBeGreaterThan(0);
  for (const punto of puntos) {
    expect(Object.keys(punto).sort()).toEqual([
      'codigo',
      'estado',
      'inclinacionRef',
      'lat',
      'lng',
      'municipalidadId',
      'nombrePublico',
      'obra',
      'parametros',
      'radioM',
      'rumboRef',
      'siluetaUrl',
    ]);
    expect(Object.keys(punto.obra).sort()).toEqual(['estado', 'nombre']);
  }
});

import { crearAlmacen } from './sin-conexion/almacen.js';
import { elegirZona, type Coordenada } from '@obravecina/domain';
import { useEffect, useMemo, useState } from 'react';
import { configMapa, type ConfigMapa } from './zona.js';
import { claveZona, leerZonas, type ZonaMapa } from './zonas.js';

async function zonasLocales() {
  const almacen = await crearAlmacen();
  const lista = (await almacen?.listar()) ?? [];
  return leerZonas(lista.map((m) => ({ ...m, pmtilesUrl: m.url, bytes: m.tam }))).sort(
    (a, b) => b.version - a.version,
  );
}

interface Solicitud {
  municipalidadId?: string | undefined;
  centro?: Coordenada | undefined;
  config?: ConfigMapa | undefined;
}

export function useZonaMapa({
  municipalidadId,
  centro,
  config,
}: Solicitud): ConfigMapa & { pendiente?: boolean; zonas?: readonly ZonaMapa[] } {
  const [zonas, setZonas] = useState<ZonaMapa[]>();
  useEffect(() => {
    if (config) return;
    const control = new AbortController();
    const consultar = async () => {
      if (navigator.onLine === false) return zonasLocales();
      const r = await fetch('/api/v1/mapa/zonas', {
        signal: control.signal,
        redirect: 'error',
      }).catch(() => undefined);
      if (!r) return control.signal.aborted ? [] : zonasLocales();
      return r.ok ? leerZonas(await r.json()) : [];
    };
    void consultar()
      .catch(() => [])
      .then((lista) => {
        if (!control.signal.aborted) setZonas(lista);
      });
    return () => control.abort();
  }, [config]);
  const lng = centro?.lng,
    lat = centro?.lat;
  return useMemo(() => {
    if (config) return config;
    const base = configMapa();
    if (!zonas) return { modo: 'demo' as const, pendiente: true };
    const zona = elegirZona(zonas, {
      ...(municipalidadId ? { municipalidadId } : {}),
      ...(lng !== undefined && lat !== undefined ? { centro: { lng, lat } } : {}),
    });
    if (!zona) return zonas.length ? { ...base, zonas } : base;
    const { pmtilesUrl, ...datos } = zona;
    return {
      ...(base.modo === 'real' && base.glyphsUrl ? { glyphsUrl: base.glyphsUrl } : {}),
      modo: 'real' as const,
      zonas,
      pmtilesUrl,
      copia: { ...datos, clave: claveZona(zona.municipalidadId, zona.version) },
    };
  }, [config, zonas, municipalidadId, lng, lat]);
}

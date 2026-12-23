import type { AreaGeoJson } from '@obravecina/domain';
import { useEffect, useRef, useState } from 'react';

async function pedirArea(cui: string): Promise<AreaGeoJson | null> {
  try {
    const r = await fetch(`/api/v1/obras/${encodeURIComponent(cui)}/area`, {
      mode: 'same-origin',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!r.ok) return null;
    const { area } = (await r.json()) as { area: AreaGeoJson | null };
    return area ?? null;
  } catch {
    return null;
  }
}

export function useAreasObra(cuis: readonly string[]): ReadonlyMap<string, AreaGeoJson | null> {
  const pedidos = useRef(new Set<string>());
  const [areas, guardar] = useState(() => new Map<string, AreaGeoJson | null>());
  useEffect(() => {
    for (const cui of cuis) {
      if (!cui || pedidos.current.has(cui)) continue;
      // Reservar antes del fetch también deduplica solicitudes en curso.
      pedidos.current.add(cui);
      void pedirArea(cui).then((area) => guardar((previa) => new Map(previa).set(cui, area)));
    }
  }, [cuis]);
  return areas;
}

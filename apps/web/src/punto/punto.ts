import { useEffect, useState } from 'react';

/** `PuntoPublico` de contracts/captura.openapi.yaml. */
export interface PuntoPublico {
  readonly codigo: string;
  readonly nombrePublico: string;
  readonly lat: number;
  readonly lng: number;
  readonly radioM: number;
  readonly rumboRef?: number;
  readonly inclinacionRef?: number;
  readonly estado: 'activo' | 'inactivo';
  readonly siluetaUrl?: string | null;
  readonly parametros: {
    readonly esperaGpsS: number;
    readonly disparoManualTrasS: number;
    readonly toleranciaRumboGrados: number;
    readonly toleranciaInclinacionGrados: number;
    readonly envioPendienteMaxHoras: number;
  };
  readonly obra: {
    readonly nombre: string;
    readonly estado: 'activa' | 'terminada' | 'inactiva';
    /** CUI público de la obra: el enlace a proponer un punto (005 D-71). */
    readonly cui?: string;
  };
  readonly municipalidadId?: string;
}

export type CargaPunto =
  | { readonly estado: 'cargando' }
  | { readonly estado: 'no_encontrado' }
  | { readonly estado: 'error' }
  | { readonly estado: 'ok'; readonly punto: PuntoPublico };

/** `GET /v1/puntos/{codigo}`; sin red, la sirve la caché del service worker (D-24). */
export function usePunto(codigo: string): CargaPunto {
  const [carga, setCarga] = useState<CargaPunto>({ estado: 'cargando' });
  useEffect(() => {
    let vigente = true;
    setCarga({ estado: 'cargando' });
    fetch(`/api/v1/puntos/${encodeURIComponent(codigo)}`)
      .then(async (r) => {
        if (r.status === 404) return { estado: 'no_encontrado' } as const;
        if (!r.ok) return { estado: 'error' } as const;
        return { estado: 'ok', punto: (await r.json()) as PuntoPublico } as const;
      })
      .catch(() => ({ estado: 'error' }) as const)
      .then((c) => vigente && setCarga(c));
    return () => {
      vigente = false;
    };
  }, [codigo]);
  return carga;
}

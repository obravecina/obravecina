/** Cliente de `GET /api/v1/publica/obras` (010 FR-015; contracts/publica.openapi.yaml). */

export interface ObraEnListaWeb {
  readonly cui: string;
  readonly nombre: string;
  readonly estado: 'activa' | 'terminada';
  readonly municipalidad: string;
  readonly demostracion: boolean;
  readonly puntos: number;
  readonly ultimaFotoEn: string | null;
  readonly generadaEn: string;
}

export interface ListaObrasWeb {
  readonly obras: readonly ObraEnListaWeb[];
  /** CUI para pedir la página siguiente; `null` en la última. */
  readonly siguiente: string | null;
}

/** Pide una página de la lista; lanza si la red o el servidor fallan (la pantalla avisa). */
export async function pedirListaObras(
  ejecutar: typeof fetch,
  desde?: string | null,
): Promise<ListaObrasWeb> {
  const url =
    desde === undefined || desde === null
      ? '/api/v1/publica/obras'
      : `/api/v1/publica/obras?desde=${encodeURIComponent(desde)}`;
  const r = await ejecutar(url);
  if (!r.ok) throw new Error('respuesta');
  return (await r.json()) as ListaObrasWeb;
}

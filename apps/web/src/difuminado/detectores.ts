export interface DetectorPublicado {
  readonly nombre: string;
  readonly version: string;
  readonly bajoMeta: boolean;
}

/** FR-018: el aviso sale de la versión publicada, nunca de una decisión del teléfono. */
export async function placasBajoMetaPublicado(): Promise<boolean> {
  try {
    const respuesta = await fetch('/api/v1/detectores');
    if (!respuesta.ok) return false;
    const lista = (await respuesta.json()) as DetectorPublicado[];
    return lista.some((d) => d.nombre === 'placas' && d.bajoMeta === true);
  } catch {
    return false;
  }
}

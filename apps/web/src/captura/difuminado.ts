import { puedeSubirse, type ResultadoDifuminado } from '@obravecina/edge-blur';

/**
 * T054: la foto capturada pasa por el punto de entrada de 002 (FR-012). Mientras 002 no exista,
 * solo hay un difuminado falso para las pruebas, con `VITE_DIFUMINADO_FALSO=1` y nunca en un build
 * de producción. Sin difuminado devuelve `undefined`: la foto no se envía ni se encola.
 */
export async function difuminar(foto: Blob): Promise<Blob | undefined> {
  const resultado: ResultadoDifuminado =
    import.meta.env.DEV && import.meta.env.VITE_DIFUMINADO_FALSO === '1'
      ? { estado: 'ok', imagen: new Uint8Array(await foto.arrayBuffer()), regionesDifuminadas: 0 }
      : { estado: 'error', motivo: '002 no disponible' };
  return puedeSubirse(resultado)
    ? new Blob([new Uint8Array(resultado.imagen)], { type: foto.type })
    : undefined;
}

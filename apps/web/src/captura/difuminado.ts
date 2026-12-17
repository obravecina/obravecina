import { puedeSubirse, type ResultadoDifuminado } from '@obravecina/edge-blur';
import { procesarFotoTelefono } from '../difuminado/cliente.js';

/**
 * T054: la foto capturada pasa por el punto de entrada de 002 (FR-012). Mientras 002 no exista,
 * solo hay un difuminado falso para las pruebas, con `VITE_DIFUMINADO_FALSO=1` y nunca en un build
 * de producción. Sin difuminado devuelve `undefined`: la foto no se envía ni se encola.
 */
export async function difuminar(foto: Blob): Promise<Blob | undefined> {
  const resultado: ResultadoDifuminado =
    import.meta.env.DEV && import.meta.env.VITE_DIFUMINADO_FALSO === '1'
      ? {
          estado: 'ok',
          archivo: new Uint8Array(await foto.arrayBuffer()),
          tipoMime: 'image/webp',
          zonasAuto: 0,
          zonasVecino: 0,
          versionDetectores: 'falso',
          placasBajoMeta: false,
        }
      : await procesarFotoTelefono(foto).catch((): ResultadoDifuminado => ({
          estado: 'error',
          motivo: 'modelo_no_carga',
        }));
  return puedeSubirse(resultado)
    ? new Blob([new Uint8Array(resultado.archivo)], { type: resultado.tipoMime })
    : undefined;
}

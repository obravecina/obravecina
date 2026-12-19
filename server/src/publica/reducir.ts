import { claveReducida, numeroVigente, objetoReducido } from '@obravecina/domain';
import type {
  AlmacenFotos,
  ReductorImagenes,
  RepositorioReducidas,
  VersionReducida,
} from '@obravecina/ports';

/**
 * Versiones livianas de una foto aprobada (007; D-96, FR-018). La usan la aprobación del panel y
 * la tarea `reducidas`. El objeto de `aprobadas/` nunca se publica: solo salen los dos WebP sin
 * metadatos que se guardan en `reducidas/v-{clave}-{ancho}.webp`.
 */
export interface DependenciasReducir {
  readonly almacen: AlmacenFotos;
  readonly reducidas: RepositorioReducidas;
  readonly reductor: ReductorImagenes;
}

export type ResultadoReducir =
  | { readonly estado: 'creada'; readonly version: VersionReducida }
  /** Ya tenía versiones: no se duplican. */
  | { readonly estado: 'existente'; readonly version: VersionReducida }
  /** El objeto aprobado no está en el almacén. */
  | { readonly estado: 'sin_objeto' };

/** Anchos y calidad vigentes del catálogo (solo código: no cambian por municipalidad). */
export function anchosReducidos(): readonly [number, number] {
  return [numeroVigente('publica.reducida_ancho_px'), numeroVigente('publica.ampliada_ancho_px')];
}

/** Genera y guarda las dos versiones. Lanza si el reductor o el almacén fallan. */
export async function reducirFoto(
  deps: DependenciasReducir,
  capturaId: string,
  objetoAprobado: string,
): Promise<ResultadoReducir> {
  const { almacen, reducidas, reductor } = deps;
  const previa = await reducidas.deCaptura(capturaId);
  if (previa) return { estado: 'existente', version: previa };
  const original = await almacen.leer(objetoAprobado);
  if (!original) return { estado: 'sin_objeto' };

  const calidad = numeroVigente('publica.webp_calidad');
  const anchos = anchosReducidos();
  const clave = claveReducida();
  const guardados: string[] = [];
  try {
    for (const ancho of anchos) {
      const bytes = await reductor.reducir(original, ancho, calidad);
      const objeto = objetoReducido(clave, ancho);
      await almacen.guardar(objeto, bytes, 'image/webp');
      guardados.push(objeto);
    }
    await reducidas.guardar(capturaId, clave, anchos);
  } catch (error) {
    // Sin la fila, un objeto suelto no se serviría nunca: se limpia para no dejar basura.
    for (const objeto of guardados) await almacen.borrar(objeto).catch(() => {});
    throw error;
  }
  return { estado: 'creada', version: { clave, anchos } };
}

/** Borra los objetos de una versión liviana (retiro, reinicio de la demostración). */
export async function borrarObjetosReducidos(
  almacen: Pick<AlmacenFotos, 'borrar'>,
  version: VersionReducida,
): Promise<void> {
  for (const ancho of version.anchos) await almacen.borrar(objetoReducido(version.clave, ancho));
}

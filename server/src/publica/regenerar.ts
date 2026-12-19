import { armarInstantanea, numeroVigente } from '@obravecina/domain';
import type { FilaInstantanea, RepositorioPaginaPublica, Reloj } from '@obravecina/ports';

/**
 * Regeneración de la instantánea de la página pública (007; research.md D-94, FR-010). La usan la
 * aprobación y el retiro de fotos, las respuestas y preguntas del panel, la ruta pública y las
 * tareas programadas. Nunca lanza: lo que pase aquí no debe deshacer la acción del funcionario.
 */
export interface DependenciasRegenerar {
  readonly paginaPublica: RepositorioPaginaPublica;
  readonly reloj: Reloj;
}

export type EstadoRegeneracion =
  /** Se guardó una versión nueva. */
  | 'regenerada'
  /** Otra instancia regeneró primero: se devuelve la suya. */
  | 'otra_instancia'
  /** La obra es `inactiva` o no existe: no se regenera. */
  | 'sin_obra'
  /** Hubo un error: la instantánea queda `sucia` y se devuelve la anterior. */
  | 'fallo';

export interface ResultadoRegeneracion {
  readonly estado: EstadoRegeneracion;
  readonly fila: FilaInstantanea | undefined;
}

export async function regenerarInstantanea(
  deps: DependenciasRegenerar,
  obraId: string,
  /** Solo regenera si la fila sigue en esa versión: dos lecturas a la vez suben `version` una vez. */
  versionEsperada?: number,
): Promise<ResultadoRegeneracion> {
  const { paginaPublica, reloj } = deps;
  const ahora = reloj.ahora();
  let cui: string | undefined;
  let anterior: FilaInstantanea | undefined;
  try {
    const entrada = await paginaPublica.entradaInstantanea(obraId);
    if (!entrada) return { estado: 'sin_obra', fila: undefined };
    cui = entrada.obra.cui;
    anterior = await paginaPublica.leer(cui);
    if (versionEsperada !== undefined && anterior && anterior.version !== versionEsperada) {
      return { estado: 'otra_instancia', fila: anterior };
    }
    const datos = armarInstantanea(entrada, ahora, {
      minimoPublicar: numeroVigente('opinion.minimo_publicar'),
      rachaMinSemanas: numeroVigente('publica.racha_min_semanas'),
    });
    const guardada = await paginaPublica.guardar(obraId, cui, datos, anterior?.version ?? null);
    // Si otra instancia ganó, se devuelve la suya; si no, la que se acaba de guardar.
    const fila = await paginaPublica.leer(cui);
    return { estado: guardada ? 'regenerada' : 'otra_instancia', fila };
  } catch {
    try {
      await paginaPublica.marcarSucia(obraId, ahora);
    } catch {
      // Sin base no hay nada más que hacer: la tarea programada lo reintenta.
    }
    return { estado: 'fallo', fila: anterior };
  }
}

/**
 * Metas del barrio (007 US3; FR-007, research.md D-97 y D-98). Lógica pura: solo números y una
 * clave del catálogo (`publica.metas.<tipo>`); ningún campo de persona. Las semanas son las de
 * Lima (`lunesSemanaLima`, sin cambios).
 */
import { lunesAnterior } from './resultados.js';
import { lunesSemanaLima } from './semana-lima.js';

/** `valor` y `total` son siempre enteros ≥ 1: una meta que no se cumple no se incluye. */
export interface MetaBarrio {
  readonly tipo: 'racha_semanas' | 'puntos_con_foto_semana' | 'respuestas_publicadas';
  readonly valor: number;
  readonly total?: number;
}

export interface FotoParaMetas {
  readonly puntoId: string;
  readonly capturadaEn: Date;
}

export interface PuntoParaMetas {
  readonly id: string;
  readonly estado: 'activo' | 'inactivo';
}

export interface RespuestaParaMetas {
  readonly estado: 'publicada' | 'retirada';
}

/**
 * Semanas seguidas con al menos una foto, contadas hacia atrás. La semana en curso sin foto
 * todavía no corta la racha: se cuenta desde la anterior (D-98).
 */
export function rachaSemanas(
  lunesConFoto: ReadonlySet<string> | readonly string[],
  lunesActual: string,
): number {
  const con = lunesConFoto instanceof Set ? lunesConFoto : new Set(lunesConFoto);
  let atras = con.has(lunesActual) ? 0 : 1;
  let racha = 0;
  while (con.has(lunesAnterior(lunesActual, atras))) {
    racha++;
    atras++;
  }
  return racha;
}

/**
 * Las metas que se cumplen hoy, en este orden: racha, puntos con foto esta semana, respuestas.
 * `rachaMin` sale de `publica.racha_min_semanas`.
 */
export function calcularMetas(
  fotos: readonly FotoParaMetas[],
  puntos: readonly PuntoParaMetas[],
  respuestas: readonly RespuestaParaMetas[],
  ahora: Date,
  rachaMin: number,
): readonly MetaBarrio[] {
  const metas: MetaBarrio[] = [];
  const actual = lunesSemanaLima(ahora);
  const activos = new Map(puntos.filter((p) => p.estado === 'activo').map((p) => [p.id, p]));
  const deLaObra = new Set(puntos.map((p) => p.id));
  const lunesConFoto = new Set<string>();
  const conFotoEstaSemana = new Set<string>();
  for (const f of fotos) {
    if (!deLaObra.has(f.puntoId)) continue;
    const lunes = lunesSemanaLima(f.capturadaEn);
    lunesConFoto.add(lunes);
    if (lunes === actual && activos.has(f.puntoId)) conFotoEstaSemana.add(f.puntoId);
  }

  const racha = rachaSemanas(lunesConFoto, actual);
  if (racha >= rachaMin && racha >= 1) metas.push({ tipo: 'racha_semanas', valor: racha });

  if (conFotoEstaSemana.size >= 1) {
    metas.push({
      tipo: 'puntos_con_foto_semana',
      valor: conFotoEstaSemana.size,
      total: activos.size,
    });
  }

  const publicadas = respuestas.filter((r) => r.estado === 'publicada').length;
  if (publicadas >= 1) metas.push({ tipo: 'respuestas_publicadas', valor: publicadas });
  return metas;
}

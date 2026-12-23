import { distanciaM, type Coordenada } from '@obravecina/domain';
import type { PuntoPublico } from '../punto/punto.js';
import { distanciaAlPunto, type DistanciaPunto } from './ubicacion.js';
import { UMBRAL_LEJOS_M } from './zona.js';

export interface GrupoObra {
  readonly clave: string;
  readonly obra: PuntoPublico['obra'];
  readonly puntos: readonly PuntoPublico[];
}

export interface PuntoCercano {
  readonly punto: PuntoPublico;
  readonly distancia: DistanciaPunto;
}

/**
 * Agrupa los puntos por obra (D-181): usa `obra.cui` cuando existe y `obra.nombre` si no,
 * conservando el orden en que aparece cada obra por primera vez.
 */
export function agruparPorObra(puntos: readonly PuntoPublico[]): GrupoObra[] {
  const mapa = new Map<string, { obra: PuntoPublico['obra']; puntos: PuntoPublico[] }>();
  for (const punto of puntos) {
    const clave = punto.obra.cui ? `cui:${punto.obra.cui}` : `nombre:${punto.obra.nombre}`;
    let grupo = mapa.get(clave);
    if (!grupo) {
      grupo = { obra: punto.obra, puntos: [] };
      mapa.set(clave, grupo);
    }
    grupo.puntos.push(punto);
  }
  return Array.from(mapa.entries(), ([clave, { obra, puntos: lista }]) => ({
    clave,
    obra,
    puntos: lista,
  }));
}

/**
 * Filtra los puntos a `limiteM` o menos (por defecto `UMBRAL_LEJOS_M`) y los ordena de menor a
 * mayor distancia en el teléfono (FR-003, FR-009, D-181).
 */
export function cercanos(
  puntos: readonly PuntoPublico[],
  posicion: Coordenada,
  limiteM: number = UMBRAL_LEJOS_M,
): PuntoCercano[] {
  return puntos
    .map((punto) => ({ punto, metros: distanciaM(posicion, punto) }))
    .filter((item) => item.metros <= limiteM)
    .sort((a, b) => a.metros - b.metros)
    .map(({ punto }) => ({ punto, distancia: distanciaAlPunto(posicion, punto) }));
}

function normalizar(texto: string) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function filtrarPuntos(
  puntos: readonly PuntoPublico[],
  consulta: string,
  nombres: ReadonlyMap<string, string>,
) {
  const texto = normalizar(consulta.trim());
  if (!texto) return puntos;
  const palabras = texto.split(/\s+/);
  return puntos.filter((p) => {
    const ficha = normalizar(
      [
        nombres.get(p.municipalidadId ?? ''),
        p.obra.cui,
        p.obra.nombre,
        p.nombrePublico,
        p.codigo,
      ].join(' '),
    );
    return palabras.every((palabra) => ficha.includes(palabra));
  });
}

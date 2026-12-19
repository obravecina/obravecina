import type {
  AlmacenFotos,
  ProveedorClaves,
  Reloj,
  RepositorioCapturas,
  RepositorioDetectores,
  OrigenPedido,
  RepositorioCasos,
  RepositorioGrupos,
  RepositorioHuellas,
  RepositorioOpiniones,
  RepositorioPreguntasFrecuentes,
  RepositorioPropuestas,
  RepositorioPuntos,
  RepositorioResultados,
  RepositorioTemas,
} from '@obravecina/ports';

/** Los puertos que usan las rutas /api/v1 de la captura (001). Los inyecta main con el contenedor. */
export interface DependenciasV1 {
  readonly puntos: RepositorioPuntos;
  readonly capturas: RepositorioCapturas;
  readonly claves: ProveedorClaves;
  readonly almacen: AlmacenFotos;
  readonly reloj: Reloj;
  /** Detectores vigentes. Sin él, GET /v1/detectores responde una lista vacía. */
  readonly detectores?: RepositorioDetectores;
  readonly temas?: RepositorioTemas;
  readonly opiniones?: RepositorioOpiniones;
  readonly resultados?: RepositorioResultados;
  readonly huellas?: RepositorioHuellas;
  readonly grupos?: RepositorioGrupos;
  readonly origen?: OrigenPedido;
  /** Propuestas de puntos de los vecinos (005). Sin él, esas rutas no existen. */
  readonly propuestas?: RepositorioPropuestas;
  /** Preguntas con código de caso (006). Sin él, esas rutas no existen. */
  readonly casos?: RepositorioCasos;
  /** Preguntas frecuentes (006). Sin él, esas rutas no existen. */
  readonly preguntasFrecuentes?: RepositorioPreguntasFrecuentes;
}

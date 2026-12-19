import type {
  AlmacenFotos,
  EntradaAuditoriaNueva,
  ColaDeEnvios,
  ContadorLimites,
  RepositorioCargasCsv,
  RepositorioClavesApi,
  RepositorioEventosHechos,
  RepositorioObrasApi,
  RepositorioWebhooks,
  ResolvedorDns,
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
  RepositorioPaginaPublica,
  RepositorioReducidas,
  ReductorImagenes,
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
  /** Instantánea de la página pública (007 D-94). Sin ella y `reducidas`, esas rutas no existen. */
  readonly paginaPublica?: RepositorioPaginaPublica;
  /** Versiones livianas de las fotos aprobadas (007 D-96). */
  readonly reducidas?: RepositorioReducidas;
  /** Reducción de imágenes a WebP (007 D-96). */
  readonly reductor?: ReductorImagenes;
  /** Claves de cliente de la API (008). Sin ellas, las rutas con clave no existen. */
  readonly clavesApi?: RepositorioClavesApi;
  /** Altas y cambios de obras por clave (008 D-113). */
  readonly obrasApi?: RepositorioObrasApi;
  /** Contador de los límites de uso de la API (008 FR-007). */
  readonly contadorLimites?: ContadorLimites;
  /** Cargas del CSV de obras (008). */
  readonly cargasCsv?: RepositorioCargasCsv;
  /** Suscripciones y envíos (008). Solo con `OBRAVECINA_CIFRADO_WEBHOOKS` válida. */
  readonly webhooks?: RepositorioWebhooks;
  /** Clave que cifra los secretos de las suscripciones (32 bytes). Va con `webhooks`. */
  readonly claveCifradoWebhooks?: Uint8Array;
  /** Cola de envíos de la nube elegida. Va con `webhooks`. */
  readonly colaDeEnvios?: ColaDeEnvios;
  /** Deja una entrada en la auditoría de la municipalidad (las acciones hechas con una clave de la API). */
  readonly auditar?: (entrada: EntradaAuditoriaNueva) => Promise<void>;
  /** Resolución de nombres para validar el destino de las suscripciones (008 D-114). Va con `webhooks`. */
  readonly dns?: ResolvedorDns;
  /** Hechos que además dejan un evento de salida (008). */
  readonly eventosHechos?: RepositorioEventosHechos;
}

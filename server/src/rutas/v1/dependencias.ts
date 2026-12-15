import type {
  AlmacenFotos,
  ProveedorClaves,
  Reloj,
  RepositorioCapturas,
  RepositorioPuntos,
} from '@obravecina/ports';

/** Los puertos que usan las rutas /api/v1 de la captura (001). Los inyecta main con el contenedor. */
export interface DependenciasV1 {
  readonly puntos: RepositorioPuntos;
  readonly capturas: RepositorioCapturas;
  readonly claves: ProveedorClaves;
  readonly almacen: AlmacenFotos;
  readonly reloj: Reloj;
}

/**
 * Manifiesto de modelos incluido en el JavaScript de la app (D-36, FR-008).
 * La huella viaja con el código; no se descarga de otro origen.
 */

export type NombreDetector = 'caras' | 'placas';

export interface ModeloVigente {
  readonly nombre: NombreDetector;
  readonly version: string;
  readonly sha256: string;
  readonly archivo: string;
  readonly origen: string;
  /** Porcentaje medido; nulo mientras no haya conjunto de evaluación (T043, T037). */
  readonly coberturaMedida: number | null;
  /** Solo placas: verdadero si la cobertura publicada no alcanza SC-002. */
  readonly bajoMeta: boolean;
}

export const modelosVigentes: readonly ModeloVigente[] = [
  {
    nombre: 'caras',
    version: '2023mar',
    sha256: '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4',
    archivo: 'caras-2023mar.onnx',
    origen:
      'https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx',
    coberturaMedida: null,
    bajoMeta: false,
  },
  {
    nombre: 'placas',
    version: '2023mar',
    sha256: '6d4978a7b6d25514d5e24811b82bfb511d166bdd8ca3b03aa63c1623d4d039c7',
    archivo: 'placas-2023mar.onnx',
    origen:
      'https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/license_plate_detection_yunet/license_plate_detection_lpd_yunet_2023mar.onnx',
    // La muestra de evaluación todavía no está (T043). Hasta medir SC-002, el aviso de FR-018
    // queda activo: la versión publicada no puede afirmar que cumple la meta.
    coberturaMedida: null,
    bajoMeta: true,
  },
];

export function placasBajoMeta(modelos: readonly ModeloVigente[] = modelosVigentes): boolean {
  return modelos.some((m) => m.nombre === 'placas' && m.bajoMeta);
}

export function versionDetectores(modelos: readonly ModeloVigente[] = modelosVigentes): string {
  return modelos.map((m) => `${m.nombre}-${m.version}`).join('+');
}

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
}

export const modelosVigentes: readonly ModeloVigente[] = [
  {
    nombre: 'caras',
    version: '2023mar',
    sha256: '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4',
    archivo: 'caras-2023mar.onnx',
    origen:
      'https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx',
  },
  {
    nombre: 'placas',
    version: '2023mar',
    sha256: '6d4978a7b6d25514d5e24811b82bfb511d166bdd8ca3b03aa63c1623d4d039c7',
    archivo: 'placas-2023mar.onnx',
    origen:
      'https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/license_plate_detection_yunet/license_plate_detection_lpd_yunet_2023mar.onnx',
  },
];

export function versionDetectores(modelos: readonly ModeloVigente[] = modelosVigentes): string {
  return modelos.map((m) => `${m.nombre}-${m.version}`).join('+');
}

import type { RolPanel } from '@obravecina/domain';

export interface SesionWeb {
  readonly funcionarioId?: string;
  readonly municipalidadId?: string;
  readonly rol: RolPanel;
  readonly demostracion?: boolean;
  readonly funcionarioPrueba?: boolean;
  readonly venceEn: string;
  readonly inactivaEn?: string;
  readonly codigos?: string[] | undefined;
}

export interface ObraResumen {
  readonly id: string;
  readonly nombre: string;
}

export interface TemaConteo {
  readonly temaId: string;
  readonly textoEs?: string;
  readonly textoEn?: string;
  readonly cantidad: number;
}

export interface SemanaTendencia {
  readonly semana: string;
  readonly base: number;
  readonly pocasOpiniones: boolean;
  readonly promedio: number | null;
}

export interface PuntoSinFotosWeb {
  readonly puntoId: string;
  readonly nombre?: string;
  readonly ultimaFoto: string | null;
}

export interface VistaObraWeb {
  readonly obra: ObraResumen;
  readonly base?: number;
  readonly pocasOpiniones?: boolean;
  readonly promedio?: number | null;
  readonly distribucion?: readonly number[] | null;
  readonly temasTop?: readonly TemaConteo[] | null;
  readonly tendencia?: readonly SemanaTendencia[];
  readonly contadores: {
    readonly fotos: number;
    readonly comentarios: number;
    readonly preguntas: number;
    readonly propuestas: number;
  };
  readonly puntosSinFotos: readonly PuntoSinFotosWeb[];
  readonly grupoAdvertencia?: {
    readonly id?: string;
    readonly cantidad: number;
    readonly dia: string;
  } | null;
}

export interface FotoColaWeb {
  readonly id: string;
  readonly puntoId: string;
  readonly puntoNombre?: string;
  readonly capturadaEn: string;
  readonly capturaManual: boolean;
  readonly ubicacionImprecisa: boolean;
  readonly corregidaEnServidor: boolean;
  readonly porVencer: boolean;
  readonly borrarDespuesDe: string;
}

export interface ComentarioPendienteWeb {
  readonly id: string;
  readonly puntoId: string;
  readonly puntoNombre?: string;
  readonly semana: string;
  readonly calificacion: number;
  readonly comentario: string;
  readonly comentarioTuvoOcultamiento: boolean;
  readonly creadaEn: string;
}

export type ErrorPanelWeb =
  | 'credenciales_invalidas'
  | 'sin_sesion'
  | 'conexion'
  | 'demo_no_disponible'
  | 'prohibido'
  | 'ya_moderado'
  | 'motivo_invalido'
  | 'nota_muy_larga'
  | 'error_borrado'
  | 'error_difuminado'
  | 'decision_invalida'
  | 'archivo_no_encontrado';

/**
 * Reglas puras de los casos (006 FR-010, FR-012, FR-028, FR-029; research.md D-82, D-83, D-84).
 * La base impone las mismas transiciones con el disparador `validar_transicion_caso`.
 * Citado: data-model.md `casos.estado`, `casos.requiere_persona`, `casos.motivo_archivo`,
 * `casos.borrar_en`.
 */

export const ESTADOS_CASO = [
  'abierto',
  'en_revision',
  'respondido',
  'atencion_personal',
  'cerrado',
  'archivado',
] as const;
export type EstadoCaso = (typeof ESTADOS_CASO)[number];

export type ViaCaso = 'emergencia' | 'denuncia' | 'consulta';
export type MarcaCaso = 'sensible' | 'peligro';
export type MotivoArchivo = 'abusiva' | 'spam' | 'fuera_de_tema' | 'otro';

const ABIERTOS: readonly EstadoCaso[] = ['abierto', 'en_revision', 'atencion_personal'];

const PERMITIDAS: Readonly<Record<EstadoCaso, readonly EstadoCaso[]>> = {
  abierto: ['en_revision', 'respondido', 'archivado'],
  en_revision: ['respondido', 'archivado'],
  atencion_personal: ['respondido', 'archivado'],
  respondido: ['atencion_personal', 'cerrado'],
  cerrado: [],
  archivado: [],
};

export type ResultadoTransicion =
  | { readonly ok: true; readonly requierePersona: boolean }
  | { readonly ok: false; readonly motivo: 'transicion_invalida' | 'falta_motivo_archivo' };

/**
 * Valida un cambio de estado. `requierePersona` se vuelve `true` con "No me sirvió"
 * (`respondido` → `atencion_personal`) y nunca vuelve a `false` (FR-019).
 */
export function transicionCaso(
  caso: { readonly estado: EstadoCaso; readonly requierePersona: boolean },
  hacia: EstadoCaso,
  opciones: { readonly motivoArchivo?: MotivoArchivo } = {},
): ResultadoTransicion {
  if (!PERMITIDAS[caso.estado].includes(hacia)) return { ok: false, motivo: 'transicion_invalida' };
  if (hacia === 'archivado' && opciones.motivoArchivo === undefined) {
    return { ok: false, motivo: 'falta_motivo_archivo' };
  }
  return { ok: true, requierePersona: caso.requierePersona || hacia === 'atencion_personal' };
}

export type VistaPublica =
  'revisada' | 'atencion_personal' | 'respondido' | 'cerrado' | 'archivado';

export interface EstadoPublico {
  readonly vista: VistaPublica;
  /** "Sigue en revisión": el caso está vencido (FR-029). */
  readonly sigueEnRevision: boolean;
  /** Canal oficial que se ofrece al vecino; solo en un caso archivado. */
  readonly canal?: 'general';
}

/** Lo que ve el vecino de su caso, sin marca ni barrera ni notas. */
export function estadoPublico(caso: {
  readonly estado: EstadoCaso;
  readonly vencido: boolean;
}): EstadoPublico {
  const sigueEnRevision = caso.vencido && ABIERTOS.includes(caso.estado);
  switch (caso.estado) {
    case 'abierto':
    case 'en_revision':
      return { vista: 'revisada', sigueEnRevision };
    case 'atencion_personal':
      return { vista: 'atencion_personal', sigueEnRevision };
    case 'respondido':
      return { vista: 'respondido', sigueEnRevision: false };
    case 'cerrado':
      return { vista: 'cerrado', sigueEnRevision: false };
    case 'archivado':
      return { vista: 'archivado', sigueEnRevision: false, canal: 'general' };
  }
}

const MS_DIA = 24 * 60 * 60 * 1000;

/** Vencido: sin respuesta pasado `caso.respuesta_objetivo_dias` corridos (D-83). No se guarda. */
export function vencido(
  caso: { readonly estado: EstadoCaso; readonly ultimaActualizacionEn: Date },
  ahora: Date,
  diasObjetivo: number,
): boolean {
  if (!ABIERTOS.includes(caso.estado)) return false;
  return ahora.getTime() - caso.ultimaActualizacionEn.getTime() > diasObjetivo * MS_DIA;
}

/** Sensible: emergencia, denuncia o cualquier marca (FR-028). */
export function esSensible(caso: {
  readonly via: ViaCaso;
  readonly marca: MarcaCaso | null;
}): boolean {
  return caso.via === 'emergencia' || caso.via === 'denuncia' || caso.marca !== null;
}

/** Orden de la cola: 1 emergencia, 2 denuncia o sensible, 3 peligro, 4 vencido, 5 el resto. */
export function prioridad(caso: {
  readonly via: ViaCaso;
  readonly marca: MarcaCaso | null;
  readonly vencido: boolean;
}): 1 | 2 | 3 | 4 | 5 {
  if (caso.via === 'emergencia') return 1;
  if (caso.via === 'denuncia' || caso.marca === 'sensible') return 2;
  if (caso.marca === 'peligro') return 3;
  if (caso.vencido) return 4;
  return 5;
}

/** `borrar_en`: la fecha de cierre más `caso.retencion_dias` vigente al cerrar (D-84). */
export function fechaBorrado(cerradoEn: Date, retencionDias: number): Date {
  return new Date(cerradoEn.getTime() + retencionDias * MS_DIA);
}

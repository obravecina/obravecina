import {
  catalogo,
  validarRangoAbajo,
  validarValor,
  type NivelConfigurable,
  type ValorParametro,
} from '@obravecina/domain';
import type {
  ActorOperacion,
  AfectadaPorEstrechamiento,
  AmbitoConfiguracion,
  MotivoFijar,
  NivelConfiguracion,
  ParametroResueltoPanel,
  RepositorioConfiguracion,
} from '@obravecina/ports';

/**
 * Casos de uso de la configuración por niveles (009 US5; research.md D-138 a D-140). Validan con
 * el dominio antes de escribir, escriben con la credencial de quien pide (la base es la segunda
 * línea: RLS y `validar_valor_parametro`) y dejan la auditoría con `service_role` por la función
 * `auditar` que inyecta cada ruta. No guardan valores entre pedidos (FR-011).
 */

export interface RangoNumerico {
  readonly min: number;
  readonly max: number;
}

export type CodigoConfiguracion =
  | 'fuera_de_rango'
  | 'menos_privado'
  | 'nivel_no_autorizado'
  | 'solo_codigo'
  | 'tipo'
  | 'sin_permiso'
  | 'version_cambiada'
  | 'maximo_bajo_activos'
  | 'no_encontrado';

export interface ErrorConfiguracion {
  readonly ok: false;
  readonly estado: 403 | 404 | 409 | 422;
  readonly codigo: CodigoConfiguracion;
  readonly rango?: RangoNumerico;
}

export interface Destino {
  readonly actor: ActorOperacion;
  readonly nivel: NivelConfiguracion;
  readonly ambito: AmbitoConfiguracion;
  /** El rol y la sesión pueden escribir en este nivel (la pantalla la lee como `puedeCambiar`). */
  readonly puedeEscribir: boolean;
}

export interface CambioAuditado {
  readonly accion: 'configuracion.cambiada' | 'configuracion.restablecida';
  readonly clave: string;
  readonly anterior: ValorParametro | null;
  readonly nuevo: ValorParametro | null;
}

export interface DependenciasConfiguracion {
  readonly repo: RepositorioConfiguracion;
  readonly auditar: (cambio: CambioAuditado) => Promise<void>;
}

/** Cómo responde la API a cada motivo de la base (contracts/configuracion.openapi.yaml). */
const RESPUESTA_DE_MOTIVO: Readonly<
  Record<MotivoFijar, { estado: ErrorConfiguracion['estado']; codigo: CodigoConfiguracion }>
> = {
  fuera_de_rango: { estado: 422, codigo: 'fuera_de_rango' },
  menos_privado: { estado: 422, codigo: 'menos_privado' },
  nivel_no_autorizado: { estado: 422, codigo: 'nivel_no_autorizado' },
  tipo: { estado: 422, codigo: 'tipo' },
  valor_no_permitido: { estado: 422, codigo: 'tipo' },
  solo_codigo: { estado: 403, codigo: 'solo_codigo' },
  sin_permiso: { estado: 403, codigo: 'sin_permiso' },
  version_cambiada: { estado: 409, codigo: 'version_cambiada' },
  maximo_bajo_activos: { estado: 409, codigo: 'maximo_bajo_activos' },
  clave_desconocida: { estado: 404, codigo: 'no_encontrado' },
  ambito_incoherente: { estado: 404, codigo: 'no_encontrado' },
};

export function errorDeMotivo(motivo: MotivoFijar, rango?: RangoNumerico): ErrorConfiguracion {
  const { estado, codigo } = RESPUESTA_DE_MOTIVO[motivo];
  return { ok: false, estado, codigo, ...(rango && { rango }) };
}

function tieneRango(r: ParametroResueltoPanel['rango']): r is RangoNumerico {
  return 'min' in r;
}

/** Todos los parámetros del nivel; `puedeCambiar` se reduce a lo que la sesión puede escribir. */
export async function leerConfiguracion(
  repo: RepositorioConfiguracion,
  destino: Destino,
): Promise<readonly ParametroResueltoPanel[]> {
  const resueltos = await repo.resueltos(destino.actor, destino.nivel, destino.ambito);
  return resueltos.map((p) => ({ ...p, puedeCambiar: p.puedeCambiar && destino.puedeEscribir }));
}

async function parametroActual(repo: RepositorioConfiguracion, destino: Destino, clave: string) {
  const lista = await leerConfiguracion(repo, destino);
  return lista.find((p) => p.clave === clave);
}

export interface EntradaCambio {
  readonly clave: string;
  readonly valor: ValorParametro;
  readonly rangoAbajo?: RangoNumerico;
  /** Versión del valor que leyó quien cambia (`If-Match`). */
  readonly version?: string | null;
}

export type ResultadoCambio =
  { readonly ok: true; readonly parametro: ParametroResueltoPanel } | ErrorConfiguracion;

export async function cambiarParametro(
  deps: DependenciasConfiguracion,
  destino: Destino,
  entrada: EntradaCambio,
): Promise<ResultadoCambio> {
  const { clave, valor, rangoAbajo, version } = entrada;
  if (!catalogo.some((p) => p.clave === clave)) return errorDeMotivo('clave_desconocida');
  if (!destino.puedeEscribir) return errorDeMotivo('sin_permiso');
  const antes = await parametroActual(deps.repo, destino, clave);
  const rangoArriba = antes && tieneRango(antes.rango) ? antes.rango : undefined;

  // La privacidad la juzga la base contra el valor del nivel de arriba (`referencia` = el propio
  // valor la deja pasar aquí); el resto de las reglas se comprueban antes de escribir.
  const valido = validarValor(clave, valor, destino.nivel as NivelConfigurable, valor, rangoArriba);
  if (!valido.ok) return errorDeMotivo(valido.motivo as MotivoFijar, rangoArriba);
  if (rangoAbajo) {
    const r = validarRangoAbajo(clave, valor, rangoAbajo, rangoArriba);
    if (!r.ok) return errorDeMotivo(r.motivo as MotivoFijar, rangoArriba);
  }

  const r = await deps.repo.fijar(
    destino.actor,
    destino.nivel,
    destino.ambito,
    clave,
    valor,
    rangoAbajo,
    version,
  );
  if (!r.ok) return errorDeMotivo(r.motivo, r.rango);
  await deps.auditar({
    accion: 'configuracion.cambiada',
    clave,
    anterior: antes?.valorPropio ?? null,
    nuevo: valor,
  });
  const despues = await parametroActual(deps.repo, destino, clave);
  return {
    ok: true,
    parametro: despues ?? { ...(antes as ParametroResueltoPanel), vigente: valor },
  };
}

export async function restablecerParametro(
  deps: DependenciasConfiguracion,
  destino: Destino,
  clave: string,
  version?: string | null,
): Promise<ResultadoCambio> {
  if (!catalogo.some((p) => p.clave === clave)) return errorDeMotivo('clave_desconocida');
  if (!destino.puedeEscribir) return errorDeMotivo('sin_permiso');
  const antes = await parametroActual(deps.repo, destino, clave);
  const r = await deps.repo.volverAlHeredado(
    destino.actor,
    destino.nivel,
    destino.ambito,
    clave,
    version,
  );
  if (!r.ok) return errorDeMotivo(r.motivo, r.rango);
  await deps.auditar({
    accion: 'configuracion.restablecida',
    clave,
    anterior: antes?.valorPropio ?? null,
    nuevo: null,
  });
  const despues = await parametroActual(deps.repo, destino, clave);
  return { ok: true, parametro: despues as ParametroResueltoPanel };
}

const llaveDeAfectada = (a: AfectadaPorEstrechamiento) =>
  `${a.municipalidadId}|${a.nivel}|${a.obraId ?? ''}|${a.puntoId ?? ''}`;

/**
 * Los valores propios de abajo que este cambio acaba de ajustar (D-139): los que ya estaban
 * ajustados antes del cambio no se vuelven a avisar.
 */
export async function afectadasPorEstrechamiento(
  repo: RepositorioConfiguracion,
  clave: string,
  nivel: NivelConfiguracion,
  antes: readonly AfectadaPorEstrechamiento[],
): Promise<readonly AfectadaPorEstrechamiento[]> {
  const previas = new Set(antes.map(llaveDeAfectada));
  const ahora = await repo.afectadasPorEstrechamiento(clave, nivel);
  return ahora.filter((a) => !previas.has(llaveDeAfectada(a)));
}

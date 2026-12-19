import { createClient } from '@aws-amplifygen3/backend-client-js';
import type {
  ContextoClaveApi,
  DatosObraApi,
  RepositorioObrasApi,
  ResultadoGuardarObra,
} from '@obravecina/ports';
import { ErrorDatos, type OpcionesBackendAmplify } from './backend.js';

/**
 * Obras escritas con una clave de cliente (008, T048; research.md D-113 revisada). Amplify no deja
 * crear ni asumir un rol propio (V-1), así que la llamada va por la Data API con la clave
 * publicable —rol `anon`, `rolbypassrls = false`, sin token de funcionaria— a la función
 * `SECURITY INVOKER` `guardar_obra_api`. La función fija el hash de la clave con
 * `set_config(..., true)` y las políticas de `anon` vuelven a comprobar en la base que la clave
 * existe, está activa, tiene el alcance y es de esa municipalidad. Sin `db-js`, sin `pg` y sin
 * `SET ROLE`; los parámetros viajan enlazados (JSON), nunca concatenados.
 */
export class RepositorioObrasApiAmplify implements RepositorioObrasApi {
  readonly #cliente: ReturnType<typeof createClient>;

  constructor(opciones: OpcionesBackendAmplify) {
    if (!opciones.clavePublicable) {
      throw new Error('Falta la variable AMPLIFY_BACKEND_PUBLISHABLE_KEY');
    }
    this.#cliente = createClient(opciones.urlBackend, opciones.clavePublicable, {
      ...(opciones.fetch && { global: { fetch: opciones.fetch } }),
    });
  }

  async guardar(
    contexto: ContextoClaveApi,
    cui: string,
    datos: DatosObraApi,
    versionEsperada: number | null,
  ): Promise<ResultadoGuardarObra> {
    if (!contexto.clave) throw new Error('guardar_obra_api necesita la clave en claro');
    const { data, error } = await this.#cliente.rpc('guardar_obra_api', {
      p_clave: contexto.clave,
      p_municipalidad_id: contexto.municipalidadId,
      p_cui: cui,
      p_datos: datos,
      p_version_esperada: versionEsperada,
    });
    if (error) throw new ErrorDatos('guardar_obra_api', error.code);
    const o = (data ?? {}) as { resultado?: string; version?: number | string };
    switch (o.resultado) {
      case 'creada':
      case 'actualizada':
      case 'sin_cambios':
      case 'version_distinta':
        return { resultado: o.resultado, version: Number(o.version) };
      case 'ajena':
      case 'sin_permiso':
        return { resultado: o.resultado };
      default:
        throw new ErrorDatos('guardar_obra_api (respuesta)', undefined);
    }
  }
}

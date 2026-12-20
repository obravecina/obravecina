import type {
  EntradaInstantanea,
  FilaInstantanea,
  InstantaneaPublica,
  RepositorioPaginaPublica,
  RepositorioReducidas,
  VersionReducida,
} from '@obravecina/ports';

/**
 * Página pública y versiones livianas en memoria (007 T015), para pruebas y desarrollo sin nube.
 * Siguen la semántica de la base: versión con control de carrera (CAS), obra visible solo si está
 * `activa` o `terminada` (la RLS de `instantaneas_publicas`) y claves únicas.
 */

export type EstadoObraEnMemoria = 'activa' | 'terminada' | 'inactiva';

interface FilaGuardada {
  datos: InstantaneaPublica;
  version: number;
  generadaEn: Date;
  sucia: boolean;
  suciaDesde: Date | null;
}

export class RepositorioPaginaPublicaEnMemoria implements RepositorioPaginaPublica {
  readonly #obras = new Map<string, { cui: string; estado: EstadoObraEnMemoria }>();
  readonly #entradas = new Map<string, EntradaInstantanea>();
  readonly #filas = new Map<string, FilaGuardada>();
  readonly #capturas = new Map<string, string>();
  readonly #puntos = new Map<string, string>();
  /** Lecturas que hizo la ruta pública (para las pruebas de carga y de aislamiento). */
  lecturas = 0;

  // --- Preparación de pruebas ---

  sembrarObra(
    obraId: string,
    cui: string,
    estado: EstadoObraEnMemoria,
    entrada?: EntradaInstantanea,
  ): void {
    this.#obras.set(obraId, { cui, estado });
    if (entrada) this.#entradas.set(obraId, entrada);
  }

  cambiarEstadoObra(obraId: string, estado: EstadoObraEnMemoria): void {
    const obra = this.#obras.get(obraId);
    if (obra) this.#obras.set(obraId, { ...obra, estado });
  }

  cambiarEntrada(obraId: string, entrada: EntradaInstantanea): void {
    this.#entradas.set(obraId, entrada);
  }

  sembrarCaptura(capturaId: string, obraId: string): void {
    this.#capturas.set(capturaId, obraId);
  }

  sembrarPunto(puntoId: string, obraId: string): void {
    this.#puntos.set(puntoId, obraId);
  }

  // --- Puerto ---

  #idPorCui(cui: string): string | undefined {
    for (const [id, o] of this.#obras) if (o.cui === cui) return id;
    return undefined;
  }

  #visible(obraId: string): boolean {
    const estado = this.#obras.get(obraId)?.estado;
    return estado === 'activa' || estado === 'terminada';
  }

  async leer(cui: string): Promise<FilaInstantanea | undefined> {
    this.lecturas++;
    const id = this.#idPorCui(cui);
    if (!id || !this.#visible(id)) return undefined;
    const fila = this.#filas.get(id);
    return fila && { ...fila };
  }

  async listar(desde: string | undefined, limite: number): Promise<readonly FilaInstantanea[]> {
    const filas: FilaInstantanea[] = [];
    for (const [id, fila] of this.#filas) {
      const cui = this.#obras.get(id)?.cui;
      if (cui === undefined || !this.#visible(id)) continue;
      if (desde !== undefined && !(cui > desde)) continue;
      filas.push({
        datos: fila.datos,
        version: fila.version,
        generadaEn: fila.generadaEn,
        sucia: false,
        suciaDesde: null,
      });
    }
    return filas.sort((a, b) => (a.datos.obra.cui < b.datos.obra.cui ? -1 : 1)).slice(0, limite);
  }

  async entradaInstantanea(obraId: string): Promise<EntradaInstantanea | undefined> {
    if (!this.#visible(obraId)) return undefined;
    return this.#entradas.get(obraId);
  }

  async guardar(
    obraId: string,
    cui: string,
    datos: InstantaneaPublica,
    versionAnterior: number | null,
  ): Promise<boolean> {
    const actual = this.#filas.get(obraId);
    const ahora = new Date(datos.generadaEn);
    if (versionAnterior === null) {
      if (actual) return false;
      this.#filas.set(obraId, {
        datos,
        version: 1,
        generadaEn: ahora,
        sucia: false,
        suciaDesde: null,
      });
      return true;
    }
    if (!actual || actual.version !== versionAnterior) return false;
    this.#filas.set(obraId, {
      datos,
      version: actual.version + 1,
      generadaEn: ahora,
      sucia: false,
      suciaDesde: null,
    });
    void cui;
    return true;
  }

  async marcarSucia(obraId: string, ahora: Date): Promise<void> {
    const actual = this.#filas.get(obraId);
    if (!actual || actual.sucia) return;
    this.#filas.set(obraId, { ...actual, sucia: true, suciaDesde: new Date(ahora) });
  }

  async porRegenerar(ahora: Date, maxEdadHoras: number): Promise<readonly string[]> {
    const limite = ahora.getTime() - maxEdadHoras * 3_600_000;
    const ids: string[] = [];
    for (const [id, fila] of this.#filas) {
      if (!this.#visible(id)) continue;
      if (fila.sucia || fila.generadaEn.getTime() < limite) ids.push(id);
    }
    return ids;
  }

  async obraDeCui(cui: string): Promise<string | undefined> {
    const id = this.#idPorCui(cui);
    return id && this.#visible(id) ? id : undefined;
  }

  async obraDeCaptura(capturaId: string): Promise<string | undefined> {
    return this.#capturas.get(capturaId);
  }

  async obraDePunto(puntoId: string): Promise<string | undefined> {
    return this.#puntos.get(puntoId);
  }
}

export class RepositorioReducidasEnMemoria implements RepositorioReducidas {
  readonly #porCaptura = new Map<string, VersionReducida>();
  readonly #pendientes = new Map<string, string>();
  readonly #demostracion = new Set<string>();

  /** Una foto aprobada que todavía no tiene versiones livianas. */
  sembrarAprobada(capturaId: string, objeto: string, deDemostracion = false): void {
    this.#pendientes.set(capturaId, objeto);
    if (deDemostracion) this.#demostracion.add(capturaId);
  }

  async guardar(capturaId: string, clave: string, anchos: readonly number[]): Promise<void> {
    if (!/^[A-Za-z0-9_-]{22}$/.test(clave)) throw new Error('Clave de versión reducida inválida');
    for (const [id, v] of this.#porCaptura) {
      if (v.clave === clave && id !== capturaId) throw new Error('La clave ya existe');
    }
    this.#porCaptura.set(capturaId, { clave, anchos: [...anchos] });
    this.#pendientes.delete(capturaId);
  }

  async porClave(clave: string): Promise<{ readonly capturaId: string } | undefined> {
    for (const [capturaId, v] of this.#porCaptura) if (v.clave === clave) return { capturaId };
    return undefined;
  }

  async deCaptura(capturaId: string): Promise<VersionReducida | undefined> {
    const v = this.#porCaptura.get(capturaId);
    return v && { clave: v.clave, anchos: [...v.anchos] };
  }

  async borrar(capturaId: string): Promise<void> {
    this.#porCaptura.delete(capturaId);
  }

  async aprobadasSinReducida(
    limite: number,
  ): Promise<readonly { readonly capturaId: string; readonly objeto: string }[]> {
    return [...this.#pendientes]
      .filter(([capturaId]) => !this.#porCaptura.has(capturaId))
      .slice(0, limite)
      .map(([capturaId, objeto]) => ({ capturaId, objeto }));
  }

  async clavesDeDemostracion(): Promise<readonly VersionReducida[]> {
    const claves: VersionReducida[] = [];
    for (const capturaId of this.#demostracion) {
      const v = this.#porCaptura.get(capturaId);
      if (v) claves.push({ clave: v.clave, anchos: [...v.anchos] });
    }
    return claves;
  }
}

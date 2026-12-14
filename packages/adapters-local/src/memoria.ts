import type {
  AlmacenFotos,
  FotoParaGuardar,
  Opinion,
  RepositorioOpiniones,
} from '@obravecina/ports';

/** Adaptadores en memoria para pruebas y desarrollo local. */
export class AlmacenFotosEnMemoria implements AlmacenFotos {
  readonly #fotos = new Map<string, Uint8Array>();
  #siguiente = 1;

  async guardarPendiente(foto: FotoParaGuardar): Promise<{ id: string }> {
    const id = `foto-${this.#siguiente++}`;
    this.#fotos.set(id, foto.contenido);
    return { id };
  }

  async obtener(id: string): Promise<Uint8Array | undefined> {
    return this.#fotos.get(id);
  }
}

export class RepositorioOpinionesEnMemoria implements RepositorioOpiniones {
  readonly #porClave = new Map<string, Opinion>();

  async registrar(opinion: Opinion): Promise<boolean> {
    if (this.#porClave.has(opinion.claveSemanal)) return false;
    this.#porClave.set(opinion.claveSemanal, opinion);
    return true;
  }

  async contarPorPunto(puntoId: string): Promise<number> {
    let total = 0;
    for (const o of this.#porClave.values()) if (o.puntoId === puntoId) total++;
    return total;
  }
}

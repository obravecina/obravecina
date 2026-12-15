import {
  esObjetoFotoValido,
  type AlmacenFotos,
  type AmbitoClave,
  type Captura,
  type EstadoCaptura,
  type MensajeCorreo,
  type Notificador,
  type NuevaCaptura,
  type Opinion,
  type PedidoSubida,
  type ProveedorClaves,
  type PuntoFoto,
  type RegistroCron,
  type Reloj,
  type RepositorioCapturas,
  type RepositorioOpiniones,
  type RepositorioPuntos,
  type ResultadoReserva,
  type SubidaFirmada,
  type TipoFoto,
} from '@obravecina/ports';

/**
 * Adaptadores en memoria de los puertos (T019), para pruebas y desarrollo sin nube. Siguen las
 * mismas reglas que la base y el bucket: los verifica la batería de tests/contrato.
 */

export class RepositorioPuntosEnMemoria implements RepositorioPuntos {
  readonly #porCodigo: Map<string, PuntoFoto>;

  constructor(puntos: readonly PuntoFoto[] = []) {
    this.#porCodigo = new Map(puntos.map((p) => [p.codigo, p]));
  }

  async porCodigo(codigo: string): Promise<PuntoFoto | undefined> {
    return this.#porCodigo.get(codigo);
  }
}

export class RepositorioCapturasEnMemoria implements RepositorioCapturas {
  readonly #porId = new Map<string, Captura>();
  /** Igual que la unicidad de data-model.md `capturas`: punto e id anónimo del día. */
  readonly #unicas = new Set<string>();

  async reservar(datos: NuevaCaptura): Promise<ResultadoReserva> {
    const unica = `${datos.puntoId}\u0000${datos.idAnonimoDia}`;
    if (this.#unicas.has(unica)) return { ok: false, motivo: 'ya_capturado_hoy' };
    this.#unicas.add(unica);
    const captura: Captura = {
      ...datos,
      capturadaEn: new Date(datos.capturadaEn),
      id: crypto.randomUUID(),
      estado: 'reservada',
    };
    this.#porId.set(captura.id, captura);
    return { ok: true, captura: { ...captura } };
  }

  async obtener(id: string): Promise<Captura | undefined> {
    const c = this.#porId.get(id);
    return c && { ...c };
  }

  async cambiarEstado(id: string, de: EstadoCaptura, a: EstadoCaptura): Promise<boolean> {
    const c = this.#porId.get(id);
    if (!c || c.estado !== de) return false;
    this.#porId.set(id, { ...c, estado: a });
    return true;
  }
}

interface SubidaPendiente {
  readonly objeto: string;
  readonly tipo: TipoFoto;
  readonly maxBytes: number;
  readonly expiraEn: Date;
}

/** Imita el POST firmado de S3: la subida solo pasa con el tipo, el tamaño y el plazo firmados. */
export class AlmacenFotosEnMemoria implements AlmacenFotos {
  readonly #objetos = new Map<string, Uint8Array>();
  readonly #pendientes = new Map<string, SubidaPendiente>();

  async prepararSubida(pedido: PedidoSubida): Promise<SubidaFirmada> {
    if (!esObjetoFotoValido(pedido.objeto)) throw new Error('Clave de foto no válida (D-08)');
    const firma = crypto.randomUUID();
    const expiraEn = new Date(Date.now() + pedido.vigenciaS * 1000);
    this.#pendientes.set(firma, { ...pedido, expiraEn });
    return {
      url: 'memoria://fotos',
      campos: { key: pedido.objeto, 'Content-Type': pedido.tipo, firma },
      expiraEn,
    };
  }

  /** Lo que haría el teléfono con la subida firmada. Devuelve `true` si se aceptó. */
  async subir(subida: SubidaFirmada, contenido: Uint8Array, tipo: TipoFoto): Promise<boolean> {
    const p = this.#pendientes.get(subida.campos['firma'] ?? '');
    if (!p || p.expiraEn.getTime() < Date.now()) return false;
    if (tipo !== p.tipo || contenido.length === 0 || contenido.length > p.maxBytes) return false;
    this.#objetos.set(p.objeto, new Uint8Array(contenido));
    return true;
  }

  async existe(objeto: string): Promise<boolean> {
    return this.#objetos.has(objeto);
  }

  async leer(objeto: string): Promise<Uint8Array | undefined> {
    const b = this.#objetos.get(objeto);
    return b && new Uint8Array(b);
  }
}

export class ProveedorClavesEnMemoria implements ProveedorClaves {
  readonly #claves = new Map<string, { clave: Uint8Array; borrarDespuesDe: Date }>();

  async claveDelPeriodo(
    ambito: AmbitoClave,
    periodo: string,
    borrarDespuesDe: Date,
  ): Promise<Uint8Array> {
    const id = `${ambito}\u0000${periodo}`;
    let fila = this.#claves.get(id);
    if (!fila) {
      fila = { clave: crypto.getRandomValues(new Uint8Array(32)), borrarDespuesDe };
      this.#claves.set(id, fila);
    }
    return new Uint8Array(fila.clave);
  }

  async borrarVencidas(ahora: Date): Promise<number> {
    let borradas = 0;
    for (const [id, fila] of this.#claves) {
      if (fila.borrarDespuesDe.getTime() < ahora.getTime()) {
        this.#claves.delete(id);
        borradas++;
      }
    }
    return borradas;
  }
}

export class RegistroCronEnMemoria implements RegistroCron {
  readonly #llamadas = new Map<number, number>();
  readonly #tareas = new Set<string>();

  async registrarLlamada(ventana: Date): Promise<number> {
    const n = (this.#llamadas.get(ventana.getTime()) ?? 0) + 1;
    this.#llamadas.set(ventana.getTime(), n);
    return n;
  }

  async reservarTarea(tarea: string, ventana: Date): Promise<boolean> {
    const id = `${tarea}\u0000${ventana.getTime()}`;
    if (this.#tareas.has(id)) return false;
    this.#tareas.add(id);
    return true;
  }

  async liberarTarea(tarea: string, ventana: Date): Promise<void> {
    this.#tareas.delete(`${tarea}\u0000${ventana.getTime()}`);
  }

  async borrarAnteriores(ventana: Date): Promise<void> {
    const limite = ventana.getTime();
    for (const t of this.#llamadas.keys()) if (t < limite) this.#llamadas.delete(t);
    for (const id of this.#tareas) {
      if (Number(id.split('\u0000')[1]) < limite) this.#tareas.delete(id);
    }
  }
}

export class RelojDelSistema implements Reloj {
  ahora(): Date {
    return new Date();
  }
}

/** Reloj que no avanza solo, para las pruebas. */
export class RelojFijo implements Reloj {
  #ahora: Date;

  constructor(ahora: Date) {
    this.#ahora = new Date(ahora);
  }

  ahora(): Date {
    return new Date(this.#ahora);
  }

  avanzar(ms: number): void {
    this.#ahora = new Date(this.#ahora.getTime() + ms);
  }
}

/** No envía nada (D-12: el MVP no manda correos de la app). */
export class NotificadorNulo implements Notificador {
  async enviar(): Promise<void> {}
}

/** Guarda los correos para que las pruebas los revisen. */
export class NotificadorEnMemoria implements Notificador {
  readonly enviados: MensajeCorreo[] = [];

  async enviar(mensaje: MensajeCorreo): Promise<void> {
    this.enviados.push({ ...mensaje });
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

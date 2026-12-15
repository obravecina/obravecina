import type { MensajeCorreo, Notificador } from '@obravecina/ports';

/**
 * Notificador de desarrollo (001/research.md D-05 y D-12): muestra el correo en la consola en vez
 * de enviarlo. Solo para el stack local; en la nube el adaptador es `nulo` o `ses`.
 */
export class NotificadorConsola implements Notificador {
  readonly #escribir: (linea: string) => void;

  constructor(escribir: (linea: string) => void = (linea) => console.info(linea)) {
    this.#escribir = escribir;
  }

  async enviar(mensaje: MensajeCorreo): Promise<void> {
    this.#escribir(
      `[correo de desarrollo] para ${mensaje.para}: ${mensaje.asunto}\n${mensaje.texto}`,
    );
  }
}

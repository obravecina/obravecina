/**
 * Comando de instalación (009 FR-002; research.md D-134; `contracts/comando-instalacion.md`).
 *
 *   pnpm obravecina:instalar --correo <correo> --nombre <nombre>
 *   pnpm obravecina:instalar --reiniciar-factor <correo> --motivo <texto>
 *
 * Crea el primer operador de la instalación o reinicia su doble factor. Solo lo corre Marco o quien
 * tenga acceso a la infraestructura: los agentes pueden editarlo y probarlo, nunca ejecutarlo contra
 * un backend desplegado (principio XII; ADR 0006). Usa los mismos adaptadores que el servidor, así
 * que el entorno es el del servidor. Ningún secreto va en argumentos y la clave temporal solo sale
 * en el enlace que se muestra una vez.
 *
 * Códigos de salida: 0 hecho · 1 error de identidad o de base · 2 argumentos inválidos ·
 * 3 ya hay operadores · 4 el correo es de una funcionaria · 5 el reinicio no corresponde.
 */
import { pathToFileURL } from 'node:url';
import type {
  IdentidadFuncionarios,
  Reloj,
  RepositorioOperacion,
} from '../../packages/ports/src/index.js';
import { numeroVigente } from '../../packages/domain/src/index.js';
import { crearContenedor } from '../../server/src/contenedor.js';
import {
  armarEnlacePrimerIngreso,
  crearClaveTemporal,
  VIDA_ENLACE_PRIMER_INGRESO_HORAS,
} from '../../server/src/operacion/primer-ingreso.js';

export type Idioma = 'es' | 'en';

export interface Dependencias {
  readonly identidad: IdentidadFuncionarios;
  readonly operacion: RepositorioOperacion;
  readonly reloj: Reloj;
  readonly idioma: Idioma;
  /** Salida para la persona (stdout). Aquí, y solo aquí, sale el enlace de primer ingreso. */
  readonly escribir: (linea: string) => void;
  /** Registro de operación. Nunca recibe el enlace ni la clave. */
  readonly registrar: (linea: string) => void;
  /** Origen público (`https://…`) para que el enlace sea absoluto. */
  readonly origenPublico?: string;
}

const TEXTOS = {
  es: {
    uso: 'Uso: pnpm obravecina:instalar --correo <correo> --nombre <nombre>\n     pnpm obravecina:instalar --reiniciar-factor <correo> --motivo <texto>',
    correoInvalido: 'El correo debe ser válido y tener de 3 a 254 caracteres.',
    nombreInvalido: 'El nombre debe tener de 1 a 120 caracteres.',
    motivoInvalido: 'El motivo es obligatorio y debe tener de 10 a 280 caracteres.',
    yaHay: 'Los operadores nuevos se invitan desde el panel de operación.',
    funcionaria: 'Ese correo ya tiene una cuenta (puede ser de una funcionaria). No se creó nada.',
    fallo: 'No se pudo completar la instalación. No quedó nada a medias.',
    creado: (h: number) =>
      `Operador creado. Enlace de primer ingreso (se muestra una sola vez; vale ${h} horas):`,
    primerIngreso:
      'Con ese enlace la persona entra, configura su segundo factor y guarda sus códigos de recuperación.',
    reiniciado: 'Segundo factor reiniciado. Debe configurarlo de nuevo al entrar.',
    otroOperador: 'Pide a otro operador que lo reinicie desde el panel.',
    sinOperador: 'No hay un operador activo con ese correo.',
  },
  en: {
    uso: 'Usage: pnpm obravecina:instalar --correo <email> --nombre <name>\n       pnpm obravecina:instalar --reiniciar-factor <email> --motivo <text>',
    correoInvalido: 'The email must be valid and 3 to 254 characters long.',
    nombreInvalido: 'The name must be 1 to 120 characters long.',
    motivoInvalido: 'The reason is required and must be 10 to 280 characters long.',
    yaHay: 'New operators are invited from the operations panel.',
    funcionaria:
      'That email already has an account (it may belong to municipal staff). Nothing was created.',
    fallo: 'The installation could not be completed. Nothing was left half-done.',
    creado: (h: number) =>
      `Operator created. First sign-in link (shown only once; valid for ${h} hours):`,
    primerIngreso:
      'With that link the person signs in, sets up their second factor and saves their recovery codes.',
    reiniciado: 'Second factor reset. They must set it up again when they sign in.',
    otroOperador: 'Ask another operator to reset it from the panel.',
    sinOperador: 'There is no active operator with that email.',
  },
} as const;

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Argumentos =
  | { tipo: 'instalar'; correo: string; nombre: string }
  | { tipo: 'reiniciar'; correo: string; motivo: string }
  | { tipo: 'invalido'; mensaje: 'uso' | 'correoInvalido' | 'nombreInvalido' | 'motivoInvalido' };

function leerArgumentos(argv: readonly string[]): Argumentos {
  const valores = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    const nombre = argv[i];
    const valor = argv[i + 1];
    if (!nombre || !['--correo', '--nombre', '--reiniciar-factor', '--motivo'].includes(nombre))
      return { tipo: 'invalido', mensaje: 'uso' };
    if (valor === undefined || valores.has(nombre)) return { tipo: 'invalido', mensaje: 'uso' };
    valores.set(nombre, valor);
  }
  const correoValido = (c: string) => CORREO.test(c) && c.length >= 3 && c.length <= 254;
  const reiniciar = valores.get('--reiniciar-factor');
  if (reiniciar !== undefined) {
    if (valores.has('--correo') || valores.has('--nombre'))
      return { tipo: 'invalido', mensaje: 'uso' };
    const correo = reiniciar.trim().toLowerCase();
    if (!correoValido(correo)) return { tipo: 'invalido', mensaje: 'correoInvalido' };
    const motivo = (valores.get('--motivo') ?? '').trim();
    if (motivo.length < 10 || motivo.length > 280)
      return { tipo: 'invalido', mensaje: 'motivoInvalido' };
    return { tipo: 'reiniciar', correo, motivo };
  }
  const correoCrudo = valores.get('--correo');
  const nombreCrudo = valores.get('--nombre');
  if (valores.has('--motivo') || correoCrudo === undefined || nombreCrudo === undefined)
    return { tipo: 'invalido', mensaje: 'uso' };
  const correo = correoCrudo.trim().toLowerCase();
  if (!correoValido(correo)) return { tipo: 'invalido', mensaje: 'correoInvalido' };
  const nombre = nombreCrudo.trim();
  if (nombre.length < 1 || nombre.length > 120)
    return { tipo: 'invalido', mensaje: 'nombreInvalido' };
  return { tipo: 'instalar', correo, nombre };
}

function anonimizarEn(ahora: Date): Date {
  const fin = new Date(ahora);
  fin.setUTCFullYear(fin.getUTCFullYear() + numeroVigente('auditoria.conservacion_anios', {}));
  return fin;
}

/** Corre el comando y devuelve el código de salida. No lee el entorno: todo llega por `deps`. */
export async function ejecutar(argv: readonly string[], deps: Dependencias): Promise<number> {
  const t = TEXTOS[deps.idioma];
  const args = leerArgumentos(argv);
  if (args.tipo === 'invalido') {
    deps.escribir(t[args.mensaje]);
    if (args.mensaje !== 'uso') deps.escribir(t.uso);
    return 2;
  }
  try {
    return args.tipo === 'instalar' ? await instalar(args, deps) : await reiniciar(args, deps);
  } catch {
    // Sin el mensaje del error: puede traer rutas, direcciones o datos de acceso.
    deps.registrar('error: la operación falló');
    deps.escribir(t.fallo);
    return 1;
  }
}

async function instalar(
  { correo, nombre }: { correo: string; nombre: string },
  deps: Dependencias,
): Promise<number> {
  const t = TEXTOS[deps.idioma];
  const { identidad, operacion, reloj } = deps;
  // Un operador activo o una invitación pendiente cuentan: así el comando se puede repetir sin
  // dejar cuentas duplicadas.
  const existentes = await operacion.listarOperadores();
  if (existentes.some((o) => o.estado === 'activo' || o.estado === 'invitado')) {
    deps.escribir(t.yaHay);
    return 3;
  }

  const clave = crearClaveTemporal();
  let id: string;
  try {
    ({ id } = await identidad.invitar({ correo, nombre, contrasenaTemporal: clave }));
  } catch {
    deps.escribir(t.funcionaria);
    return 4;
  }

  const deshacer = async () => {
    await identidad.darDeBaja(id).catch(() => undefined);
  };
  const ahora = reloj.ahora();
  let alta;
  try {
    alta = await operacion.crearOperador({
      id,
      correo,
      nombre,
      invitadoPor: null,
      creadoEn: ahora,
    });
  } catch (error) {
    await deshacer();
    throw error;
  }
  if (alta === 'es_funcionaria' || alta === 'id_repetido') {
    // La cuenta es de otra persona (D-132): no se toca.
    deps.escribir(t.funcionaria);
    return 4;
  }
  if (alta !== 'ok') {
    await deshacer();
    deps.escribir(t.fallo);
    return 1;
  }
  try {
    await operacion.agregarAuditoriaInstalacion({
      operadorId: null,
      operadorNombre: null,
      accion: 'operador.instalado',
      objetivoTipo: 'operador',
      objetivoId: id,
      creadaEn: ahora,
      anonimizarEn: anonimizarEn(ahora),
    });
  } catch (error) {
    await operacion.darDeBajaOperador(id, ahora).catch(() => undefined);
    await deshacer();
    throw error;
  }
  deps.registrar('operador inicial creado');
  deps.escribir(t.creado(VIDA_ENLACE_PRIMER_INGRESO_HORAS));
  deps.escribir(armarEnlacePrimerIngreso(correo, clave, deps.origenPublico));
  deps.escribir(t.primerIngreso);
  return 0;
}

async function reiniciar(
  { correo, motivo }: { correo: string; motivo: string },
  deps: Dependencias,
): Promise<number> {
  const t = TEXTOS[deps.idioma];
  const { identidad, operacion, reloj } = deps;
  const activos = (await operacion.listarOperadores()).filter((o) => o.estado === 'activo');
  const objetivo = activos.find((o) => o.correo.toLowerCase() === correo);
  if (!objetivo) {
    deps.escribir(t.sinOperador);
    return 5;
  }
  if (activos.length !== 1) {
    deps.escribir(t.otroOperador);
    return 5;
  }
  const ahora = reloj.ahora();
  await identidad.reiniciarSegundoFactor(objetivo.id);
  await operacion.confirmarFactor(objetivo.id, null);
  await operacion.agregarAuditoriaInstalacion({
    operadorId: null,
    operadorNombre: null,
    accion: 'operador.factor_reiniciado',
    objetivoTipo: 'operador',
    objetivoId: objetivo.id,
    motivo,
    detalle: { via: 'comando_instalacion' },
    creadaEn: ahora,
    anonimizarEn: anonimizarEn(ahora),
  });
  deps.registrar('segundo factor del operador reiniciado');
  deps.escribir(t.reiniciado);
  return 0;
}

async function principal(): Promise<number> {
  const idioma: Idioma = /^en/i.test(process.env['LANG'] ?? '') ? 'en' : 'es';
  // Solo la identidad y los datos: el comando no toca fotos ni IA.
  const contenedor = crearContenedor(process.env, ['datos', 'identidad']);
  const identidad = contenedor.identidad();
  const operacion = contenedor.repositorioOperacion?.();
  if (!identidad || !operacion) {
    process.stderr.write(
      idioma === 'en'
        ? 'This installation has no identity or operations repository configured.\n'
        : 'Esta instalación no tiene identidad ni repositorio de operación configurados.\n',
    );
    return 1;
  }
  const origenPublico = process.env['OBRAVECINA_URL_PUBLICA'];
  return ejecutar(process.argv.slice(2), {
    identidad,
    operacion,
    reloj: { ahora: () => new Date() },
    idioma,
    escribir: (linea) => process.stdout.write(`${linea}\n`),
    registrar: (linea) => process.stderr.write(`${linea}\n`),
    ...(origenPublico && { origenPublico }),
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal().then(
    (codigo) => process.exit(codigo),
    () => {
      process.stderr.write('Error: no se pudo iniciar el comando.\n');
      process.exit(1);
    },
  );
}

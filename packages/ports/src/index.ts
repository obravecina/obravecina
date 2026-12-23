/**
 * Puertos de ObraVecina (principio VI; 001/research.md D-05). El núcleo solo conoce estas
 * interfaces; cada plataforma las implementa en su paquete packages/adapters-*. Aquí no entra
 * ningún SDK de nube ni de proveedor de IA, ni ningún número de comportamiento (principio XIII):
 * los límites llegan como argumentos, leídos del catálogo de parámetros.
 */

import type { BboxZona } from '../../domain/src/mapa-zona.js';
import type { EntradaInstantanea, InstantaneaPublica } from '../../domain/src/pagina-publica.js';

export type { EntradaInstantanea, InstantaneaPublica };

// ---------------------------------------------------------------------------------------------
// Puntos y capturas (001/data-model.md)

export type EstadoPunto = 'activo' | 'inactivo';

/** Fila de data-model.md `puntos_foto`. */
export interface PuntoFoto {
  readonly id: string;
  readonly obraId: string;
  readonly codigo: string;
  readonly nombrePublico: string;
  readonly lat: number;
  readonly lng: number;
  readonly radioM: number;
  readonly rumboRef: number;
  readonly inclinacionRef: number;
  readonly estado: EstadoPunto;
  readonly fotoReferenciaId: string | null;
  /** Municipalidad de la obra. Hace falta para listar los temas de la opinión. */
  readonly municipalidadId?: string;
}

export type EstadoObra = 'activa' | 'terminada' | 'inactiva';

/** Fila de la vista pública `v_puntos_publicos` (data-model.md): solo puntos de obras visibles. */
export interface FichaPunto {
  readonly codigo: string;
  readonly nombrePublico: string;
  readonly lat: number;
  readonly lng: number;
  readonly radioM: number;
  readonly rumboRef: number;
  readonly inclinacionRef: number;
  readonly estado: EstadoPunto;
  readonly obraNombre: string;
  readonly obraEstado: EstadoObra;
  /** Objeto de la silueta en el almacén de fotos, o `null` sin foto de referencia (FR-010). */
  readonly siluetaObjeto: string | null;
  /** Municipalidad de la obra, para pedir los temas de la opinión. */
  readonly municipalidadId?: string;
  /** CUI de la obra (público), para el enlace a proponer un punto (005 D-71). */
  readonly obraCui?: string;
}

/** Rectángulo del mapa, en grados decimales: oeste, sur, este, norte. */
export interface RectanguloMapa {
  readonly oeste: number;
  readonly sur: number;
  readonly este: number;
  readonly norte: number;
}

export interface AreaObra {
  readonly cui: string;
  readonly estado: 'activa' | 'terminada';
  readonly area: unknown;
}

export interface DatosMapa {
  readonly pmtilesUrl: string;
  readonly bbox: BboxZona;
  readonly bytes: number;
}
export interface MapaVinculado extends DatosMapa {
  readonly version: number;
}
export interface ZonaMapa extends MapaVinculado {
  readonly municipalidadId: string;
  readonly nombre: string;
}
export interface EstadoMapa {
  readonly mapa: DatosMapa | null;
  readonly version: number;
}
export interface RepositorioPuntos {
  zonasMapa(): Promise<readonly ZonaMapa[]>;
  areaDeObra(cui: string): Promise<AreaObra | undefined>;
  /** El punto con ese código, activo o no; `undefined` si no existe. */
  porCodigo(codigo: string): Promise<PuntoFoto | undefined>;
  /** El punto con ese id; `undefined` si no existe. La opinión lo usa sin guardar la captura. */
  porId(id: string): Promise<PuntoFoto | undefined>;
  /** La ficha pública; `undefined` si no existe o su obra no es visible. */
  fichaPublica(codigo: string): Promise<FichaPunto | undefined>;
  /**
   * Fichas de puntos activos dentro del rectángulo, ordenadas por código y como mucho `limite`
   * (GET /v1/mapa/puntos). No recibe la ubicación del vecino.
   */
  listarFichasEnBbox(rectangulo: RectanguloMapa, limite: number): Promise<readonly FichaPunto[]>;
}

export type ModoGuia = 'completa' | 'solo_silueta' | 'sin_silueta' | 'manual';
export type EstadoCaptura =
  'reservada' | 'en_cuarentena' | 'revisada' | 'aprobada' | 'rechazada' | 'vencida';

/** Lo que el servidor reserva antes de entregar el POST firmado (data-model.md `capturas`). */
export interface NuevaCaptura {
  readonly puntoId: string;
  readonly capturadaEn: Date;
  readonly modoGuia: ModoGuia;
  readonly capturaManual: boolean;
  readonly ubicacionImprecisa: boolean;
  /** HMAC con la clave del día (D-07). Nunca el token del teléfono. */
  readonly idAnonimoDia: string;
  /** Clave del objeto en el almacén de fotos; nunca el nombre original del archivo. */
  readonly objeto: string;
  /** La foto esperó en la cola del teléfono antes de enviarse (FR-018). */
  readonly enviadaDesdeCola: boolean;
  /** Cuándo llegó el pedido al servidor. */
  readonly enviadaEn: Date;
  /** Zonas cubiertas por los detectores del teléfono (FR-016). */
  readonly zonasAuto?: number;
  /** Zonas que agregó el vecino (FR-016). */
  readonly zonasVecino?: number;
  /** Versión de los detectores que corrieron en el teléfono (FR-016). */
  readonly versionDetectoresTel?: string;
  /** FR-018: la marca la versión publicada del detector de placas. */
  readonly placasBajoMeta?: boolean;
}

export interface DetectorPublicado {
  readonly nombre: 'caras' | 'placas';
  readonly version: string;
  readonly bajoMeta: boolean;
}

/** Lectura pública de los detectores vigentes (002/data-model.md `detectores`). */
export interface RepositorioDetectores {
  vigentes(): Promise<readonly DetectorPublicado[]>;
}

export interface Captura extends NuevaCaptura {
  readonly id: string;
  readonly estado: EstadoCaptura;
  /** Zonas que agregó la revisión del servidor (FR-010, FR-016). */
  readonly zonasServidor?: number;
  /** FR-010: la moderación la revisa con más cuidado. */
  readonly corregidaEnServidor?: boolean;
  /** Versión de los detectores que corrieron en el servidor (FR-016). */
  readonly versionDetectoresSrv?: string;
  /** Nula mientras no termine la revisión del servidor (FR-009). */
  readonly revisadaEn?: Date;
}

/** Resultado de la revisión del servidor que se guarda al pasar a `revisada`. */
export interface RevisionCaptura {
  readonly objeto: string;
  readonly zonasServidor: number;
  readonly corregidaEnServidor: boolean;
  readonly versionDetectoresSrv: string;
  readonly revisadaEn: Date;
  readonly placasBajoMeta?: boolean;
}

export type ResultadoReserva =
  | { readonly ok: true; readonly captura: Captura }
  | { readonly ok: false; readonly motivo: 'ya_capturado_hoy' };

export interface RepositorioCapturas {
  /**
   * Guarda la captura en estado `reservada`. Si ya hay una del mismo punto con el mismo
   * `idAnonimoDia`, no guarda nada y responde `ya_capturado_hoy` (FR-017). La regla la aplica el
   * almacén, no quien llama, para que dos pedidos a la vez no pasen los dos.
   */
  reservar(captura: NuevaCaptura): Promise<ResultadoReserva>;
  obtener(id: string): Promise<Captura | undefined>;
  /**
   * La captura del punto con ese id anónimo. El id ya es del día (D-07), así que hay a lo más
   * una. Sirve para reintentar una reserva que no llegó a subir su archivo.
   */
  delIdAnonimo(puntoId: string, idAnonimoDia: string): Promise<Captura | undefined>;
  /** Pasa a `vencida` las reservas que llegaron antes de `antesDe` y dice cuántas. */
  vencerReservas(antesDe: Date): Promise<number>;
  /**
   * Cambia el estado solo si el actual es `de` (data-model.md, transiciones). Devuelve `false` si
   * la captura no existe o ya tenía otro estado.
   */
  cambiarEstado(id: string, de: EstadoCaptura, a: EstadoCaptura): Promise<boolean>;
  /** Capturas en `en_cuarentena` sin `revisadaEn`, las más antiguas primero (FR-009). */
  pendientesRevision(): Promise<readonly Captura[]>;
  /**
   * Guarda la revisión y pasa a `revisada` solo si sigue `en_cuarentena` sin revisar.
   * Devuelve `false` si otro pedido la revisó entretanto.
   */
  guardarRevision(id: string, revision: RevisionCaptura): Promise<boolean>;
}

// ---------------------------------------------------------------------------------------------
// Fotos (001/research.md D-08)

/** Prefijos del bucket privado. Cada uno tiene su plazo de borrado (D-08). */
export const PREFIJOS_FOTOS = ['cuarentena', 'revisadas', 'aprobadas', 'reducidas'] as const;
export type PrefijoFotos = (typeof PREFIJOS_FOTOS)[number];
export type TipoFoto = 'image/jpeg' | 'image/webp';

const NOMBRE_OBJETO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/** `true` si la clave es `<prefijo>/<nombre>`, con un prefijo de D-08 y sin rutas relativas. */
export function esObjetoFotoValido(objeto: string): boolean {
  const barra = objeto.indexOf('/');
  if (barra < 0) return false;
  const prefijo = objeto.slice(0, barra);
  const nombre = objeto.slice(barra + 1);
  return (
    (PREFIJOS_FOTOS as readonly string[]).includes(prefijo) &&
    NOMBRE_OBJETO.test(nombre) &&
    !nombre.includes('..')
  );
}

export interface PedidoSubida {
  /** `<prefijo>/<nombre>` (ver `esObjetoFotoValido`). */
  readonly objeto: string;
  /** El único tipo que se acepta: el teléfono lo dice al reservar. */
  readonly tipo: TipoFoto;
  /** Tamaño máximo aceptado, en bytes. */
  readonly maxBytes: number;
  /** Vigencia del permiso de subida, en segundos. */
  readonly vigenciaS: number;
}

/** POST firmado: el teléfono manda `campos` y el archivo (el último) a `url` (contracts/). */
export interface SubidaFirmada {
  readonly url: string;
  readonly campos: Readonly<Record<string, string>>;
  readonly expiraEn: Date;
}

export interface AlmacenFotos {
  /** Firma una subida directa al almacén. Rechaza una clave que no cumple D-08. */
  prepararSubida(pedido: PedidoSubida): Promise<SubidaFirmada>;
  existe(objeto: string): Promise<boolean>;
  /** Bytes del objeto, o `undefined` si no existe. */
  leer(objeto: string): Promise<Uint8Array | undefined>;
  /** Guarda bytes. Rechaza una clave que no cumple D-08. */
  guardar(objeto: string, contenido: Uint8Array, tipo: TipoFoto): Promise<void>;
  /** Borra el objeto si existe. Rechaza una clave que no cumple D-08. */
  borrar(objeto: string): Promise<void>;
  /** URL firmada de lectura, de corta vida (D-08). Rechaza una clave que no cumple D-08. */
  urlLectura(objeto: string, vigenciaS: number): Promise<string>;
}

// ---------------------------------------------------------------------------------------------
// Claves que rotan (001/research.md D-07)

export type AmbitoClave =
  | 'captura_dia'
  | 'opinion_semana'
  | 'propuesta_semana'
  | 'huella_red_dia'
  | 'caso_dia'
  | 'limite_api_dia';

export interface ProveedorClaves {
  /**
   * La clave de 32 bytes del ámbito y periodo. La crea al azar la primera vez; las siguientes
   * llamadas devuelven la misma, también si dos llegan a la vez. `borrarDespuesDe` solo se usa al
   * crearla.
   */
  claveDelPeriodo(ambito: AmbitoClave, periodo: string, borrarDespuesDe: Date): Promise<Uint8Array>;
  /** Borra las claves con `borrarDespuesDe` anterior a `ahora` y dice cuántas borró. */
  borrarVencidas(ahora: Date): Promise<number>;
}

// ---------------------------------------------------------------------------------------------
// Tareas programadas (ADR 0009; research.md D-11)

/**
 * Registro de `/api/cron`: el límite de uso y la idempotencia por ventana. Persiste fuera del
 * proceso, porque la app puede correr en varias instancias. La ventana es el inicio del intervalo
 * (`cron.intervalo_horas`) en el que cae la llamada.
 */
export interface RegistroCron {
  /** Anota una llamada en la ventana y dice cuántas lleva esa ventana, esta incluida. */
  registrarLlamada(ventana: Date): Promise<number>;
  /** Reserva la tarea en la ventana: `true` solo la primera vez, también si dos llegan a la vez. */
  reservarTarea(tarea: string, ventana: Date): Promise<boolean>;
  /** Suelta la reserva de una tarea que falló, para que la próxima llamada la reintente. */
  liberarTarea(tarea: string, ventana: Date): Promise<void>;
  /** Borra las llamadas y reservas de las ventanas anteriores a `ventana`. */
  borrarAnteriores(ventana: Date): Promise<void>;
}

// ---------------------------------------------------------------------------------------------
// Reloj y correo (D-05 y D-12)

export interface Reloj {
  ahora(): Date;
}

export interface MensajeCorreo {
  readonly para: string;
  readonly asunto: string;
  readonly texto: string;
}

/** Correos de la app (D-12). El MVP no envía ninguno: en la nube el adaptador es el nulo. */
export interface Notificador {
  enviar(mensaje: MensajeCorreo): Promise<void>;
}

// ---------------------------------------------------------------------------------------------
// IA (001/research.md D-10): el núcleo decide y el adaptador solo transporta

export interface PedidoLlm {
  /** Id del modelo, del catálogo (`ia.modelo_bedrock`, `ia.modelo_vertex`). */
  readonly modelo: string;
  readonly instrucciones: string;
  /** Textos de los vecinos, siempre aparte de las instrucciones (principio IV). */
  readonly datos: readonly string[];
  /** Esquema JSON de la respuesta. El núcleo valida; el adaptador solo lo pasa. */
  readonly esquemaJson?: Readonly<Record<string, unknown>>;
  readonly maxTokensSalida: number;
  /** Tiempo máximo de la llamada (`ia.tiempo_max_s` en milisegundos). */
  readonly limiteMs: number;
}

export interface RespuestaLlm {
  readonly texto: string;
  readonly tokensEntrada: number;
  readonly tokensSalida: number;
  readonly modelo: string;
}

/**
 * - `tiempo`: pasó `limiteMs`;
 * - `cuota`: el proveedor limitó el uso (429 o equivalente);
 * - `rechazo`: el proveedor no aceptó el pedido (permiso, modelo o contenido);
 * - `proveedor`: cualquier otra falla del proveedor o de la red.
 */
export type TipoErrorLlm = 'tiempo' | 'cuota' | 'rechazo' | 'proveedor';

/** Error del puerto. Su mensaje nunca lleva el contenido del pedido ni de la respuesta. */
export class ErrorLlm extends Error {
  override readonly name = 'ErrorLlm';
  readonly tipo: TipoErrorLlm;
  constructor(tipo: TipoErrorLlm, mensaje: string) {
    super(mensaje);
    this.tipo = tipo;
  }
}

export interface LlmProvider {
  /** No guarda ni registra el contenido del pedido ni de la respuesta. Falla con `ErrorLlm`. */
  completar(pedido: PedidoLlm): Promise<RespuestaLlm>;
}

// ---------------------------------------------------------------------------------------------
// Identidad de los funcionarios (001/research.md D-09 y D-18; la detalla la 004)

export interface SesionFuncionario {
  /** El id que la base ve en `auth.uid()`. */
  readonly funcionarioId: string;
  /** Completó el segundo paso en esta sesión. */
  readonly segundoFactor: boolean;
  /** Sesión del botón "Entrar como funcionario de demostración" (ADR 0008). */
  readonly demostracion: boolean;
  /** Alta de la sesión. El uso no la mueve (FR-034). */
  readonly inicio: Date;
  readonly venceEn: Date;
  /** Credencial (JWT) del funcionario para aplicar RLS como `authenticated` (D-55). Nunca sale al cliente. */
  readonly credencial?: string;
}

/**
 * Resultado de un inicio de sesión. La cookie es la del servicio; el rol no viaja en ella
 * (FR-017). `segundo_factor` pide el código antes de abrir la sesión.
 */
export type ResultadoInicioSesion =
  | {
      readonly tipo: 'sesion';
      readonly sesion: SesionFuncionario;
      readonly cookie: string;
    }
  | { readonly tipo: 'segundo_factor'; readonly cookie: string }
  | { readonly tipo: 'rechazado' };

export interface InvitacionFuncionario {
  readonly correo: string;
  readonly nombre: string;
  /**
   * Contraseña inicial que entrega quien invita (el comando de instalación, 009 D-134). Sin ella el
   * adaptador pone una al azar que nadie conoce.
   */
  readonly contrasenaTemporal?: string;
}

export interface FuncionarioInvitado {
  readonly id: string;
  readonly correo: string;
}

/** Lo mínimo de las cabeceras de un pedido HTTP, sin atarse a una plataforma. */
export interface CabecerasPedido {
  get(nombre: string): string | null;
}

export interface IdentidadFuncionarios {
  /** La sesión que traen las cabeceras del pedido, o `null` si no hay ninguna válida. */
  sesion(cabeceras: CabecerasPedido): Promise<SesionFuncionario | null>;
  /**
   * Contraseña y, si el servicio lo pide, el código del segundo paso.
   * Sin el código, una cuenta con segundo factor devuelve `segundo_factor`.
   */
  iniciarSesion(
    correo: string,
    contrasena: string,
    codigo?: string,
    origen?: OrigenSesion,
    recuperacion?: string,
  ): Promise<ResultadoInicioSesion>;
  /** Alta con una sesión de contraseña que nunca se entrega al navegador. */
  configurarFactor?(
    cookie: string,
    contrasena: string,
    codigo: string | undefined,
    origen: OrigenSesion,
  ): Promise<AltaFactor>;
  /** Cierra la sesión y borra su fila, con la IP y el navegador (FR-035). */
  cerrarSesion(cabeceras: CabecerasPedido): Promise<void>;
  /**
   * Borra las sesiones vencidas a `ahora`. La purga entra por el adaptador, no por una
   * migración de `public` (D-51). Devuelve cuántas filas borró.
   */
  purgarSesionesVencidas(ahora: Date, caducada?: SesionCaducada): Promise<number>;
  /** Botón de la municipalidad de demostración, sin contraseña en la llamada (FR-024). */
  entrarComoDemostracion(): Promise<ResultadoInicioSesion>;
  /** Alta de la cuenta en el servicio de identidad. El rol se asigna aparte, en la base. */
  invitar(datos: InvitacionFuncionario): Promise<FuncionarioInvitado>;
  /** Quita el segundo factor de esa cuenta y cierra sus sesiones. */
  reiniciarSegundoFactor(funcionarioId: string): Promise<void>;
  /** Cierra las sesiones y deja la cuenta sin poder entrar. No borra el vínculo de auditoría. */
  darDeBaja(funcionarioId: string): Promise<void>;
}

/** Pedido del que se lee el origen de red. El adaptador no guarda la IP (FR-019). */
export interface PedidoOrigen {
  readonly cabeceras: CabecerasPedido;
}

/**
 * IP del cliente según el alojamiento (D-05, D-43). Sigue solo a `OBRAVECINA_NUBE`.
 * Quien llama usa el valor para la huella y lo descarta: nunca se registra.
 */
export interface OrigenPedido {
  ipCliente(pedido: PedidoOrigen): string | undefined;
}

// ---------------------------------------------------------------------------------------------
// Opiniones, temas, huellas y grupos (003/data-model.md; T004)

export type EstadoTema = 'activo' | 'retirado';

/** Fila de data-model.md `temas`. */
export interface Tema {
  readonly id: string;
  readonly municipalidadId: string;
  readonly textoEs: string;
  readonly textoEn: string;
  readonly orden: number;
  readonly estado: EstadoTema;
}

export interface RepositorioTemas {
  /** Temas activos de la municipalidad, ordenados por `orden`. Los retirados no salen. */
  activosDe(municipalidadId: string): Promise<readonly Tema[]>;
  /** Crea o reemplaza el tema. El máximo de activos lo aplica la base. */
  guardar(tema: Tema): Promise<void>;
}

export type Calificacion = 1 | 2 | 3 | 4 | 5;
export type EstadoOpinion = 'valida' | 'separada';
export type EstadoComentario = 'pendiente' | 'aprobado' | 'rechazado';

/** Lo que el servidor guarda. No lleva captura, token, IP ni huella (FR-007, D-40). */
export interface NuevaOpinion {
  readonly puntoId: string;
  readonly obraId: string;
  /** Lunes de la semana de la captura en America/Lima, `AAAA-MM-DD`. */
  readonly semana: string;
  readonly calificacion: Calificacion;
  readonly temas: readonly string[];
  /** Comentario ya filtrado, o `null` si no hubo o quedó vacío. */
  readonly comentario: string | null;
  readonly comentarioTuvoOcultamiento: boolean;
  readonly estadoComentario: EstadoComentario | null;
  /** HMAC semanal. Único: una opinión por teléfono, punto y semana (FR-006). */
  readonly idAnonimoSemana: string;
  readonly creadaEn?: Date;
}

export interface Opinion {
  readonly id: string;
  readonly puntoId: string;
  readonly obraId: string;
  readonly semana: string;
  readonly calificacion: Calificacion;
  readonly temas: readonly string[];
  readonly comentario: string | null;
  readonly comentarioTuvoOcultamiento: boolean;
  readonly estadoComentario: EstadoComentario | null;
  readonly idAnonimoSemana: string;
  readonly estado: EstadoOpinion;
  readonly grupoId: string | null;
  readonly creadaEn: Date;
}

export type ResultadoOpinion =
  | { readonly ok: true; readonly opinion: Opinion }
  | { readonly ok: false; readonly motivo: 'ya_opino_esta_semana' };

export interface RepositorioOpiniones {
  /**
   * Guarda la opinión. Si ya existe el mismo `idAnonimoSemana`, no guarda nada y responde
   * `ya_opino_esta_semana` (FR-006, FR-025).
   */
  registrar(opinion: NuevaOpinion): Promise<ResultadoOpinion>;
  obtener(id: string): Promise<Opinion | undefined>;
  contarPorPunto(puntoId: string): Promise<number>;
  /** La opinión de ese identificador semanal, si ya existe (FR-006, FR-025). */
  porIdAnonimoSemana(idAnonimoSemana: string): Promise<Opinion | undefined>;
  /** Opiniones del punto, para detectar grupos del día (FR-011). */
  listarDelPunto(puntoId: string): Promise<readonly Opinion[]>;
  /** Marca el estado y el grupo sin borrar la opinión (FR-011, FR-012). */
  asignarGrupo(
    ids: readonly string[],
    grupoId: string | null,
    estado: EstadoOpinion,
  ): Promise<void>;
}

/** Fila de data-model.md `huellas_opinion`. Nunca la dirección de red en claro (FR-019). */
export interface HuellaOpinion {
  readonly opinionId: string;
  readonly huellaRed: string;
  readonly idAnonimoSemana: string;
  readonly borrarDespuesDe: Date;
}

export interface RepositorioHuellas {
  guardar(huella: HuellaOpinion): Promise<void>;
  obtener(opinionId: string): Promise<HuellaOpinion | undefined>;
  /** Borra las huellas con `borrarDespuesDe` anterior o igual a `ahora`. */
  borrarVencidas(ahora: Date): Promise<number>;
}

export type EstadoGrupo = 'separado' | 'reintegrado' | 'mantenido_fuera';

/** Fila de data-model.md `grupos_sospechosos`. Decidir no borra el grupo ni sus opiniones. */
export interface GrupoSospechoso {
  readonly id: string;
  readonly puntoId: string;
  readonly dia: string;
  readonly calificacion: Calificacion;
  readonly temas: readonly string[];
  readonly cantidad: number;
  readonly redes: number;
  readonly telefonos: number;
  readonly estado: EstadoGrupo;
  readonly decididoPor: string | null;
  readonly decididoEn: Date | null;
}

/** Resultado público de un punto o de una obra (D-45). Nunca incluye comentarios. */
export interface ResultadoPublico {
  readonly ventana: string;
  readonly base: number;
  readonly pocasOpiniones: boolean;
  readonly promedio: number | null;
  readonly distribucion: readonly number[] | null;
  readonly temasTop: readonly { readonly temaId: string; readonly cantidad: number }[] | null;
}

export interface SemanaResultado {
  readonly semana: string;
  readonly base: number;
  readonly pocasOpiniones: boolean;
  readonly promedio: number | null;
}

export interface ResultadoObra extends ResultadoPublico {
  readonly tendencia: readonly SemanaResultado[];
}

/** Lectura de las vistas `v_resultado_*` y `v_tendencia_semanal` (T026). */
export interface RepositorioResultados {
  porPunto(puntoId: string): Promise<ResultadoPublico | undefined>;
  porObra(obraId: string): Promise<ResultadoObra | undefined>;
  /** Id de la obra con ese CUI, si existe y es visible. */
  obraPorCui(cui: string): Promise<string | undefined>;
}

export interface RepositorioGrupos {
  guardar(grupo: GrupoSospechoso): Promise<GrupoSospechoso>;
  delPunto(puntoId: string): Promise<readonly GrupoSospechoso[]>;
  /**
   * Pasa el grupo a `reintegrado` o `mantenido_fuera`. `false` si no existe.
   * Las opiniones siguen guardadas (FR-012).
   */
  decidir(
    id: string,
    estado: Exclude<EstadoGrupo, 'separado'>,
    decididoPor: string,
    decididoEn: Date,
  ): Promise<boolean>;
}

export interface PerfilPanel {
  readonly id: string;
  readonly nombre: string;
  readonly municipalidadId: string;
  readonly rol: 'administracion' | 'moderacion' | 'lectura';
  readonly estado: 'invitado' | 'activo' | 'de_baja';
  readonly cuentaDemo: boolean;
  readonly municipioDemo: boolean;
  readonly funcionarioPrueba: boolean;
  readonly maxHoras: number;
  readonly inactividadMin: number;
  readonly conservacionAnios: number;
}

export interface ActividadPanel {
  readonly inicio: Date;
  readonly ultimoUso: Date;
}

export interface EntradaAuditoriaNueva {
  readonly municipalidad_id: string;
  readonly persona_id: string;
  readonly persona_nombre: string;
  readonly accion: string;
  readonly elemento_tipo:
    | 'foto'
    | 'comentario'
    | 'grupo'
    | 'respuesta'
    | 'rol'
    | 'funcionario'
    | 'configuracion'
    | 'propuesta'
    | 'punto'
    | 'caso'
    | 'pregunta_frecuente'
    | 'canal'
    | 'palabra_clave'
    | 'municipalidad';
  readonly elemento_id: string;
  readonly motivo?: string | null;
  readonly nota_interna?: string | null;
  readonly detalle?: Readonly<Record<string, unknown>>;
  readonly creada_en: string;
  readonly anonimizar_en: string;
}

export type AuditoriaReinicio = EntradaAuditoriaNueva;

export interface ObraPanel {
  readonly id: string;
  readonly nombre: string;
}

export interface ContadoresObra {
  readonly fotos: number;
  readonly comentarios: number;
  readonly preguntas: number;
  readonly propuestas: number;
}

export interface PuntoSinFotos {
  readonly puntoId: string;
  readonly nombre?: string;
  readonly ultimaFoto: string | null;
}

export interface GrupoAdvertencia {
  readonly id?: string;
  readonly cantidad: number;
  readonly dia: string;
}

export interface VistaObra {
  readonly obra: ObraPanel;
  readonly base?: number;
  readonly pocasOpiniones: boolean;
  readonly promedio: number | null;
  readonly distribucion?: readonly number[] | null;
  readonly temasTop?:
    | readonly {
        readonly temaId: string;
        readonly textoEs?: string;
        readonly textoEn?: string;
        readonly cantidad: number;
      }[]
    | null;
  readonly tendencia?: readonly SemanaResultado[];
  readonly contadores: ContadoresObra;
  readonly puntosSinFotos: readonly PuntoSinFotos[];
  readonly grupoAdvertencia: GrupoAdvertencia | null;
  /** CUI de la página pública de la obra (007), si tiene una; con él el panel arma el código de inserción. */
  readonly cuiPublico?: string;
}

export interface DatosObraPanel {
  readonly obra: ObraPanel;
  readonly diasSinFotos: number;
  readonly contadores: ContadoresObra;
  readonly puntos: readonly {
    readonly id: string;
    readonly nombre?: string;
    readonly ultimaFoto: Date | null;
  }[];
  readonly grupoAdvertencia: GrupoAdvertencia | null;
}

export interface ActorPanel {
  readonly funcionarioId: string;
  readonly credencial?: string;
}

export interface ElementoColaFotos {
  readonly id: string;
  readonly puntoId: string;
  readonly puntoNombre?: string;
  readonly capturadaEn: Date;
  readonly capturaManual: boolean;
  readonly ubicacionImprecisa: boolean;
  readonly corregidaEnServidor: boolean;
  readonly objeto: string;
  readonly cuarentenaMaxDias: number;
  readonly avisoPorVencerDias: number;
  /**
   * Cuándo se borra la foto por plazo y si ya está en el aviso (`v_panel_cola_fotos.vence_en` y
   * `por_vencer`, 009 D-143). Sin ellos, quien lee los calcula con los dos plazos de arriba.
   */
  readonly venceEn?: Date;
  readonly porVencer?: boolean;
}

export interface CapturaParaModerar {
  readonly id: string;
  readonly obraId: string;
  readonly municipalidadId: string;
  readonly puntoId: string;
  readonly estado: EstadoCaptura | 'retirada';
  readonly objeto: string;
  readonly revisadaEn: Date | null;
  readonly notaRechazoMax: number;
}

export interface ComentarioPendiente {
  readonly id: string;
  readonly puntoId: string;
  readonly puntoNombre?: string;
  readonly semana: string;
  readonly calificacion: Calificacion;
  readonly comentario: string;
  readonly comentarioTuvoOcultamiento: boolean;
  readonly creadaEn: Date;
}

export interface ComentarioParaModerar {
  readonly id: string;
  readonly obraId: string;
  readonly municipalidadId: string;
  readonly estadoComentario: EstadoComentario | null;
}

export interface GrupoParaDecidir {
  readonly id: string;
  readonly obraId: string;
  readonly municipalidadId: string;
  readonly estado: EstadoGrupo;
}

export interface FiltrosAuditoria {
  readonly obraId?: string;
  readonly personaId?: string;
  readonly accion?: string;
}

export interface EntradaAuditoria {
  readonly id: string;
  readonly personaId: string | null;
  readonly personaNombre: string | null;
  readonly accion: string;
  readonly elementoTipo: EntradaAuditoriaNueva['elemento_tipo'];
  readonly elementoId: string | null;
  readonly motivo: string | null;
  readonly notaInterna: string | null;
  readonly creadaEn: Date;
}

export interface FuncionarioPanel {
  readonly id: string;
  readonly correo: string;
  readonly nombre: string;
  readonly estado: 'invitado' | 'activo' | 'de_baja';
  readonly rol: 'administracion' | 'moderacion' | 'lectura';
  readonly cuentaDemo: boolean;
  readonly funcionarioPrueba: boolean;
  readonly creadoEn: Date;
  readonly asignadoEn: Date | null;
}

export interface NuevoFuncionario {
  readonly id: string;
  readonly municipalidadId: string;
  readonly correo: string;
  readonly nombre: string;
  readonly rol: 'administracion' | 'moderacion' | 'lectura';
  readonly asignadoPor: string;
  readonly asignadoEn: Date;
}

export interface CambioRol {
  readonly rol: 'administracion' | 'moderacion' | 'lectura';
  readonly asignadoPor: string;
  readonly asignadoEn: Date;
}

export type EstadoRespuestaPanel = 'borrador' | 'publicada' | 'retirada';
export type EstadoTextoEnPanel = 'ausente' | 'propuesta' | 'aprobada';

/** Fila de data-model.md `respuestas`, con el CUI de la obra para el cuerpo del evento. */
export interface RespuestaPanelDatos {
  readonly id: string;
  readonly obraId: string;
  readonly municipalidadId: string;
  readonly obraCui: string;
  readonly textoEs: string;
  readonly textoEn: string | null;
  readonly textoEnEstado: EstadoTextoEnPanel;
  readonly textoEnAprobadaPor: string | null;
  readonly estado: EstadoRespuestaPanel;
  readonly editada: boolean;
  readonly publicadaEn: Date | null;
  readonly retiradaEn: Date | null;
  readonly motivoRetiro: string | null;
  readonly creadaPor: string;
  readonly citaOpinionId: string | null;
  readonly citaFragmento: string | null;
  readonly capturaId: string | null;
  readonly creadaEn: Date;
}

export interface NuevaRespuestaPanel {
  readonly id: string;
  readonly obraId: string;
  readonly textoEs: string;
  readonly citaOpinionId: string | null;
  readonly citaFragmento: string | null;
  readonly capturaId: string | null;
  readonly creadaPor: string;
  readonly creadaEn: Date;
}

/** Campos que una acción cambia. `undefined` deja el valor como está. */
export interface CambiosRespuestaPanel {
  readonly textoEs?: string;
  readonly textoEn?: string | null;
  readonly textoEnEstado?: EstadoTextoEnPanel;
  readonly textoEnAprobadaPor?: string | null;
  readonly editada?: boolean;
  readonly citaOpinionId?: string | null;
  readonly citaFragmento?: string | null;
  readonly capturaId?: string | null;
}

/** Datos de la publicación: el evento sale en la misma acción (FR-036, D-53). */
export interface PublicacionRespuesta {
  readonly publicadaEn: Date;
  /** Si viene, la versión en inglés queda aprobada por esa persona en la misma acción. */
  readonly aprobarInglesPor?: string;
  readonly municipalidadId: string;
  readonly claveIdempotencia: string;
  readonly cuerpoEvento: Readonly<Record<string, unknown>>;
}

export interface ComentarioAprobadoPanel {
  readonly id: string;
  readonly comentario: string;
}

export interface CapturaAprobadaPanel {
  readonly id: string;
  readonly puntoNombre?: string;
}

export interface RepositorioPanel {
  perfil(id: string): Promise<PerfilPanel | null>;
  actividad(id: string): Promise<ActividadPanel | null>;
  registrar(id: string, actividad: ActividadPanel): Promise<void>;
  activar(id: string): Promise<void>;
  auditar(entrada: EntradaAuditoriaNueva): Promise<void>;
  reiniciarDemostracion(): Promise<number>;
  anonimizarAuditoria(ahora: Date): Promise<number>;
  auditoria(
    municipalidadId: string,
    filtros: FiltrosAuditoria,
  ): Promise<readonly EntradaAuditoria[]>;
  funcionarios(municipalidadId: string): Promise<readonly FuncionarioPanel[]>;
  crearFuncionario(datos: NuevoFuncionario): Promise<FuncionarioPanel>;
  cambiarRol(municipalidadId: string, funcionarioId: string, datos: CambioRol): Promise<boolean>;
  darDeBajaFuncionario(municipalidadId: string, funcionarioId: string): Promise<boolean>;
  obras(municipalidadId: string): Promise<readonly ObraPanel[]>;
  /**
   * `sensibles` dice si quien mira puede ver casos sensibles (006 FR-028): el contador de preguntas
   * los cuenta solo entonces. Por defecto no.
   */
  obra(
    municipalidadId: string,
    obraId: string,
    sensibles?: boolean,
  ): Promise<DatosObraPanel | null>;
  colaFotos(municipalidadId: string, obraId: string): Promise<readonly ElementoColaFotos[]>;
  capturaParaModerar(
    municipalidadId: string,
    capturaId: string,
  ): Promise<CapturaParaModerar | null>;
  aprobarCaptura(
    actor: ActorPanel,
    capturaId: string,
    datos: { readonly objeto: string; readonly moderadaEn: Date },
  ): Promise<boolean>;
  /**
   * Retira una foto aprobada (`aprobada → retirada`; 007 D-104). El motivo queda en `nota_interna`.
   * `false` si la captura no está aprobada, no existe o es de otra municipalidad. Escribe como
   * `service_role`: la política de la moderación solo deja actualizar capturas `revisada`.
   */
  retirarCaptura(
    actor: ActorPanel,
    capturaId: string,
    datos: { readonly motivo: string; readonly municipalidadId: string },
  ): Promise<boolean>;
  rechazarCaptura(
    actor: ActorPanel,
    capturaId: string,
    datos: {
      readonly motivo: string;
      readonly notaInterna: string | null;
      readonly moderadaEn: Date;
    },
  ): Promise<boolean>;
  comentariosPendientes(
    municipalidadId: string,
    obraId: string,
  ): Promise<readonly ComentarioPendiente[]>;
  comentarioParaModerar(
    municipalidadId: string,
    opinionId: string,
  ): Promise<ComentarioParaModerar | null>;
  decidirComentario(
    actor: ActorPanel,
    opinionId: string,
    decision: 'aprobado' | 'rechazado',
  ): Promise<boolean>;
  grupoParaDecidir(municipalidadId: string, grupoId: string): Promise<GrupoParaDecidir | null>;
  decidirGrupo(
    actor: ActorPanel,
    grupoId: string,
    datos: { readonly decision: 'reintegrado' | 'mantenido_fuera'; readonly decididoEn: Date },
  ): Promise<boolean>;
  respuestas(
    municipalidadId: string,
    obraId: string,
    soloPublicadas: boolean,
  ): Promise<readonly RespuestaPanelDatos[]>;
  respuesta(municipalidadId: string, respuestaId: string): Promise<RespuestaPanelDatos | null>;
  /** Guarda un borrador con la credencial del funcionario. No escribe en `eventos_salida`. */
  crearRespuesta(actor: ActorPanel, nueva: NuevaRespuestaPanel): Promise<RespuestaPanelDatos>;
  /**
   * Cambia una respuesta solo si sigue en uno de los estados esperados. `false` si otra acción
   * llegó antes. No escribe en `eventos_salida`.
   */
  actualizarRespuesta(
    actor: ActorPanel,
    respuestaId: string,
    cambios: CambiosRespuestaPanel,
    estadosEsperados: readonly EstadoRespuestaPanel[],
  ): Promise<boolean>;
  /**
   * `borrador → publicada` y la fila `respuesta.publicada` de `eventos_salida` en una sola
   * acción atómica. `false` si ya no era un borrador.
   */
  publicarRespuesta(
    actor: ActorPanel,
    respuestaId: string,
    datos: PublicacionRespuesta,
  ): Promise<boolean>;
  /** `publicada → retirada`. No escribe en `eventos_salida`. */
  retirarRespuesta(
    actor: ActorPanel,
    respuestaId: string,
    datos: { readonly motivo: string; readonly retiradaEn: Date },
  ): Promise<boolean>;
  /** Comentarios aprobados de la obra, para citarlos. Sin hora, calificación ni autor. */
  comentariosAprobados(
    municipalidadId: string,
    obraId: string,
  ): Promise<readonly ComentarioAprobadoPanel[]>;
  capturasAprobadas(
    municipalidadId: string,
    obraId: string,
  ): Promise<readonly CapturaAprobadaPanel[]>;
  /** Opción de la municipalidad de publicar también en inglés (FR-028). */
  publicarEnIngles(municipalidadId: string): Promise<boolean>;
  fijarPublicarEnIngles(municipalidadId: string, valor: boolean): Promise<void>;
}

/** Estados de una propuesta de punto (005/data-model.md). */
export type EstadoPropuesta =
  'reservada' | 'en_revision' | 'aprobada' | 'ajustada' | 'fusionada' | 'rechazada' | 'vencida';
export type EstadoDecisionPropuesta = 'aprobada' | 'ajustada' | 'fusionada' | 'rechazada';

export type FotoEstadoPropuesta =
  'reservada' | 'en_cuarentena' | 'revisada' | 'borrada' | 'vencida' | 'convertida';

/** Una propuesta como la ve el panel. Sin el hash del código ni el del secreto de subida. */
export interface PropuestaPanel {
  readonly id: string;
  readonly obraId: string;
  readonly municipalidadId: string;
  readonly estado: EstadoPropuesta;
  readonly lat: number | null;
  readonly lng: number | null;
  readonly rumbo: number | null;
  readonly rumboOrigen: 'brujula' | 'mapa';
  readonly inclinacion: number | null;
  readonly motivoVecino: string | null;
  readonly capturadaEn: Date;
  readonly objeto: string | null;
  /** Estado de la foto de la propuesta (`propuestas_punto.foto_estado`). */
  readonly fotoEstado: FotoEstadoPropuesta;
  readonly duplicadoPuntoId: string | null;
  readonly duplicadoPuntoNombre: string | null;
  readonly duplicadoPropuestaId: string | null;
  readonly areaRevisar: boolean;
  readonly areaNoCumple: 'dentro' | 'lejos' | null;
  readonly motivoRechazo: string | null;
  readonly puntoId: string | null;
  readonly ajustada: boolean;
  readonly decididaPor: string | null;
  readonly decididaEn: Date | null;
  readonly archivadaEn: Date | null;
  readonly creadaEn: Date;
  /** Valores vigentes de la municipalidad de la obra. */
  readonly atrasadaDias: number;
  readonly notaRechazoMax: number;
}

/** Punto nuevo que sale de aprobar una propuesta (D-64). Entra siempre como `activo`. */
export interface NuevoPuntoDePropuesta {
  readonly id: string;
  readonly obraId: string;
  readonly codigo: string;
  readonly nombrePublico: string;
  readonly lat: number;
  readonly lng: number;
  readonly radioM: number;
  readonly rumboRef: number;
  readonly inclinacionRef: number;
}

export interface DecisionPropuesta {
  readonly estado: EstadoDecisionPropuesta;
  readonly decididaEn: Date;
  /** Punto creado o punto de la fusión; obligatorio salvo al rechazar. */
  readonly puntoId?: string;
  /** Solo al ajustar: lo corregido. */
  readonly ajuste?: { readonly lat: number; readonly lng: number; readonly rumbo: number };
  readonly motivoRechazo?: string;
  readonly notaInterna?: string | null;
}

/** Un punto de la obra, para fusionar, desactivar y dibujar la cola (005 D-65). */
export interface PuntoDeObraPropuestas {
  readonly id: string;
  readonly codigo: string;
  readonly nombrePublico: string;
  readonly lat: number;
  readonly lng: number;
  readonly rumbo: number;
  readonly estado: 'activo' | 'inactivo';
}

/** Lo que la cola y las decisiones necesitan de la obra: área, distancia y puntos. */
export interface ContextoObraPropuestas {
  /** GeoJSON `Polygon` o `MultiPolygon` de `obras.area`; `null` sin área. */
  readonly area: unknown;
  /** `propuesta.distancia_max_m` vigente para la obra. */
  readonly distanciaMaxM: number;
  readonly puntos: readonly PuntoDeObraPropuestas[];
}

/** Foto de una propuesta que entra a la moderación como captura del punto (D-59). */
export interface CapturaDePropuesta {
  readonly id: string;
  readonly puntoId: string;
  readonly propuestaId: string;
  readonly capturadaEn: Date;
  /** El mismo objeto `revisadas/…` de la propuesta. */
  readonly objeto: string;
  readonly enviadaEn: Date;
  /** Sin `revisada_en` la captura no entra a la cola de moderación (002 FR-009). */
  readonly revisadaEn: Date;
}

export interface MaximoPuntos {
  readonly maximo: number;
  readonly activos: number;
}

export type ResultadoAltaPunto = 'creado' | 'obra_en_maximo';
export type ResultadoEstadoPunto = 'ok' | 'obra_en_maximo' | 'no_encontrado';
export type ResultadoCambioMaximo = 'ok' | 'maximo_bajo_activos' | 'fuera_de_rango';

/** Lo único que la consulta por código devuelve (FR-010, FR-025). Nunca foto, motivo ni ubicación. */
export interface EstadoPropuestaPorCodigo {
  readonly codigoHash: string;
  readonly estado: EstadoPropuesta;
  readonly motivoRechazo: string | null;
  readonly puntoId: string | null;
  readonly archivada: boolean;
}

/**
 * Propuestas de puntos de foto, puntos y máximo (005). Aparte de `RepositorioPanel` para no
 * obligar a quien ya lo implementa; los adaptadores de panel implementan las dos. Las decisiones
 * corren con la credencial del funcionario (D-64); el cupo y la consulta por código, como servicio.
 */
export interface RepositorioPropuestasPanel {
  /** Propuestas `en_revision` de la obra, de la más antigua a la más nueva. */
  colaPropuestas(municipalidadId: string, obraId: string): Promise<readonly PropuestaPanel[]>;
  propuestaParaDecidir(
    municipalidadId: string,
    propuestaId: string,
  ): Promise<PropuestaPanel | null>;
  /** Crea un punto `activo`. `obra_en_maximo` si el disparador del máximo lo rechaza. */
  crearPunto(actor: ActorPanel, punto: NuevoPuntoDePropuesta): Promise<ResultadoAltaPunto>;
  /** Área, distancia máxima y puntos de la obra; `null` si no existe o es de otra municipalidad. */
  contextoObra(municipalidadId: string, obraId: string): Promise<ContextoObraPropuestas | null>;
  /** Inserta la foto de la propuesta como captura `revisada` del punto (D-59), con la credencial. */
  crearCapturaDePropuesta(actor: ActorPanel, captura: CapturaDePropuesta): Promise<void>;
  /** Fija `area_no_cumple` y baja `area_revisar` tras recalcular (D-68). Como servicio. */
  fijarAreaNoCumple(propuestaId: string, valor: 'dentro' | 'lejos' | null): Promise<void>;
  /** Decide solo si sigue `en_revision`; `false` si otra persona llegó antes. */
  decidirPropuesta(
    actor: ActorPanel,
    propuestaId: string,
    decision: DecisionPropuesta,
  ): Promise<boolean>;
  /** Desactivar (`inactivo`) o reactivar (`activo`) un punto (D-65). */
  cambiarEstadoPunto(
    actor: ActorPanel,
    puntoId: string,
    estado: 'activo' | 'inactivo',
  ): Promise<ResultadoEstadoPunto>;
  maximoPuntos(municipalidadId: string, obraId: string): Promise<MaximoPuntos | null>;
  cambiarMaximoPuntos(
    actor: ActorPanel,
    municipalidadId: string,
    obraId: string,
    valor: number,
  ): Promise<ResultadoCambioMaximo>;
  /** Si el id anónimo de la semana ya usó su cupo (D-61). */
  cupoPropuestaUsado(idAnonimoSemana: string): Promise<boolean>;
  /** Estado de hasta 20 códigos por su hash; los desconocidos no aparecen (D-62). */
  estadoPropuestasPorCodigo(
    codigosHash: readonly string[],
  ): Promise<readonly EstadoPropuestaPorCodigo[]>;
}

/** La obra vista desde quien propone: área, máximo y valores vigentes (D-60, FR-012). */
export interface ObraParaProponer {
  readonly id: string;
  readonly municipalidadId: string;
  readonly estado: EstadoObra;
  /** GeoJSON `Polygon` o `MultiPolygon` de `obras.area`; `null` sin área. */
  readonly area: unknown;
  /** `propuesta.distancia_max_m` vigente para la obra. */
  readonly distanciaMaxM: number;
  readonly puntosActivos: number;
  /** `obra.puntos_max_activos` vigente para la obra. */
  readonly maximo: number;
}

/** Lo que el servidor guarda al reservar. Sin identificador del teléfono (FR-014, FR-019). */
export interface NuevaPropuesta {
  readonly obraId: string;
  /** sha256 base64url del código de 12 caracteres (D-62). */
  readonly codigoHash: string;
  /** sha256 base64url del secreto de subida de un solo uso (D-62). */
  readonly secretoSubidaHash: string;
  readonly lat: number;
  readonly lng: number;
  readonly rumbo: number;
  readonly rumboOrigen: 'brujula' | 'mapa';
  readonly inclinacion: number | null;
  /** Ya filtrado (D-42). */
  readonly motivo: string;
  readonly capturadaEn: Date;
  /** Clave en la cuarentena del almacén. */
  readonly objeto: string;
}

export interface PropuestaReservada {
  readonly id: string;
  readonly obraId: string;
  readonly estado: EstadoPropuesta;
  readonly secretoSubidaHash: string | null;
  readonly lat: number;
  readonly lng: number;
  readonly rumbo: number;
  readonly capturadaEn: Date;
  readonly objeto: string | null;
}

export interface CandidatoDuplicado {
  readonly id: string;
  readonly lat: number;
  readonly lng: number;
  readonly rumbo: number;
}

export interface MarcaDePropuesta {
  readonly id: string;
  /** `null` borra la marca. */
  readonly marca: { readonly tipo: 'punto' | 'propuesta'; readonly id: string } | null;
}

export type ResultadoConfirmacionPropuesta = 'ok' | 'cupo_usado' | 'no_vigente';

export interface FotoPropuestaVencida {
  readonly id: string;
  readonly obraId: string;
  readonly municipalidadId: string;
  readonly objeto: string;
}

export interface AreaPorRevisar {
  readonly id: string;
  readonly lat: number;
  readonly lng: number;
  readonly area: unknown;
  readonly distanciaMaxM: number;
}

/**
 * Lado público de las propuestas (005 historias 1 y 2). Lo usa el servidor como servicio: el
 * vecino no tiene cuenta. Nada de aquí recibe ni guarda el token del teléfono.
 */
export interface RepositorioPropuestas {
  /** La obra por su CUI, con área y valores vigentes; `undefined` si no existe o no es visible. */
  obraParaProponer(cui: string): Promise<ObraParaProponer | undefined>;
  /** Lo mismo por id, para revalidar al confirmar (D-67). */
  obraParaProponerPorId(id: string): Promise<ObraParaProponer | undefined>;
  /** Si el id anónimo de la semana ya gastó su cupo (D-61). Solo consulta. */
  cupoUsado(idAnonimoSemana: string): Promise<boolean>;
  reservar(propuesta: NuevaPropuesta): Promise<PropuestaReservada>;
  obtener(id: string): Promise<PropuestaReservada | undefined>;
  /** Borra una reserva que no llegó a confirmarse (D-67); no toca las ya confirmadas. */
  descartarReserva(id: string): Promise<void>;
  /** Puntos activos y propuestas `en_revision` de la obra, para calcular duplicados (D-63). */
  candidatosDuplicado(obraId: string): Promise<{
    readonly puntos: readonly CandidatoDuplicado[];
    readonly propuestas: readonly CandidatoDuplicado[];
  }>;
  /**
   * En una sola transacción: pasa la reserva a `en_revision`, gasta el cupo y guarda las marcas
   * (D-61, D-67). Si el cupo ya estaba gastado, borra la reserva y responde `cupo_usado`.
   */
  confirmar(
    id: string,
    cupo: { readonly idAnonimoSemana: string; readonly obraId: string; readonly semana: string },
    marcas: readonly MarcaDePropuesta[],
  ): Promise<ResultadoConfirmacionPropuesta>;
  /** Propuestas confirmadas cuya foto sigue en la cuarentena sin revisar. */
  pendientesRevision(): Promise<readonly { readonly id: string; readonly objeto: string }[]>;
  /** Guarda la foto revisada (`foto_estado = revisada`); `false` si ya no estaba pendiente. */
  guardarRevision(id: string, objeto: string): Promise<boolean>;
  /** Borra las reservas anteriores a `antesDe` y devuelve los objetos que dejaron (D-67). */
  vencerReservas(antesDe: Date): Promise<readonly string[]>;
  /** Borra los cupos con `semana` anterior a la fecha `AAAA-MM-DD` y dice cuántos. */
  borrarCuposAnteriores(semana: string): Promise<number>;
  /** Estado de hasta 20 códigos por su hash; los desconocidos no aparecen (D-62). */
  estadoPorCodigos(codigosHash: readonly string[]): Promise<readonly EstadoPropuestaPorCodigo[]>;
  /**
   * Archiva las decididas antes de `antesDe` que aún no lo están: pone `archivada_en` y anula
   * ubicación, rumbo, inclinación y motivo (D-69). Dice cuántas.
   */
  archivarDecididas(antesDe: Date, ahora: Date): Promise<number>;
  /** Propuestas `en_revision` con foto pendiente capturada antes de `antesDe` (D-70). */
  fotosPorVencer(antesDe: Date): Promise<readonly FotoPropuestaVencida[]>;
  /** Pasa la foto a `vencida` y quita su objeto; la propuesta sigue `en_revision`. */
  marcarFotoVencida(id: string): Promise<void>;
  /** Propuestas `en_revision` con `area_revisar` y el área de su obra (D-68). */
  areaPorRevisar(): Promise<readonly AreaPorRevisar[]>;
  /** Fija `area_no_cumple` y baja `area_revisar` (D-68). */
  fijarAreaNoCumple(id: string, valor: 'dentro' | 'lejos' | null): Promise<void>;
}

export interface OrigenSesion {
  readonly ip?: string;
  readonly navegador?: string;
}

export type AltaFactor =
  | { tipo: 'configurar'; secreto: string }
  | { tipo: 'sesion'; cookie: string; sesion: SesionFuncionario; codigos: readonly string[] }
  | { tipo: 'rechazado' };

export type SesionCaducada = (id: string, inicio: Date) => Promise<boolean>;

// ---------------------------------------------------------------------------------------------
// Preguntas con código de caso (006). Sin tipos de nube. Citado: data-model.md `casos.estado` y
// `preguntas_frecuentes.estado`. Ningún dato aquí identifica al vecino (FR-011, SC-005).
// ---------------------------------------------------------------------------------------------

export type ViaCaso = 'emergencia' | 'denuncia' | 'consulta';
export type MarcaCaso = 'sensible' | 'peligro';
export type BarreraCaso = 'boton' | 'lista' | 'indeterminado';
export type IdiomaCaso = 'es' | 'en' | 'otro';
/** `casos.estado` (data-model.md). */
export type EstadoCaso =
  'abierto' | 'en_revision' | 'respondido' | 'atencion_personal' | 'cerrado' | 'archivado';
export type MotivoArchivoCaso = 'abusiva' | 'spam' | 'fuera_de_tema' | 'otro';
export type ReaccionCaso = 'me_sirvio' | 'no_me_sirvio';
export type OrigenRespuestaCaso = 'borrador' | 'persona';
/** `preguntas_frecuentes.estado` y `texto_en_estado` (data-model.md). */
export type EstadoPreguntaFrecuente = 'publicada' | 'retirada';
export type EstadoTextoEnPreguntaFrecuente = 'ausente' | 'propuesta' | 'aprobada';
export type TipoCanalCaso = 'emergencia' | 'denuncia' | 'tema_sensible' | 'general';
export type TemaCanalCaso =
  'corrupcion' | 'acoso_violencia' | 'legal' | 'salud' | 'danos_propiedad';

/** Ficha oficial de la obra (D-80). Datos públicos; `datosAl` es la fecha de los datos. */
export interface FichaObraCaso {
  readonly queSeConstruye: string;
  readonly ejecutor: string;
  readonly monto: number;
  readonly moneda: string;
  readonly plazoInicio: string;
  readonly plazoFin: string;
  readonly avancePct: number;
  readonly fuente: string;
  readonly datosAl: Date;
}

export interface CanalOficialCaso {
  readonly id: string;
  readonly tipo: TipoCanalCaso;
  readonly tema: TemaCanalCaso | null;
  readonly nombreEs: string;
  readonly nombreEn: string;
  readonly telefono: string | null;
  readonly enlace: string | null;
  readonly orden: number;
  readonly activo: boolean;
}

export interface PalabraClaveCaso {
  readonly id: string;
  readonly termino: string;
  readonly idioma: 'es' | 'en';
  readonly tipo: MarcaCaso;
}

/** La obra a la que se pregunta, con lo que hace falta para crear el caso (FR-001, FR-004). */
export interface ObraParaCaso {
  readonly id: string;
  readonly municipalidadId: string;
  readonly cui: string;
  readonly nombre: string;
  readonly ficha: FichaObraCaso | null;
  readonly canales: readonly CanalOficialCaso[];
  readonly palabrasClave: readonly PalabraClaveCaso[];
  /** `caso.pregunta_max_caracteres` vigente. */
  readonly preguntaMaxCaracteres: number;
  /** `caso.preguntas_por_telefono_dia` vigente. */
  readonly preguntasPorDia: number;
}

/** Lo que el servidor guarda. Sin contacto, token, IP ni id anónimo (FR-011). */
export interface NuevoCaso {
  readonly obraId: string;
  /** sha256 base64url con prefijo `codigo-caso` (D-72). */
  readonly codigoHash: string;
  readonly via: ViaCaso;
  /** Ya filtrada (FR-013). */
  readonly pregunta: string;
  readonly idioma: IdiomaCaso;
  readonly marca: MarcaCaso | null;
  readonly barrera: BarreraCaso | null;
  readonly requierePersona: boolean;
  /** Código hash del caso anterior, si el vecino lo enlaza (D-89). */
  readonly casoAnteriorHash: string | null;
  /** `atencion_personal` si el caso requiere persona desde el inicio; si no, `abierto`. */
  readonly estado?: 'abierto' | 'atencion_personal';
}

export interface CupoCaso {
  /** HMAC con ámbito `caso_dia` (D-74). */
  readonly idAnonimoDia: string;
  /** Día local `AAAA-MM-DD` (America/Lima). */
  readonly dia: string;
  readonly maximo: number;
}

export type ResultadoCreacionCaso =
  { readonly resultado: 'ok'; readonly id: string } | { readonly resultado: 'cupo_usado' };

export interface RespuestaCasoPublica {
  readonly id: string;
  readonly texto: string;
  readonly idioma: 'es' | 'en';
  readonly aprobadaEn: Date;
  readonly reaccion: ReaccionCaso | null;
}

/** Lo mínimo de "Ver mi caso" (`v_caso_publico`). Sin marca, barrera ni notas. */
export interface CasoPublico {
  readonly codigoHash: string;
  readonly pregunta: string;
  readonly estado: EstadoCaso;
  readonly idioma: IdiomaCaso;
  readonly ultimaActualizacionEn: Date;
  readonly requierePersona: boolean;
  readonly obraCui: string;
  readonly municipalidadId: string;
  readonly respuesta: RespuestaCasoPublica | null;
}

export type ResultadoReaccionCaso = 'ok' | 'no_encontrado' | 'ya_reaccionada';

/** Lado público de los casos (006). El vecino no tiene cuenta: el servidor actúa como servicio. */
export interface RepositorioCasos {
  /** La obra por su CUI con ficha, canales y palabras clave; `undefined` si no existe. */
  obraParaCaso(cui: string): Promise<ObraParaCaso | undefined>;
  /** Canales oficiales activos de la municipalidad, por orden (FR-009, FR-019). */
  canalesActivos(municipalidadId: string): Promise<readonly CanalOficialCaso[]>;
  /** Gasta un cupo del día; `false` si ya no queda (atómico, D-74). */
  tomarCupo(cupo: CupoCaso): Promise<boolean>;
  /** Guarda el caso (el cupo se toma antes con `tomarCupo`). */
  crear(caso: NuevoCaso): Promise<ResultadoCreacionCaso>;
  /** Estado de hasta 20 códigos por su hash; los desconocidos no aparecen (FR-003). */
  estadoPorCodigos(codigosHash: readonly string[]): Promise<readonly CasoPublico[]>;
  /** "Me sirvió" cierra; "No me sirvió" pasa a atención personal (FR-012). */
  reaccionar(
    codigoHash: string,
    respuestaId: string,
    reaccion: ReaccionCaso,
  ): Promise<ResultadoReaccionCaso>;
  /** Suma el gasto estimado del mes y devuelve el total del mes (D-79). */
  sumarConsumoIa(municipalidadId: string, mes: string, usd: number): Promise<number>;
  /** Gasto estimado del mes `AAAA-MM-01`; `0` si no hay. */
  consumoIaMes(municipalidadId: string, mes: string): Promise<number>;
  /** Cierra los `respondido` sin reacción desde antes de `antesDe` y dice cuántos (FR-012). */
  cerrarSinReaccion(antesDe: Date): Promise<number>;
  /** Borra en cascada los casos con `borrar_en` anterior a `ahora` y dice cuántos (FR-026). */
  borrarVencidos(ahora: Date): Promise<number>;
  /** Borra los cupos con `dia` anterior a la fecha `AAAA-MM-DD` y dice cuántos. */
  borrarCuposAnteriores(dia: string): Promise<number>;
}

export interface CasoPanel {
  readonly id: string;
  readonly obraId: string;
  readonly municipalidadId: string;
  readonly obraCui: string;
  readonly obraNombre: string;
  readonly via: ViaCaso;
  readonly pregunta: string;
  readonly idioma: IdiomaCaso;
  readonly marca: MarcaCaso | null;
  readonly barrera: BarreraCaso | null;
  readonly requierePersona: boolean;
  readonly estado: EstadoCaso;
  readonly motivoArchivo: MotivoArchivoCaso | null;
  readonly notaInterna: string | null;
  readonly creadoEn: Date;
  readonly ultimaActualizacionEn: Date;
  readonly ultimaRespuestaEn: Date | null;
  readonly vencido: boolean;
  readonly venceEn: Date | null;
  readonly tieneFicha: boolean;
  /** 1 emergencia, 2 denuncia o sensible, 3 peligro, 4 vencido, 5 el resto (D-83). */
  readonly prioridad: 1 | 2 | 3 | 4 | 5;
  readonly ultimoBorrador: string | null;
  readonly ultimaRespuesta: string | null;
}

export interface TotalCasos {
  readonly obraId: string;
  readonly via: ViaCaso;
  readonly barrera: BarreraCaso | null;
  readonly marca: MarcaCaso | null;
  readonly estado: EstadoCaso;
  readonly total: number;
}

export interface NuevoBorradorCaso {
  readonly texto: string;
  readonly idioma: 'es' | 'en';
  readonly fueraDeTema: boolean;
  readonly modelo: string;
  readonly promptVersion: string;
  readonly fuentes: readonly string[];
}

export interface BorradorCaso extends NuevoBorradorCaso {
  readonly id: string;
  readonly casoId: string;
  readonly creadoEn: Date;
}

export interface RespuestaDeCasoPanel {
  readonly id: string;
  readonly texto: string;
  readonly idioma: 'es' | 'en';
  readonly origen: OrigenRespuestaCaso;
  readonly aprobadaPor: string;
  readonly aprobadaEn: Date;
  readonly reaccion: ReaccionCaso | null;
}

export interface NuevaRespuestaCaso {
  readonly texto: string;
  readonly idioma: 'es' | 'en';
  readonly origen: OrigenRespuestaCaso;
  readonly borradorId: string | null;
}

export type ResultadoRespuestaCaso = 'ok' | 'no_encontrado' | 'estado_invalido' | 'no_permitido';
export type ResultadoArchivoCaso = 'ok' | 'no_encontrado' | 'estado_invalido';

export interface NuevoCanalCaso {
  readonly tipo: TipoCanalCaso;
  readonly tema: TemaCanalCaso | null;
  readonly nombreEs: string;
  readonly nombreEn: string;
  readonly telefono: string | null;
  readonly enlace: string | null;
  readonly orden: number;
  readonly activo: boolean;
}

/**
 * Casos en el panel (006). Aparte de `RepositorioPanel`. Las lecturas salen de vistas `service_role`
 * y el servidor aplica `puedeVerCasoSensible`; las escrituras llevan la credencial del funcionario
 * y la RLS vuelve a comprobar el rol (D-86). La auditoría la escribe la ruta, sin el texto.
 */
export interface RepositorioCasosPanel {
  /** Cola de la obra por prioridad; sin sensibles si `sensibles` es `false` (FR-028). */
  cola(municipalidadId: string, obraId: string, sensibles: boolean): Promise<readonly CasoPanel[]>;
  /** Conteos sin texto ni ids, de toda la obra (FR-022). */
  totales(municipalidadId: string, obraId: string): Promise<readonly TotalCasos[]>;
  /** El caso; `null` si no existe, es de otra municipalidad o es sensible y `sensibles` es `false`. */
  detalle(municipalidadId: string, casoId: string, sensibles: boolean): Promise<CasoPanel | null>;
  /** Ficha oficial de la obra, para armar el borrador (D-80). */
  fichaDeObra(obraId: string): Promise<FichaObraCaso | null>;
  /** Preguntas frecuentes publicadas de la obra, para armar el borrador. */
  frecuentesDeObra(obraId: string): Promise<readonly PreguntaFrecuentePanel[]>;
  /** El borrador más reciente del caso, o `null`. Nunca lo ve el vecino. */
  borradorVigente(casoId: string): Promise<BorradorCaso | null>;
  /** Respuestas aprobadas del caso, de la más antigua a la más nueva. */
  respuestasDeCaso(casoId: string): Promise<readonly RespuestaDeCasoPanel[]>;
  /** Guarda el borrador y pasa `abierto` a `en_revision`; `no_permitido` si el caso no admite borrador. */
  guardarBorrador(
    casoId: string,
    borrador: NuevoBorradorCaso,
  ): Promise<BorradorCaso | 'no_permitido'>;
  /** Respuesta aprobada: el caso pasa a `respondido` (FR-027). */
  responder(
    actor: ActorPanel,
    casoId: string,
    respuesta: NuevaRespuestaCaso,
  ): Promise<ResultadoRespuestaCaso>;
  archivar(
    actor: ActorPanel,
    casoId: string,
    motivo: MotivoArchivoCaso,
    notaInterna: string | null,
  ): Promise<ResultadoArchivoCaso>;
  canales(municipalidadId: string): Promise<readonly CanalOficialCaso[]>;
  guardarCanal(
    actor: ActorPanel,
    municipalidadId: string,
    canal: NuevoCanalCaso,
    id?: string,
  ): Promise<CanalOficialCaso | null>;
  palabrasClave(municipalidadId: string): Promise<readonly PalabraClaveCaso[]>;
  agregarPalabraClave(
    actor: ActorPanel,
    municipalidadId: string,
    palabra: Omit<PalabraClaveCaso, 'id'>,
  ): Promise<PalabraClaveCaso>;
  /** Retira una palabra agregada; `false` si no existe o ya estaba retirada. */
  retirarPalabraClave(actor: ActorPanel, municipalidadId: string, id: string): Promise<boolean>;
}

export interface PreguntaFrecuentePanel {
  readonly id: string;
  readonly obraId: string;
  readonly preguntaEs: string;
  readonly respuestaEs: string;
  readonly preguntaEn: string | null;
  readonly respuestaEn: string | null;
  readonly textoEnEstado: EstadoTextoEnPreguntaFrecuente;
  readonly textoEnAprobadoPor: string | null;
  readonly estado: EstadoPreguntaFrecuente;
  readonly publicadaEn: Date;
}

export interface PreguntaFrecuentePublica {
  readonly id: string;
  readonly preguntaEs: string;
  readonly respuestaEs: string;
  /** Solo con texto en inglés aprobado (004 FR-028 a FR-030). */
  readonly preguntaEn: string | null;
  readonly respuestaEn: string | null;
}

export type ResultadoPublicacionFrecuente =
  'no_encontrado' | 'no_permitido' | PreguntaFrecuentePanel;

/**
 * Preguntas frecuentes (006 FR-023 a FR-025): un registro aparte, sin vínculo con el caso.
 */
export interface RepositorioPreguntasFrecuentes {
  /** Las `publicada` de la obra por su CUI, para la página pública. */
  publicadas(obraCui: string): Promise<readonly PreguntaFrecuentePublica[]>;
  delPanel(municipalidadId: string, obraId: string): Promise<readonly PreguntaFrecuentePanel[]>;
  /** Una pregunta frecuente de la municipalidad; `null` si no existe o es de otra. */
  porId(municipalidadId: string, id: string): Promise<PreguntaFrecuentePanel | null>;
  /**
   * Publica desde un caso sin guardar el vínculo. `no_permitido` si el caso es sensible, de
   * emergencia o archivado, o no tiene respuesta aprobada (D-85).
   */
  publicarDesdeCaso(
    actor: ActorPanel,
    casoId: string,
    preguntaEs: string,
    respuestaEs: string,
  ): Promise<ResultadoPublicacionFrecuente>;
  /** Guarda la traducción propuesta (`propuesta`) o aprobada (`aprobada`) en inglés. */
  guardarTextoEn(
    actor: ActorPanel,
    municipalidadId: string,
    id: string,
    texto: { readonly preguntaEn: string; readonly respuestaEn: string },
    estado: 'propuesta' | 'aprobada',
  ): Promise<PreguntaFrecuentePanel | null>;
  retirar(actor: ActorPanel, municipalidadId: string, id: string): Promise<boolean>;
}

// ---------------------------------------------------------------------------------------------
// Página pública y time-lapse (007; research.md D-93 a D-96, data-model.md «Puertos nuevos»)

/** Fila de `instantaneas_publicas` tal como la lee la ruta pública. */
export interface FilaInstantanea {
  readonly datos: InstantaneaPublica;
  /** Sube en cada regeneración: es el `ETag` y el control de carrera. */
  readonly version: number;
  readonly generadaEn: Date;
  readonly sucia: boolean;
  readonly suciaDesde: Date | null;
}

export interface RepositorioPaginaPublica {
  /** Lo único que lee la ruta pública. `undefined` si no hay fila o la obra no es visible. */
  leer(cui: string): Promise<FilaInstantanea | undefined>;
  /**
   * Hasta `limite` instantáneas de obras visibles (`activa` o `terminada`), por CUI ascendente y con
   * CUI mayor que `desde` (cursor exclusivo). No lee `sucia` ni `sucia_desde`: en las filas valen
   * `false` y `null` (010 FR-015, FR-016).
   */
  listar(desde: string | undefined, limite: number): Promise<readonly FilaInstantanea[]>;
  /**
   * Lo que alimenta una regeneración: solo columnas que `EntradaInstantanea` admite (nunca
   * comentarios, casos ni propuestas). `undefined` si la obra es `inactiva` o no existe.
   */
  entradaInstantanea(obraId: string): Promise<EntradaInstantanea | undefined>;
  /**
   * Guarda la instantánea y la deja limpia. Con `versionAnterior` solo actualiza si la versión
   * sigue siendo esa (`false` = otra instancia ganó); con `null` solo inserta (`false` si ya hay).
   */
  guardar(
    obraId: string,
    cui: string,
    datos: InstantaneaPublica,
    versionAnterior: number | null,
  ): Promise<boolean>;
  /** Marca la instantánea como sucia desde `ahora` (si ya lo estaba, conserva la fecha). */
  marcarSucia(obraId: string, ahora: Date): Promise<void>;
  /** Obras con instantánea sucia o más vieja que `maxEdadHoras` (D-94, camino 3). */
  porRegenerar(ahora: Date, maxEdadHoras: number): Promise<readonly string[]>;
  /** Id de la obra visible (`activa` o `terminada`) con ese CUI; `undefined` si no existe o es `inactiva`. */
  obraDeCui(cui: string): Promise<string | undefined>;
  /** `undefined` si no existe. */
  obraDeCaptura(capturaId: string): Promise<string | undefined>;
  obraDePunto(puntoId: string): Promise<string | undefined>;
}

export interface VersionReducida {
  readonly clave: string;
  readonly anchos: readonly number[];
}

export interface RepositorioReducidas {
  guardar(capturaId: string, clave: string, anchos: readonly number[]): Promise<void>;
  porClave(clave: string): Promise<{ readonly capturaId: string } | undefined>;
  deCaptura(capturaId: string): Promise<VersionReducida | undefined>;
  borrar(capturaId: string): Promise<void>;
  /** Fotos aprobadas sin versiones livianas, `objeto` es el de `aprobadas/`. */
  aprobadasSinReducida(
    limite: number,
  ): Promise<readonly { readonly capturaId: string; readonly objeto: string }[]>;
  /** Claves de las capturas de la demostración, para borrar sus objetos antes del reinicio. */
  clavesDeDemostracion(): Promise<readonly VersionReducida[]>;
}

/** Reduce una imagen a WebP del ancho pedido, sin ningún metadato (principio I). */
export interface ReductorImagenes {
  reducir(bytes: Uint8Array, anchoPx: number, calidad: number): Promise<Uint8Array>;
}

// ---------------------------------------------------------------------------------------------
// API y webhooks (008; research.md D-111 a D-119). Los hashes y sujetos viajan en hexadecimal
// minúscula para que el mismo valor sirva en memoria, PostgREST y la Data API.

export type AlcanceClaveApi = 'obras:escribir' | 'webhooks:suscribir';

export interface ClaveApiDatos {
  readonly id: string;
  readonly municipalidadId: string;
  readonly nombre: string;
  readonly prefijo: string;
  /** `sha256(clave)` en hexadecimal. Nunca la clave en claro. */
  readonly hashHex: string;
  readonly alcances: readonly AlcanceClaveApi[];
  readonly estado: 'activa' | 'revocada';
  readonly creadaPor: string;
  readonly creadaEn: Date;
  readonly revocadaEn: Date | null;
  readonly reemplazadaPor: string | null;
  readonly ultimoUsoEn: Date | null;
}

export interface NuevaClaveApi {
  readonly id?: string;
  readonly municipalidadId: string;
  readonly nombre: string;
  readonly prefijo: string;
  readonly hashHex: string;
  readonly alcances: readonly AlcanceClaveApi[];
  readonly creadaPor: string;
  readonly creadaEn: Date;
}

export interface RepositorioClavesApi {
  crear(nueva: NuevaClaveApi): Promise<ClaveApiDatos>;
  /** La clave con ese hash, activa o revocada; `null` si no existe. */
  buscarPorHash(hashHex: string): Promise<ClaveApiDatos | null>;
  /** `activa → revocada`. `false` si no existe, es de otra municipalidad o ya estaba revocada. */
  revocar(municipalidadId: string, id: string, en: Date): Promise<boolean>;
  /**
   * Inserta la nueva (mismos alcances) y revoca la anterior en una sola acción. `null` si la
   * anterior no existe, es de otra municipalidad o ya estaba revocada.
   */
  rotar(
    municipalidadId: string,
    id: string,
    nueva: Omit<NuevaClaveApi, 'municipalidadId' | 'alcances'>,
  ): Promise<ClaveApiDatos | null>;
  listar(municipalidadId: string): Promise<readonly ClaveApiDatos[]>;
  /** Anota el último uso; como mucho una vez por hora por clave. */
  marcarUso(id: string, ahora: Date): Promise<void>;
}

/** Quién escribe: la clave (por hash) y la municipalidad que declara el servidor (D-113). */
export interface ContextoClaveApi {
  /** `sha256(clave)` en hexadecimal. */
  readonly claveHash: string;
  /** La clave en claro: solo la usan los adaptadores que llaman a `guardar_obra_api` (D-113). */
  readonly clave?: string;
  readonly municipalidadId: string;
}

/** `datos` es el `ObraEntrada` ya validado por el dominio (`validarObraEntrada`). */
export type DatosObraApi = Readonly<Record<string, unknown>>;

export type ResultadoGuardarObra =
  | { readonly resultado: 'creada' | 'actualizada' | 'sin_cambios'; readonly version: number }
  | { readonly resultado: 'version_distinta'; readonly version: number }
  /** El CUI existe en otra municipalidad: la API responde 404 genérico (D-113.6). */
  | { readonly resultado: 'ajena' }
  /** La clave no existe, está revocada, no tiene el alcance o es de otra municipalidad. */
  | { readonly resultado: 'sin_permiso' };

export interface RepositorioObrasApi {
  guardar(
    contexto: ContextoClaveApi,
    cui: string,
    datos: DatosObraApi,
    versionEsperada: number | null,
  ): Promise<ResultadoGuardarObra>;
}

export type TipoEventoSalida =
  | 'captura.aprobada'
  | 'punto.actualizado'
  | 'respuesta.publicada'
  | 'punto.sin_fotos'
  | 'resumen.semanal';

export interface SuscripcionWebhookDatos {
  readonly id: string;
  readonly municipalidadId: string;
  readonly claveId: string;
  readonly url: string;
  readonly tipos: readonly TipoEventoSalida[];
  readonly estado: 'activa' | 'desactivada';
  readonly creadaEn: Date;
  readonly actualizadaEn: Date;
  /** Hasta cuándo se firma también con el secreto anterior; `null` si no hay rotación en curso. */
  readonly secretoAnteriorHasta: Date | null;
}

export interface NuevaSuscripcionWebhook {
  readonly id: string;
  readonly municipalidadId: string;
  readonly claveId: string;
  readonly url: string;
  readonly tipos: readonly TipoEventoSalida[];
  /** AES-256-GCM (`cifrarSecreto`); el secreto en claro no llega nunca a un repositorio. */
  readonly secretoCifrado: string;
  readonly creadaEn: Date;
}

export interface SecretosSuscripcion {
  readonly secretoCifrado: string;
  readonly secretoAnteriorCifrado: string | null;
  readonly secretoAnteriorHasta: Date | null;
}

export type EstadoEnvio = 'pendiente' | 'entregado' | 'fallido';

/** Un envío tomado con el arriendo, con lo necesario para enviarlo (el despachador no hace más lecturas). */
export interface EnvioParaEnviar {
  readonly id: string;
  readonly eventoId: string;
  readonly suscripcionId: string;
  readonly municipalidadId: string;
  /** Intentos ya hechos; el siguiente es `intentos + 1`. */
  readonly intentos: number;
  readonly creadoEn: Date;
  readonly url: string;
  readonly tipo: TipoEventoSalida;
  readonly claveIdempotencia: string;
  /** Cuerpo del evento (`CuerpoEvento`), tal como se guardó. */
  readonly cuerpo: Readonly<Record<string, unknown>>;
  readonly secretos: SecretosSuscripcion;
}

export interface EnvioFallidoDatos {
  readonly id: string;
  readonly eventoId: string;
  readonly suscripcionId: string;
  readonly tipo: TipoEventoSalida;
  readonly intentos: number;
  readonly ultimoCodigo: number | null;
  readonly ultimoMotivo: string | null;
  readonly creadoEn: Date;
}

export interface ResultadoIntento {
  readonly entregado: boolean;
  readonly codigo: number | null;
  /** `tiempo`, `destino_no_permitido`, `redireccion`, `http_<código>` o `red`. */
  readonly motivo: string | null;
  /** Cuándo vuelve a intentarse si sigue pendiente. */
  readonly proximo: Date;
}

export interface RepositorioWebhooks {
  crearSuscripcion(nueva: NuevaSuscripcionWebhook): Promise<SuscripcionWebhookDatos>;
  listarSuscripciones(
    municipalidadId: string,
    claveId?: string,
  ): Promise<readonly SuscripcionWebhookDatos[]>;
  obtenerSuscripcion(municipalidadId: string, id: string): Promise<SuscripcionWebhookDatos | null>;
  /** `activa → desactivada`; sus envíos pendientes pasan a `fallido`. `false` si no aplica. */
  desactivarSuscripcion(municipalidadId: string, id: string): Promise<boolean>;
  /**
   * Cambia la URL, los tipos o el estado de una suscripción de esa municipalidad (PATCH). Al pasar
   * a `desactivada` sus envíos pendientes pasan a `fallido`. `null` si no existe o es de otra.
   */
  cambiarSuscripcion(
    municipalidadId: string,
    id: string,
    cambios: {
      readonly url?: string;
      readonly tipos?: readonly TipoEventoSalida[];
      readonly estado?: 'activa' | 'desactivada';
    },
  ): Promise<SuscripcionWebhookDatos | null>;
  /** Desactiva las suscripciones que creó una clave (al revocarla). Devuelve cuántas. */
  desactivarDeClave(claveId: string): Promise<number>;
  /** Guarda el secreto nuevo y deja el vigente como anterior hasta `anteriorHasta`. */
  rotarSecreto(
    municipalidadId: string,
    id: string,
    nuevoCifrado: string,
    anteriorHasta: Date,
  ): Promise<boolean>;
  /** Crea un envío por cada suscripción activa que pide el tipo del evento. Devuelve eventos expandidos. */
  expandir(limite: number): Promise<number>;
  /** Arrienda hasta `limite` envíos vencidos hasta `hasta`; con `eventoIds`, solo los de esos eventos. */
  tomar(
    limite: number,
    hasta: Date,
    eventoIds?: readonly string[],
  ): Promise<readonly EnvioParaEnviar[]>;
  /** Estado nuevo del envío (D-118) o `null` si ya no estaba pendiente. */
  cerrar(envioId: string, intento: ResultadoIntento): Promise<EstadoEnvio | null>;
  fallidos(municipalidadId: string, limite: number): Promise<readonly EnvioFallidoDatos[]>;
  /** `fallido → pendiente` de un envío de esa municipalidad. `false` si no aplica. */
  reintentar(municipalidadId: string, envioId: string, ahora: Date): Promise<boolean>;
  /** El `proximo_intento_en` más cercano entre los pendientes, o `null`. Lo usa la cola de proceso. */
  proximoIntentoEn(): Promise<Date | null>;
}

export interface PedidoDrenaje {
  /** Si viene, solo los eventos nuevos; si no, todo lo vencido. */
  readonly eventoIds?: readonly string[];
  readonly hasta: Date;
  /** Tiempo total que puede tomar el drenaje. */
  readonly presupuestoMs: number;
}

/** El caso de uso que drena (`despachar`, en `server`); devuelve cuántos envíos cerró. */
export type Drenador = (pedido: PedidoDrenaje) => Promise<number>;

export interface ColaDeEnvios {
  /** Hay eventos nuevos confirmados. Cada adaptador decide cuándo drenar (D-111, D-112). */
  avisar(eventoIds: readonly string[]): Promise<void>;
  /** Drena lo vencido hasta `hasta`; devuelve cuántos envíos cerró. Lo usa el cron. */
  drenar(hasta: Date): Promise<number>;
}

export interface ResolvedorDns {
  /** Todas las direcciones A y AAAA del nombre. Falla si no resuelve. */
  resolver(host: string): Promise<readonly string[]>;
}

export interface PedidoEnvioWebhook {
  /** IP ya validada: la conexión va a esta dirección. */
  readonly ip: string;
  /** Nombre del receptor: va en SNI y en `Host`. */
  readonly host: string;
  readonly puerto: number;
  /** Ruta y consulta. */
  readonly ruta: string;
  readonly encabezados: Readonly<Record<string, string>>;
  readonly cuerpo: string;
  readonly tiempoMaxS: number;
}

export type ResultadoEnvioWebhook =
  { readonly codigo: number } | { readonly fallo: 'tiempo' | 'red' | 'redireccion' };

export interface EmisorWebhook {
  /** Un POST sin seguir redirecciones. Solo informa el código; descarta el cuerpo. */
  enviar(pedido: PedidoEnvioWebhook): Promise<ResultadoEnvioWebhook>;
}

export interface RechazoFilaCsv {
  readonly fila: number;
  readonly problema: Readonly<Record<string, unknown>>;
}

export interface CargaCsvDatos {
  readonly id: string;
  readonly municipalidadId: string;
  readonly creadaPor: string;
  readonly nombreArchivo: string;
  readonly filasTotal: number;
  readonly filasProcesadas: number;
  readonly aceptadas: number;
  readonly sinCambios: number;
  readonly rechazos: readonly RechazoFilaCsv[];
  readonly estado: 'procesando' | 'terminada' | 'fallida';
  readonly creadaEn: Date;
  readonly terminadaEn: Date | null;
}

export interface NuevaCargaCsv {
  readonly id: string;
  readonly municipalidadId: string;
  readonly creadaPor: string;
  readonly nombreArchivo: string;
  readonly contenido: string;
  readonly filasTotal: number;
  readonly creadaEn: Date;
}

export interface AvanceCargaCsv {
  readonly filasProcesadas: number;
  readonly aceptadas: number;
  readonly sinCambios: number;
  readonly rechazos: readonly RechazoFilaCsv[];
}

export interface FilaLoteObras {
  readonly cui: string;
  readonly datos: DatosObraApi;
  readonly versionEsperada?: number | null;
}

export type ResultadoFilaLote =
  ResultadoGuardarObra | { readonly resultado: 'error'; readonly codigo: string };

export interface RepositorioCargasCsv {
  crear(nueva: NuevaCargaCsv): Promise<CargaCsvDatos>;
  obtener(municipalidadId: string, id: string): Promise<CargaCsvDatos | null>;
  listar(municipalidadId: string, limite: number): Promise<readonly CargaCsvDatos[]>;
  /** El texto que falta procesar; `null` si ya terminó (el contenido se borra al terminar). */
  contenido(municipalidadId: string, id: string): Promise<string | null>;
  /** Suma un tramo al avance. `false` si la carga ya no está `procesando`. */
  avanzar(municipalidadId: string, id: string, avance: AvanceCargaCsv): Promise<boolean>;
  /** Cierra la carga y borra el contenido. */
  terminar(
    municipalidadId: string,
    id: string,
    estado: 'terminada' | 'fallida',
    en: Date,
  ): Promise<boolean>;
  /** `guardar_obras_lote` con la credencial de la funcionaria (un resultado por fila). */
  guardarLote(
    actor: ActorPanel,
    municipalidadId: string,
    filas: readonly FilaLoteObras[],
  ): Promise<readonly ResultadoFilaLote[]>;
}

export interface ContadorLimites {
  /** Suma uno al sujeto (HMAC en hexadecimal, nunca una IP) en la ventana y devuelve la cuenta. */
  contar(sujeto: string, ventana: Date): Promise<number>;
}

export interface EventoHecho {
  readonly municipalidadId: string;
  /** `clave_idempotencia` (D-110). */
  readonly clave: string;
  /** `CuerpoEvento` del dominio. */
  readonly cuerpo: Readonly<Record<string, unknown>>;
}

export interface RepositorioEventosHechos {
  /** `revisada → aprobada` y el evento `captura.aprobada` en una sola acción. `false` si ya no aplica. */
  aprobarCapturaConEvento(
    actor: ActorPanel,
    captura: { readonly id: string; readonly objeto: string; readonly moderadaEn: Date },
    evento: EventoHecho,
  ): Promise<boolean>;
  /** Alta o cambio de estado de un punto y el evento `punto.actualizado`. `false` si no aplica. */
  guardarPuntoConEvento(
    actor: ActorPanel,
    punto: {
      readonly id: string;
      readonly obraId: string;
      readonly codigo: string;
      readonly nombrePublico: string;
      readonly lat: number;
      readonly lng: number;
      readonly radioM: number;
      readonly rumboRef: number;
      readonly inclinacionRef: number;
      readonly estado: string;
    },
    evento: EventoHecho,
  ): Promise<boolean>;
  /**
   * Ids de `eventos_salida` de esas claves de idempotencia (los eventos que dejaron los hechos),
   * para avisar a la cola de envíos. Las claves que no existen no aparecen.
   */
  idsDeEventos(claves: readonly string[]): Promise<readonly string[]>;
}

/** Un punto activo de una obra visible, con lo que hace falta para saber si lleva días sin fotos. */
export interface PuntoActivoParaAviso {
  readonly puntoId: string;
  readonly obraId: string;
  readonly municipalidadId: string;
  readonly cui: string;
  readonly codigo: string;
  readonly nombrePublico: string;
  /** Cuándo se creó el punto: la referencia si nunca tuvo fotos aprobadas. */
  readonly creadoEn: Date;
  /** Última foto aprobada; `null` si nunca tuvo. */
  readonly ultimaFotoEn: Date | null;
  /** Hay un aviso vigente: no se vuelve a avisar hasta que se apruebe otra foto. */
  readonly avisado: boolean;
  /** Eventos `punto.sin_fotos` ya emitidos para este punto (el siguiente es `+ 1`). */
  readonly avisosEmitidos: number;
}

export interface ObraVisibleParaEvento {
  readonly obraId: string;
  readonly municipalidadId: string;
  readonly cui: string;
}

/** Un evento que no nace de una acción del panel, sino del cron (`punto.sin_fotos`, `resumen.semanal`). */
export interface EventoProgramado extends EventoHecho {
  readonly tipo: 'punto.sin_fotos' | 'resumen.semanal';
  readonly obraId: string;
  readonly puntoId: string | null;
  /** Solo `punto.sin_fotos`: deja el aviso del punto con este número. */
  readonly nAviso?: number;
}

/** Lo que leen y escriben las tareas de cron de los eventos (008 D-129). Solo como servicio. */
export interface RepositorioEventosProgramados {
  puntosActivos(): Promise<readonly PuntoActivoParaAviso[]>;
  obrasVisibles(): Promise<readonly ObraVisibleParaEvento[]>;
  /** Escribe el evento y, si trae `aviso`, el aviso del punto. Devuelve el id, o `null` si la clave ya existía. */
  emitir(evento: EventoProgramado): Promise<string | null>;
  /** Borra los contadores de límites de ventanas anteriores a `antes`. Devuelve cuántos. */
  limpiarContadores(antes: Date): Promise<number>;
}

// ---------------------------------------------------------------------------------------------
// Configuración y operación de la instalación (009; research.md D-131 a D-146). Los repositorios
// van aparte para no obligar a quien ya implementa los demás; los adaptadores de cada nube
// implementan los tres. Las altas, la auditoría de la instalación y la conservación corren como
// servicio (`service_role`) después de que el servidor comprueba la sesión; la configuración y las
// lecturas del operador corren con la credencial del actor, para que la RLS decida (D-136, D-143).

export type EstadoOperadorInstalacion = 'invitado' | 'activo' | 'de_baja';

/** Operador de la instalación (data-model.md `operadores`). Nunca lleva datos de acceso. */
export interface OperadorPanel {
  readonly id: string;
  readonly correo: string;
  readonly nombre: string;
  readonly estado: EstadoOperadorInstalacion;
  /** Lo pone el servidor tras verificar TOTP y guardar los códigos; el reinicio lo vuelve a `null`. */
  readonly factorConfirmadoEn: Date | null;
  /** `null` solo para el operador que creó el comando de instalación. */
  readonly invitadoPor: string | null;
  readonly creadoEn: Date;
  readonly bajaEn: Date | null;
}

export interface NuevoOperador {
  /** El `auth.uid()` de la cuenta que creó la identidad. */
  readonly id: string;
  readonly correo: string;
  readonly nombre: string;
  readonly invitadoPor: string | null;
  readonly creadoEn: Date;
}

/** `false`: ya existe un operador con ese id o ese correo, o el id es de una funcionaria. */
export type ResultadoAltaOperador = 'ok' | 'correo_repetido' | 'id_repetido' | 'es_funcionaria';
export type ResultadoBajaOperador = 'ok' | 'ultimo_operador' | 'no_encontrado' | 'ya_de_baja';

/** Aviso de alta de un operador nuevo a los demás operadores activos (FR-023). */
export interface AvisoOperador {
  readonly id: string;
  readonly destinatarioId: string;
  readonly operadorNuevoId: string;
  readonly operadorNuevoNombre: string;
  readonly creadoEn: Date;
  readonly vistoEn: Date | null;
}

export interface MunicipalidadOperacion {
  readonly id: string;
  readonly nombre: string;
  readonly pais: string;
  readonly esDemostracion: boolean;
}

/** Lo único que el operador ve de una administradora (`v_operacion_administradoras`, US3-2). */
export interface AdministradoraOperacion {
  readonly id: string;
  readonly municipalidadId: string;
  readonly nombre: string;
  readonly correo: string;
  readonly estado: 'invitado' | 'activo' | 'de_baja';
}

export interface FichaMunicipalidad extends MunicipalidadOperacion {
  readonly administradoras: readonly AdministradoraOperacion[];
}

export interface NuevaMunicipalidad {
  readonly nombre: string;
  readonly pais: string;
  readonly demostracion: boolean;
}

export type ResultadoCrearMunicipalidad =
  | { readonly tipo: 'creada'; readonly municipalidad: MunicipalidadOperacion }
  /** `municipalidades_una_demostracion` (US2-4). */
  | { readonly tipo: 'demostracion_existente' }
  | { readonly tipo: 'pais_desconocido' };

/** La marca de demostración no cambia nunca, tampoco con `service_role` (US2-5). */
export type ResultadoMarcaDemostracion = 'rechazada' | 'sin_cambio' | 'no_encontrada';

export interface NuevaAdministradora {
  /** El `auth.uid()` de la cuenta que creó la identidad. */
  readonly id: string;
  readonly correo: string;
  readonly nombre: string;
}

export type ResultadoPrimeraAdministradora =
  'ok' | 'ya_tiene_administradora' | 'correo_de_operador' | 'municipalidad_no_encontrada';

/** Acciones de data-model.md `auditoria_instalacion`. */
export type AccionAuditoriaInstalacion =
  | 'operador.instalado'
  | 'operador.invitado'
  | 'operador.activado'
  | 'operador.baja'
  | 'operador.baja_rechazada'
  | 'operador.factor_reiniciado'
  | 'municipalidad.creada'
  | 'municipalidad.mapa_vinculado'
  | 'municipalidad.mapa_desvinculado'
  | 'municipalidad.marca_rechazada'
  | 'administradora.invitada'
  | 'administradora.factor_reiniciado'
  | 'configuracion.cambiada'
  | 'configuracion.restablecida'
  | 'configuracion.ajustada'
  | 'acceso.rechazado';

/** Canales de verificación del reinicio de una administradora (D-137). */
export type CanalVerificacionReinicio = 'telefono_institucional' | 'presencial' | 'oficio';

export interface EntradaAuditoriaInstalacionNueva {
  /** `null` en una acción del comando de instalación o tras anonimizar. */
  readonly operadorId: string | null;
  readonly operadorNombre: string | null;
  readonly accion: AccionAuditoriaInstalacion;
  readonly municipalidadId?: string | null;
  readonly objetivoTipo: string;
  readonly objetivoId: string;
  /** 10 a 280 caracteres; obligatorio en los reinicios de factor. */
  readonly motivo?: string | null;
  readonly canalVerificacion?: CanalVerificacionReinicio | null;
  readonly detalle?: Readonly<Record<string, unknown>>;
  readonly creadaEn: Date;
  readonly anonimizarEn: Date;
}

export interface EntradaAuditoriaInstalacion extends Omit<
  EntradaAuditoriaInstalacionNueva,
  'detalle' | 'municipalidadId'
> {
  readonly id: string;
  readonly municipalidadId: string | null;
  readonly detalle: Readonly<Record<string, unknown>>;
}

export interface PaginaAuditoriaInstalacion {
  readonly entradas: readonly EntradaAuditoriaInstalacion[];
  /** Cursor opaco de la página siguiente; `null` en la última. */
  readonly siguiente: string | null;
}

export interface FiltrosAuditoriaInstalacion {
  readonly accion?: AccionAuditoriaInstalacion;
  readonly municipalidadId?: string;
}

/**
 * Quien llama a la base con su propia credencial para que la RLS decida (D-136). Sin `actor`, las
 * lecturas del operador corren como servicio con el filtro explícito.
 */
export interface ActorOperacion {
  readonly id: string;
  readonly credencial?: string;
}

export interface RepositorioOperacion {
  // Operadores
  listarOperadores(): Promise<readonly OperadorPanel[]>;
  operador(id: string): Promise<OperadorPanel | undefined>;
  crearOperador(nuevo: NuevoOperador): Promise<ResultadoAltaOperador>;
  /** `invitado → activo`. `false` si no estaba `invitado`. */
  activarOperador(id: string): Promise<boolean>;
  /** Pone o quita (`null`) `factor_confirmado_en`. `false` si el operador no existe. */
  confirmarFactor(id: string, en: Date | null): Promise<boolean>;
  /** El disparador `operadores_ultimo_activo` rechaza al último activo (FR-024, SC-008). */
  darDeBajaOperador(id: string, ahora: Date): Promise<ResultadoBajaOperador>;

  // Avisos de alta (FR-023)
  /** Un aviso por cada otro operador activo; devuelve cuántos creó. */
  avisarAltaOperador(operadorNuevoId: string, ahora: Date): Promise<number>;
  avisosPendientes(operadorId: string, actor?: ActorOperacion): Promise<readonly AvisoOperador[]>;
  /** `false` si no es suyo o ya estaba visto. */
  marcarAvisoVisto(
    operadorId: string,
    avisoId: string,
    ahora: Date,
    actor?: ActorOperacion,
  ): Promise<boolean>;

  mapaMunicipalidad(id: string): Promise<EstadoMapa | undefined>;
  vincularMapa(id: string, datos: DatosMapa): Promise<MapaVinculado | undefined>;
  quitarMapa(id: string): Promise<boolean>;
  areasDeObras(id: string): Promise<readonly unknown[]>;

  // Municipalidades y administradoras (D-136, D-137)
  crearMunicipalidad(
    datos: NuevaMunicipalidad,
    operador: { readonly id: string; readonly nombre: string },
    ahora: Date,
  ): Promise<ResultadoCrearMunicipalidad>;
  listarMunicipalidades(): Promise<readonly MunicipalidadOperacion[]>;
  fichaMunicipalidad(id: string, actor?: ActorOperacion): Promise<FichaMunicipalidad | undefined>;
  /** Intenta cambiar la marca; la base la rechaza siempre (US2-5). */
  cambiarMarcaDemostracion(
    municipalidadId: string,
    esDemostracion: boolean,
  ): Promise<ResultadoMarcaDemostracion>;
  /** Alta de la primera administradora (`funcionarios` y `roles_funcionario`); solo si no hay ninguna activa. */
  crearPrimeraAdministradora(
    municipalidadId: string,
    datos: NuevaAdministradora,
    asignadoPor: string,
    ahora: Date,
  ): Promise<ResultadoPrimeraAdministradora>;
  contarAdministradorasActivas(municipalidadId: string): Promise<number>;

  // Auditoría
  agregarAuditoriaInstalacion(entrada: EntradaAuditoriaInstalacionNueva): Promise<void>;
  paginaAuditoriaInstalacion(
    filtros: FiltrosAuditoriaInstalacion,
    cursor: string | null,
    limite: number,
    actor?: ActorOperacion,
  ): Promise<PaginaAuditoriaInstalacion>;
  /** Las entradas de `auditoria` que escribió ese operador en una municipalidad (FR-006). */
  auditoriaMunicipalPropia(
    operadorId: string,
    municipalidadId: string,
    actor?: ActorOperacion,
  ): Promise<readonly EntradaAuditoria[]>;
  /** Escribe en la auditoría de la municipalidad (FR-006: toda acción sobre una municipalidad deja dos). */
  auditarMunicipal(entrada: EntradaAuditoriaNueva): Promise<void>;
}

// --- Configuración ---

export type NivelConfiguracion = 'instalacion' | 'municipalidad' | 'obra' | 'punto';

/** Dónde se lee o escribe: la instalación no lleva ids; los demás niveles llevan el suyo. */
export interface AmbitoConfiguracion {
  readonly municipalidadId?: string;
  readonly obraId?: string;
  readonly puntoId?: string;
}

/** Motivos de D-140: el prefijo estable del disparador `validar_valor_parametro`. */
export type MotivoFijar =
  | 'fuera_de_rango'
  | 'menos_privado'
  | 'nivel_no_autorizado'
  | 'solo_codigo'
  | 'version_cambiada'
  | 'sin_permiso'
  | 'maximo_bajo_activos'
  | 'tipo'
  | 'valor_no_permitido'
  | 'clave_desconocida'
  | 'ambito_incoherente';

export type ResultadoFijar =
  /** `version`: opaca, para `If-Match` en el siguiente cambio de ese valor; `null` si se volvió al heredado. */
  | { readonly ok: true; readonly version: string | null }
  | {
      readonly ok: false;
      readonly motivo: MotivoFijar;
      /** El rango que llega a ese nivel, para que la pantalla lo diga (US5-3). */
      readonly rango?: { readonly min: number; readonly max: number };
    };

/** `contracts/configuracion.openapi.yaml` `ParametroResuelto`. */
export interface ParametroResueltoPanel {
  readonly clave: string;
  readonly tipo: 'entero' | 'decimal' | 'texto';
  readonly unidad: string;
  readonly vigente: number | string;
  readonly origen: 'codigo' | 'pais' | 'instalacion' | 'municipalidad' | 'obra' | 'punto';
  readonly valorPropio: number | string | null;
  /** Rango permitido para este nivel (catálogo ∩ estrechamientos de arriba), o la lista de un texto. */
  readonly rango:
    { readonly min: number; readonly max: number } | { readonly permitidos: readonly string[] };
  readonly rangoAbajo: { readonly min: number; readonly max: number } | null;
  readonly privacidad: 'solo_bajar' | 'solo_subir' | null;
  readonly cambiaDesde: 'pais' | 'instalacion' | 'municipalidad' | 'obra' | 'solo_codigo';
  /** Lo que admite el catálogo en ese nivel; el servidor lo reduce según el rol de la sesión. */
  readonly puedeCambiar: boolean;
  readonly ajustado: boolean;
  readonly version: string | null;
}

/** Una municipalidad cuyo valor propio un estrechamiento acaba de ajustar (D-139). */
export interface AfectadaPorEstrechamiento {
  readonly municipalidadId: string;
  readonly nivel: NivelConfiguracion;
  readonly obraId: string | null;
  readonly puntoId: string | null;
  readonly valorPropio: number | string;
  readonly vigente: number | string;
}

export interface RepositorioConfiguracion {
  /** El catálogo entero de un nivel con su valor vigente, origen y rango, en un solo pedido. */
  resueltos(
    actor: ActorOperacion,
    nivel: NivelConfiguracion,
    ambito: AmbitoConfiguracion,
  ): Promise<readonly ParametroResueltoPanel[]>;
  /** Fija (o reemplaza) el valor del nivel; `version` es la que leyó el actor, para detectar otro cambio. */
  fijar(
    actor: ActorOperacion,
    nivel: NivelConfiguracion,
    ambito: AmbitoConfiguracion,
    clave: string,
    valor: number | string,
    rangoAbajo?: { readonly min: number; readonly max: number },
    version?: string | null,
  ): Promise<ResultadoFijar>;
  /** Borra el valor propio del nivel: rige el heredado. */
  volverAlHeredado(
    actor: ActorOperacion,
    nivel: NivelConfiguracion,
    ambito: AmbitoConfiguracion,
    clave: string,
    version?: string | null,
  ): Promise<ResultadoFijar>;
  /**
   * Los valores propios de los niveles de abajo que el valor vigente de `nivel` acaba de ajustar
   * (como servicio: el estrechamiento cruza municipalidades; D-139).
   */
  afectadasPorEstrechamiento(
    clave: string,
    nivel: NivelConfiguracion,
  ): Promise<readonly AfectadaPorEstrechamiento[]>;
}

// --- Conservación de fotos (D-143) ---

export type PlazoConservacion = 'cuarentena' | 'tras_cierre';

export interface CapturaVencida {
  readonly capturaId: string;
  readonly obraId: string;
  /** De quién es la obra: la auditoría del borrado (FR-020) va a su municipalidad. */
  readonly municipalidadId: string;
  readonly plazo: PlazoConservacion;
  readonly objeto: string;
}

export interface RepositorioConservacion {
  /** Las capturas que vencieron a `ahora`, las más antiguas primero, hasta `limite`. */
  vencidas(ahora: Date, limite: number): Promise<readonly CapturaVencida[]>;
  /**
   * Borra la captura en este orden: versiones reducidas (objetos y filas), objeto original
   * (`AlmacenFotos.borrar`, también el de `cuarentena/` o `revisadas/` que quede) y la fila.
   * Cada paso es idempotente: una caída a la mitad la termina la siguiente corrida. `false` si
   * la captura ya no existía.
   */
  borrarCaptura(capturaId: string): Promise<boolean>;
  /** Una fila por obra y plazo en `borrados_por_plazo`, para el aviso del time-lapse (US7-2). */
  registrarBorrado(
    obraId: string,
    plazo: PlazoConservacion,
    cantidad: number,
    ahora: Date,
  ): Promise<void>;
}

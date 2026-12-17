/**
 * Batería de contrato por puerto (001/research.md D-14; T018). Cada función recibe una fábrica
 * de adaptador y corre las mismas pruebas contra memoria, Docker y, a mano, la nube. Los datos que
 * escribe son siempre de prueba y únicos por corrida, para poder repetirla en `preview`.
 */
import { describe, expect, it } from 'vitest';
import type {
  AlmacenFotos,
  GrupoSospechoso,
  HuellaOpinion,
  NuevaCaptura,
  NuevaOpinion,
  ProveedorClaves,
  RegistroCron,
  RepositorioCapturas,
  RepositorioGrupos,
  RepositorioHuellas,
  RepositorioOpiniones,
  RepositorioPuntos,
  OrigenPedido,
  IdentidadFuncionarios,
  RepositorioTemas,
  SubidaFirmada,
  Tema,
  TipoFoto,
} from '@obravecina/ports';

export interface OpcionesBateria {
  /** Saltar la batería, por ejemplo si faltan las variables de la nube. */
  readonly saltar?: boolean;
  /** Tiempo máximo de cada prueba, en milisegundos (la nube tarda más que la memoria). */
  readonly tiempoMs?: number;
}

/** Opciones de cada prueba: el tiempo máximo, si la batería lo fija. */
export function opcionesDePrueba(opciones: OpcionesBateria): { timeout?: number } {
  return opciones.tiempoMs === undefined ? {} : { timeout: opciones.tiempoMs };
}

function bytes(a: Uint8Array | undefined): number[] | undefined {
  return a ? Array.from(a) : undefined;
}

function hexAlAzar(n: number): string {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------------------------------------

export interface ContextoPuntos {
  readonly repo: RepositorioPuntos;
  /** Código de un punto que existe en el almacén. */
  readonly codigoExistente: string;
}

export function probarRepositorioPuntos(
  nombre: string,
  preparar: () => Promise<ContextoPuntos>,
  opciones: OpcionesBateria = {},
): void {
  describe.skipIf(opciones.saltar)(`RepositorioPuntos: ${nombre}`, () => {
    it(
      'encuentra un punto por su código, con todos sus campos',
      opcionesDePrueba(opciones),
      async () => {
        const { repo, codigoExistente } = await preparar();
        const punto = await repo.porCodigo(codigoExistente);
        expect(punto?.codigo).toBe(codigoExistente);
        expect(typeof punto?.lat).toBe('number');
        expect(typeof punto?.lng).toBe('number');
        expect(['activo', 'inactivo']).toContain(punto?.estado);
      },
    );

    it('un código que no existe da undefined', opcionesDePrueba(opciones), async () => {
      const { repo } = await preparar();
      expect(await repo.porCodigo(`NO${hexAlAzar(3)}`)).toBeUndefined();
      expect(await repo.fichaPublica(`NO${hexAlAzar(3)}`)).toBeUndefined();
    });

    it('da la ficha pública del punto, con su obra', opcionesDePrueba(opciones), async () => {
      const { repo, codigoExistente } = await preparar();
      const punto = await repo.porCodigo(codigoExistente);
      const ficha = await repo.fichaPublica(codigoExistente);
      expect(ficha).toMatchObject({
        codigo: codigoExistente,
        nombrePublico: punto?.nombrePublico,
        lat: punto?.lat,
        lng: punto?.lng,
        radioM: punto?.radioM,
        estado: punto?.estado,
      });
      expect(['activa', 'terminada']).toContain(ficha?.obraEstado);
      expect(typeof ficha?.obraNombre).toBe('string');
      if (punto?.fotoReferenciaId) {
        expect(ficha?.siluetaObjeto).toBe(`reducidas/${punto.fotoReferenciaId}-silueta.webp`);
      } else {
        expect(ficha?.siluetaObjeto).toBeNull();
      }
    });
  });
}

// ---------------------------------------------------------------------------------------------

export interface ContextoCapturas {
  readonly repo: RepositorioCapturas;
  /** Id de un punto que existe, para la llave foránea. */
  readonly puntoId: string;
}

function nuevaCaptura(puntoId: string): NuevaCaptura {
  return {
    puntoId,
    capturadaEn: new Date(Math.floor(Date.now() / 1000) * 1000),
    modoGuia: 'completa',
    capturaManual: false,
    ubicacionImprecisa: false,
    // 43 caracteres en base64url, como el HMAC de D-07.
    idAnonimoDia: `p${hexAlAzar(21)}`,
    objeto: `cuarentena/prueba-${hexAlAzar(8)}.webp`,
    enviadaDesdeCola: false,
    enviadaEn: new Date(Math.floor(Date.now() / 1000) * 1000),
  };
}

export function probarRepositorioCapturas(
  nombre: string,
  preparar: () => Promise<ContextoCapturas>,
  opciones: OpcionesBateria = {},
): void {
  const t = opcionesDePrueba(opciones);
  describe.skipIf(opciones.saltar)(`RepositorioCapturas: ${nombre}`, () => {
    it('FR-017: reserva una captura en estado reservada y la devuelve igual', t, async () => {
      const { repo, puntoId } = await preparar();
      const datos = nuevaCaptura(puntoId);
      const r = await repo.reservar(datos);
      if (!r.ok) throw new Error('la primera reserva debía pasar');
      expect(r.captura).toMatchObject({ ...datos, estado: 'reservada' });
      expect(r.captura.capturadaEn.getTime()).toBe(datos.capturadaEn.getTime());
      expect(await repo.obtener(r.captura.id)).toEqual(r.captura);
    });

    it('FR-017: la segunda del mismo teléfono, punto y día da ya_capturado_hoy', t, async () => {
      const { repo, puntoId } = await preparar();
      const datos = nuevaCaptura(puntoId);
      expect((await repo.reservar(datos)).ok).toBe(true);
      const otra = { ...datos, objeto: `cuarentena/prueba-${hexAlAzar(8)}.webp` };
      expect(await repo.reservar(otra)).toEqual({ ok: false, motivo: 'ya_capturado_hoy' });
      expect((await repo.reservar(nuevaCaptura(puntoId))).ok).toBe(true);
    });

    it('cambia de estado solo desde el estado esperado', t, async () => {
      const { repo, puntoId } = await preparar();
      const r = await repo.reservar(nuevaCaptura(puntoId));
      if (!r.ok) throw new Error('la reserva debía pasar');
      expect(await repo.cambiarEstado(r.captura.id, 'reservada', 'en_cuarentena')).toBe(true);
      expect(await repo.cambiarEstado(r.captura.id, 'reservada', 'vencida')).toBe(false);
      expect((await repo.obtener(r.captura.id))?.estado).toBe('en_cuarentena');
    });

    it('FR-018: guarda si vino de la cola y cuándo llegó', t, async () => {
      const { repo, puntoId } = await preparar();
      const datos = { ...nuevaCaptura(puntoId), enviadaDesdeCola: true };
      const r = await repo.reservar(datos);
      if (!r.ok) throw new Error('la reserva debía pasar');
      expect(r.captura.enviadaDesdeCola).toBe(true);
      expect(r.captura.enviadaEn.getTime()).toBe(datos.enviadaEn.getTime());
    });

    it('encuentra la captura por punto e id anónimo del día', t, async () => {
      const { repo, puntoId } = await preparar();
      const datos = nuevaCaptura(puntoId);
      const r = await repo.reservar(datos);
      if (!r.ok) throw new Error('la reserva debía pasar');
      expect((await repo.delIdAnonimo(puntoId, datos.idAnonimoDia))?.id).toBe(r.captura.id);
      expect(await repo.delIdAnonimo(puntoId, `p${hexAlAzar(21)}`)).toBeUndefined();
    });

    it('vence solo las reservas que llegaron antes del corte', t, async () => {
      const { repo, puntoId } = await preparar();
      // Un corte en el año 2000: contra `preview` no vence ninguna reserva real.
      const corte = new Date(Date.UTC(2000, 0, 1));
      const vieja = await repo.reservar({
        ...nuevaCaptura(puntoId),
        enviadaEn: new Date(corte.getTime() - 1000),
      });
      const nueva = await repo.reservar(nuevaCaptura(puntoId));
      if (!vieja.ok || !nueva.ok) throw new Error('las reservas debían pasar');
      expect(await repo.vencerReservas(corte)).toBeGreaterThanOrEqual(1);
      expect((await repo.obtener(vieja.captura.id))?.estado).toBe('vencida');
      expect((await repo.obtener(nueva.captura.id))?.estado).toBe('reservada');
    });

    it('una captura que no existe: obtener da undefined y cambiarEstado da false', t, async () => {
      const { repo } = await preparar();
      const id = crypto.randomUUID();
      expect(await repo.obtener(id)).toBeUndefined();
      expect(await repo.cambiarEstado(id, 'reservada', 'vencida')).toBe(false);
    });
  });
}

// ---------------------------------------------------------------------------------------------

export interface ContextoFotos {
  readonly almacen: AlmacenFotos;
  /** Sube un archivo con el POST firmado, como lo haría el teléfono. `true` si se aceptó. */
  subir(subida: SubidaFirmada, contenido: Uint8Array, tipo: TipoFoto): Promise<boolean>;
  /** Descarga con la URL firmada de lectura. Por defecto, `fetch`. */
  descargar?(url: string): Promise<Uint8Array | undefined>;
}

async function descargarConFetch(url: string): Promise<Uint8Array | undefined> {
  const r = await fetch(url);
  return r.ok ? new Uint8Array(await r.arrayBuffer()) : undefined;
}

const LIMITE_PRUEBA_BYTES = 1024;
const VIGENCIA_PRUEBA_S = 60;

export function probarAlmacenFotos(
  nombre: string,
  preparar: () => Promise<ContextoFotos>,
  opciones: OpcionesBateria = {},
): void {
  const t = opcionesDePrueba(opciones);
  const objeto = () => `cuarentena/prueba-${hexAlAzar(8)}.webp`;
  const pedido = (o: string) => ({
    objeto: o,
    tipo: 'image/webp' as const,
    maxBytes: LIMITE_PRUEBA_BYTES,
    vigenciaS: VIGENCIA_PRUEBA_S,
  });

  describe.skipIf(opciones.saltar)(`AlmacenFotos: ${nombre}`, () => {
    it('firma una subida que vence según vigenciaS', t, async () => {
      const { almacen } = await preparar();
      const antes = Date.now();
      const subida = await almacen.prepararSubida(pedido(objeto()));
      expect(subida.url.length).toBeGreaterThan(0);
      const vence = subida.expiraEn.getTime();
      expect(vence).toBeGreaterThanOrEqual(antes + VIGENCIA_PRUEBA_S * 1000 - 1000);
      expect(vence).toBeLessThanOrEqual(Date.now() + VIGENCIA_PRUEBA_S * 1000 + 1000);
    });

    it('acepta un archivo dentro del límite y después lo lee igual', t, async () => {
      const { almacen, subir } = await preparar();
      const o = objeto();
      const contenido = crypto.getRandomValues(new Uint8Array(LIMITE_PRUEBA_BYTES / 2));
      expect(await subir(await almacen.prepararSubida(pedido(o)), contenido, 'image/webp')).toBe(
        true,
      );
      expect(await almacen.existe(o)).toBe(true);
      expect(bytes(await almacen.leer(o))).toEqual(bytes(contenido));
    });

    it('D-08: da una URL firmada de lectura que devuelve el objeto', t, async () => {
      const ctx = await preparar();
      const o = objeto();
      const contenido = crypto.getRandomValues(new Uint8Array(LIMITE_PRUEBA_BYTES / 4));
      expect(
        await ctx.subir(await ctx.almacen.prepararSubida(pedido(o)), contenido, 'image/webp'),
      ).toBe(true);
      const url = await ctx.almacen.urlLectura(o, VIGENCIA_PRUEBA_S);
      expect(url).toMatch(/^https?:\/\//);
      const descargar = ctx.descargar ?? descargarConFetch;
      expect(bytes(await descargar(url))).toEqual(bytes(contenido));
      await expect(ctx.almacen.urlLectura('../fuera.webp', VIGENCIA_PRUEBA_S)).rejects.toThrow();
    });

    it('rechaza un archivo más grande que maxBytes', t, async () => {
      const { almacen, subir } = await preparar();
      const o = objeto();
      const grande = new Uint8Array(LIMITE_PRUEBA_BYTES + 1);
      expect(await subir(await almacen.prepararSubida(pedido(o)), grande, 'image/webp')).toBe(
        false,
      );
      expect(await almacen.existe(o)).toBe(false);
    });

    it('rechaza un archivo de otro tipo', t, async () => {
      const { almacen, subir } = await preparar();
      const o = objeto();
      const contenido = new Uint8Array(16);
      expect(await subir(await almacen.prepararSubida(pedido(o)), contenido, 'image/jpeg')).toBe(
        false,
      );
      expect(await almacen.existe(o)).toBe(false);
    });

    it('rechaza claves fuera de los prefijos de D-08 o con rutas relativas', t, async () => {
      const { almacen } = await preparar();
      for (const mala of ['otro/x.webp', 'x.webp', 'cuarentena/../aprobadas/x', 'cuarentena/']) {
        await expect(almacen.prepararSubida(pedido(mala))).rejects.toThrow();
      }
    });

    it('rechaza una subida con los campos firmados alterados', t, async () => {
      const { almacen, subir } = await preparar();
      const o = objeto();
      const subida = await almacen.prepararSubida(pedido(o));
      const alterados = Object.fromEntries(
        Object.entries(subida.campos).map(([campo, valor]) =>
          campo.toLowerCase() === 'key' || campo === 'Content-Type'
            ? [campo, valor]
            : [campo, `${valor}0`],
        ),
      );
      const contenido = new Uint8Array(16);
      expect(await subir({ ...subida, campos: alterados }, contenido, 'image/webp')).toBe(false);
      expect(await almacen.existe(o)).toBe(false);
    });

    it('rechaza una subida después de su vigencia', t, async () => {
      const { almacen, subir } = await preparar();
      const o = objeto();
      const subida = await almacen.prepararSubida({ ...pedido(o), vigenciaS: 1 });
      await new Promise((listo) => setTimeout(listo, 2_500));
      expect(await subir(subida, new Uint8Array(16), 'image/webp')).toBe(false);
      expect(await almacen.existe(o)).toBe(false);
    });

    it('un objeto que no existe: existe da false y leer da undefined', t, async () => {
      const { almacen } = await preparar();
      const o = objeto();
      expect(await almacen.existe(o)).toBe(false);
      expect(await almacen.leer(o)).toBeUndefined();
    });
  });
}

// ---------------------------------------------------------------------------------------------

export interface ContextoClaves {
  readonly proveedor: ProveedorClaves;
}

/** Un periodo con formato de día que no choca con los reales ni entre corridas. */
function periodoDePrueba(): string {
  const [a = 0, d = 0] = crypto.getRandomValues(new Uint16Array(2));
  const anio = 2100 + (a % 800);
  const dia = 1 + (d % 28);
  return `${anio}-01-${String(dia).padStart(2, '0')}`;
}

export function probarProveedorClaves(
  nombre: string,
  preparar: () => Promise<ContextoClaves>,
  opciones: OpcionesBateria = {},
): void {
  const t = opcionesDePrueba(opciones);
  const lejos = () => new Date(Date.UTC(3000, 0, 1));

  describe.skipIf(opciones.saltar)(`ProveedorClaves: ${nombre}`, () => {
    it('FR-017: da una clave de 32 bytes, la misma para el mismo ámbito y periodo', t, async () => {
      const { proveedor } = await preparar();
      const periodo = periodoDePrueba();
      const a = await proveedor.claveDelPeriodo('captura_dia', periodo, lejos());
      const b = await proveedor.claveDelPeriodo('captura_dia', periodo, lejos());
      expect(a.length).toBe(32);
      expect(bytes(b)).toEqual(bytes(a));
    });

    it('da claves distintas para otro periodo o para otro ámbito', t, async () => {
      const { proveedor } = await preparar();
      const p1 = periodoDePrueba();
      let p2 = periodoDePrueba();
      while (p2 === p1) p2 = periodoDePrueba();
      const a = await proveedor.claveDelPeriodo('captura_dia', p1, lejos());
      expect(bytes(await proveedor.claveDelPeriodo('captura_dia', p2, lejos()))).not.toEqual(
        bytes(a),
      );
      expect(bytes(await proveedor.claveDelPeriodo('huella_red_dia', p1, lejos()))).not.toEqual(
        bytes(a),
      );
    });

    it('dos pedidos a la vez del mismo periodo reciben la misma clave', t, async () => {
      const { proveedor } = await preparar();
      const periodo = periodoDePrueba();
      const [a, b] = await Promise.all([
        proveedor.claveDelPeriodo('opinion_semana', periodo, lejos()),
        proveedor.claveDelPeriodo('opinion_semana', periodo, lejos()),
      ]);
      expect(bytes(b)).toEqual(bytes(a));
    });

    it('borra las vencidas, y después el periodo recibe una clave nueva', t, async () => {
      const { proveedor } = await preparar();
      const periodo = periodoDePrueba();
      const ahora = new Date();
      const vieja = await proveedor.claveDelPeriodo(
        'propuesta_semana',
        periodo,
        new Date(ahora.getTime() - 1000),
      );
      expect(await proveedor.borrarVencidas(ahora)).toBeGreaterThanOrEqual(1);
      const nueva = await proveedor.claveDelPeriodo('propuesta_semana', periodo, lejos());
      expect(bytes(nueva)).not.toEqual(bytes(vieja));
    });
  });
}

// ---------------------------------------------------------------------------------------------

export interface ContextoCron {
  readonly registro: RegistroCron;
}

const HORA_MS = 3_600_000;

/**
 * Una ventana al azar entre 1900 y 1980: así la batería no toca las ventanas del cron real si
 * corre contra `preview`, ni siquiera al borrar las anteriores.
 */
function ventanaDePrueba(): Date {
  const horas = Math.floor(Math.random() * 80 * 365 * 24);
  return new Date(Date.UTC(1900, 0, 1) + horas * HORA_MS);
}

function tareaDePrueba(): string {
  return `prueba_${hexAlAzar(6)}`;
}

export function probarRegistroCron(
  nombre: string,
  preparar: () => Promise<ContextoCron>,
  opciones: OpcionesBateria = {},
): void {
  const t = opcionesDePrueba(opciones);

  describe.skipIf(opciones.saltar)(`RegistroCron: ${nombre}`, () => {
    it('cuenta las llamadas de cada ventana por separado', t, async () => {
      const { registro } = await preparar();
      const ventana = ventanaDePrueba();
      expect(await registro.registrarLlamada(ventana)).toBe(1);
      expect(await registro.registrarLlamada(ventana)).toBe(2);
      expect(await registro.registrarLlamada(new Date(ventana.getTime() + HORA_MS))).toBe(1);
    });

    it(
      'reserva una tarea una sola vez por ventana, también si dos llegan a la vez',
      t,
      async () => {
        const { registro } = await preparar();
        const ventana = ventanaDePrueba();
        const tarea = tareaDePrueba();
        const resultados = await Promise.all([
          registro.reservarTarea(tarea, ventana),
          registro.reservarTarea(tarea, ventana),
        ]);
        expect(resultados.filter(Boolean)).toHaveLength(1);
        expect(await registro.reservarTarea(tarea, ventana)).toBe(false);
        expect(await registro.reservarTarea(tarea, new Date(ventana.getTime() + HORA_MS))).toBe(
          true,
        );
        expect(await registro.reservarTarea(tareaDePrueba(), ventana)).toBe(true);
      },
    );

    it('una tarea liberada se puede reservar otra vez', t, async () => {
      const { registro } = await preparar();
      const ventana = ventanaDePrueba();
      const tarea = tareaDePrueba();
      expect(await registro.reservarTarea(tarea, ventana)).toBe(true);
      await registro.liberarTarea(tarea, ventana);
      expect(await registro.reservarTarea(tarea, ventana)).toBe(true);
    });

    it('borra las ventanas anteriores, no la indicada', t, async () => {
      const { registro } = await preparar();
      const vieja = ventanaDePrueba();
      const actual = new Date(vieja.getTime() + HORA_MS);
      const tarea = tareaDePrueba();
      await registro.registrarLlamada(vieja);
      await registro.registrarLlamada(actual);
      await registro.reservarTarea(tarea, vieja);
      await registro.reservarTarea(tarea, actual);
      await registro.borrarAnteriores(actual);
      expect(await registro.registrarLlamada(vieja)).toBe(1);
      expect(await registro.registrarLlamada(actual)).toBe(2);
      expect(await registro.reservarTarea(tarea, vieja)).toBe(true);
      expect(await registro.reservarTarea(tarea, actual)).toBe(false);
    });
  });
}

// ---------------------------------------------------------------------------------------------
// Opinión (003, T004). Los datos guardados no llevan token, captura ni dirección de red.

export interface ContextoTemas {
  readonly repo: RepositorioTemas;
  readonly municipalidadId: string;
}

function temaDePrueba(municipalidadId: string, orden: number, estado: Tema['estado']): Tema {
  return {
    id: crypto.randomUUID(),
    municipalidadId,
    textoEs: `Tema ${orden}`,
    textoEn: `Topic ${orden}`,
    orden,
    estado,
  };
}

export function probarRepositorioTemas(
  nombre: string,
  preparar: () => Promise<ContextoTemas>,
  opciones: OpcionesBateria = {},
): void {
  const t = opcionesDePrueba(opciones);
  describe.skipIf(opciones.saltar)(`RepositorioTemas: ${nombre}`, () => {
    it('FR-005: lista solo los temas activos, en orden', t, async () => {
      const { repo, municipalidadId } = await preparar();
      const tarde = temaDePrueba(municipalidadId, 2, 'activo');
      const temprano = temaDePrueba(municipalidadId, 1, 'activo');
      const retirado = temaDePrueba(municipalidadId, 3, 'retirado');
      await repo.guardar(tarde);
      await repo.guardar(temprano);
      await repo.guardar(retirado);
      const activos = await repo.activosDe(municipalidadId);
      expect(activos.map((tema) => tema.id)).toEqual([temprano.id, tarde.id]);
      expect(activos.every((tema) => tema.estado === 'activo')).toBe(true);
      expect(activos[0]).toMatchObject({ textoEs: temprano.textoEs, textoEn: temprano.textoEn });
    });

    it('FR-005: otra municipalidad no ve estos temas', t, async () => {
      const { repo, municipalidadId } = await preparar();
      await repo.guardar(temaDePrueba(municipalidadId, 1, 'activo'));
      expect(await repo.activosDe(crypto.randomUUID())).toEqual([]);
    });
  });
}

export interface ContextoOpiniones {
  readonly repo: RepositorioOpiniones;
  readonly puntoId: string;
  readonly obraId: string;
}

function nuevaOpinion(puntoId: string, obraId: string): NuevaOpinion {
  return {
    puntoId,
    obraId,
    semana: '2026-12-14',
    calificacion: 4,
    temas: [],
    comentario: null,
    comentarioTuvoOcultamiento: false,
    estadoComentario: null,
    idAnonimoSemana: `s${hexAlAzar(21)}`,
  };
}

export function probarRepositorioOpiniones(
  nombre: string,
  preparar: () => Promise<ContextoOpiniones>,
  opciones: OpcionesBateria = {},
): void {
  const t = opcionesDePrueba(opciones);
  describe.skipIf(opciones.saltar)(`RepositorioOpiniones: ${nombre}`, () => {
    it('FR-006: guarda una opinión y rechaza la segunda con el mismo id semanal', t, async () => {
      const { repo, puntoId, obraId } = await preparar();
      const datos = nuevaOpinion(puntoId, obraId);
      const primera = await repo.registrar(datos);
      expect(primera.ok).toBe(true);
      if (!primera.ok) throw new Error('la primera opinión debía guardarse');
      expect(primera.opinion).toMatchObject({
        puntoId,
        obraId,
        semana: datos.semana,
        calificacion: 4,
        idAnonimoSemana: datos.idAnonimoSemana,
        estado: 'valida',
      });
      const segunda = await repo.registrar({ ...datos, calificacion: 1 });
      expect(segunda).toEqual({ ok: false, motivo: 'ya_opino_esta_semana' });
      expect(await repo.contarPorPunto(puntoId)).toBe(1);
    });

    it('FR-007: la fila guardada no tiene captura, token, IP ni huella de red', t, async () => {
      const { repo, puntoId, obraId } = await preparar();
      const r = await repo.registrar(nuevaOpinion(puntoId, obraId));
      if (!r.ok) throw new Error('la opinión debía guardarse');
      const guardada = await repo.obtener(r.opinion.id);
      expect(guardada).toBeDefined();
      const claves = Object.keys(guardada ?? {});
      for (const prohibida of [
        'capturaId',
        'captura_id',
        'token',
        'tokenDispositivo',
        'ip',
        'huellaRed',
        'huella_red',
      ]) {
        expect(claves).not.toContain(prohibida);
      }
      expect(JSON.stringify(guardada)).not.toMatch(/\b\d{1,3}(?:\.\d{1,3}){3}\b/);
    });

    it('FR-010: contarPorPunto cuenta las opiniones guardadas de ese punto', t, async () => {
      const { repo, puntoId, obraId } = await preparar();
      expect(await repo.contarPorPunto(puntoId)).toBe(0);
      expect((await repo.registrar(nuevaOpinion(puntoId, obraId))).ok).toBe(true);
      expect((await repo.registrar(nuevaOpinion(puntoId, obraId))).ok).toBe(true);
      expect(await repo.contarPorPunto(puntoId)).toBe(2);
      expect(await repo.contarPorPunto(crypto.randomUUID())).toBe(0);
    });
  });
}

export interface ContextoHuellas {
  readonly repo: RepositorioHuellas;
}

export function probarRepositorioHuellas(
  nombre: string,
  preparar: () => Promise<ContextoHuellas>,
  opciones: OpcionesBateria = {},
): void {
  const t = opcionesDePrueba(opciones);
  describe.skipIf(opciones.saltar)(`RepositorioHuellas: ${nombre}`, () => {
    it('FR-019: guarda la huella y la borra cuando vence, sin dirección en claro', t, async () => {
      const { repo } = await preparar();
      const opinionId = crypto.randomUUID();
      const huella: HuellaOpinion = {
        opinionId,
        huellaRed: `h${hexAlAzar(21)}`,
        idAnonimoSemana: `s${hexAlAzar(21)}`,
        borrarDespuesDe: new Date(Date.now() - 1000),
      };
      await repo.guardar(huella);
      expect(await repo.obtener(opinionId)).toMatchObject({
        opinionId,
        huellaRed: huella.huellaRed,
      });
      expect(JSON.stringify(await repo.obtener(opinionId))).not.toMatch(
        /\b\d{1,3}(?:\.\d{1,3}){3}\b/,
      );
      expect(await repo.borrarVencidas(new Date())).toBeGreaterThanOrEqual(1);
      expect(await repo.obtener(opinionId)).toBeUndefined();
    });
  });
}

export interface ContextoGrupos {
  readonly repo: RepositorioGrupos;
  readonly puntoId: string;
}

export function probarRepositorioGrupos(
  nombre: string,
  preparar: () => Promise<ContextoGrupos>,
  opciones: OpcionesBateria = {},
): void {
  const t = opcionesDePrueba(opciones);
  describe.skipIf(opciones.saltar)(`RepositorioGrupos: ${nombre}`, () => {
    it('FR-012: decidir reintegra o mantiene fuera y no borra el grupo', t, async () => {
      const { repo, puntoId } = await preparar();
      const grupo: GrupoSospechoso = {
        id: crypto.randomUUID(),
        puntoId,
        dia: '2026-12-16',
        calificacion: 2,
        temas: [],
        cantidad: 25,
        redes: 2,
        telefonos: 2,
        estado: 'separado',
        decididoPor: null,
        decididoEn: null,
      };
      const guardado = await repo.guardar(grupo);
      expect(guardado.estado).toBe('separado');
      expect(await repo.decidir(guardado.id, 'reintegrado', 'func-demo', new Date())).toBe(true);
      const despues = (await repo.delPunto(puntoId)).find((g) => g.id === guardado.id);
      expect(despues?.estado).toBe('reintegrado');
      expect(despues?.cantidad).toBe(25);
      expect(await repo.decidir(guardado.id, 'mantenido_fuera', 'func-demo', new Date())).toBe(
        true,
      );
      expect((await repo.delPunto(puntoId)).find((g) => g.id === guardado.id)?.estado).toBe(
        'mantenido_fuera',
      );
    });
  });
}

export interface ContextoOrigen {
  readonly origen: OrigenPedido;
  /** Encabezado que ese alojamiento usa para la IP del cliente. */
  readonly encabezado: string;
  readonly valor: string;
  readonly ipEsperada: string;
}

export function probarOrigenPedido(
  nombre: string,
  preparar: () => Promise<ContextoOrigen>,
  opciones: OpcionesBateria = {},
): void {
  const t = opcionesDePrueba(opciones);
  describe.skipIf(opciones.saltar)(`OrigenPedido: ${nombre}`, () => {
    it('FR-019: lee la IP del encabezado del alojamiento y no la inventa', t, async () => {
      const { origen, encabezado, valor, ipEsperada } = await preparar();
      const ip = origen.ipCliente({
        cabeceras: { get: (n) => (n.toLowerCase() === encabezado.toLowerCase() ? valor : null) },
      });
      expect(ip).toBe(ipEsperada);
      expect(ip).not.toContain(':443');
    });

    it('FR-019: sin el encabezado del alojamiento no hay IP', t, async () => {
      const { origen } = await preparar();
      expect(origen.ipCliente({ cabeceras: { get: () => null } })).toBeUndefined();
    });
  });
}

export interface ContextoIdentidad {
  readonly identidad: IdentidadFuncionarios;
  readonly funcionarioId: string;
  readonly correo: string;
  readonly contrasena: string;
  /** Código del segundo paso. Si falta, el inicio con contraseña basta para esta cuenta. */
  readonly codigo?: string;
  /** Duración con la que se abrió el adaptador, en segundos. */
  readonly duracionSesionSegundos: number;
  /** Avanza el reloj del adaptador, si el adaptador lo permite. */
  avanzar?(ms: number): void;
  /** Filas de sesión que el adaptador todavía guarda, si puede contarlas. */
  sesionesGuardadas?(): number;
}

function cabecerasCookie(cookie: string): { get(nombre: string): string | null } {
  return {
    get: (nombre) => (nombre.toLowerCase() === 'cookie' ? cookie : null),
  };
}

/**
 * Contrato de `IdentidadFuncionarios` (T007; FR-017, FR-034, FR-035). La sesión no trae rol,
 * IP ni navegador. El uso no alarga el vencimiento. La purga borra la fila vencida.
 */
export function probarIdentidadFuncionarios(
  nombre: string,
  preparar: () => Promise<ContextoIdentidad>,
  opciones: OpcionesBateria = {},
): void {
  const t = opcionesDePrueba(opciones);
  describe.skipIf(opciones.saltar)(`IdentidadFuncionarios: ${nombre}`, () => {
    it(
      'FR-034: la sesión trae inicio y vencimiento, y no trae rol, IP ni navegador',
      t,
      async () => {
        const ctx = await preparar();
        const inicio = await ctx.identidad.iniciarSesion(ctx.correo, ctx.contrasena, ctx.codigo);
        expect(inicio.tipo).toBe('sesion');
        if (inicio.tipo !== 'sesion') return;
        expect(inicio.sesion.funcionarioId).toBe(ctx.funcionarioId);
        expect(inicio.sesion.inicio).toBeInstanceOf(Date);
        expect(inicio.sesion.venceEn.getTime() - inicio.sesion.inicio.getTime()).toBe(
          ctx.duracionSesionSegundos * 1000,
        );
        expect(inicio.sesion).not.toHaveProperty('rol');
        expect(inicio.sesion).not.toHaveProperty('ip');
        expect(inicio.sesion).not.toHaveProperty('navegador');
        expect(inicio.sesion).not.toHaveProperty('userAgent');

        const leida = await ctx.identidad.sesion(cabecerasCookie(inicio.cookie));
        expect(leida?.funcionarioId).toBe(ctx.funcionarioId);
        expect(leida?.venceEn.getTime()).toBe(inicio.sesion.venceEn.getTime());
        expect(leida?.inicio.getTime()).toBe(inicio.sesion.inicio.getTime());
      },
    );

    it('FR-001: una contraseña incorrecta no abre sesión', t, async () => {
      const ctx = await preparar();
      const inicio = await ctx.identidad.iniciarSesion(ctx.correo, 'contrasena-incorrecta');
      expect(inicio.tipo).toBe('rechazado');
    });

    it('FR-035: cerrar la sesión la borra', t, async () => {
      const ctx = await preparar();
      const inicio = await ctx.identidad.iniciarSesion(ctx.correo, ctx.contrasena, ctx.codigo);
      expect(inicio.tipo).toBe('sesion');
      if (inicio.tipo !== 'sesion') return;
      await ctx.identidad.cerrarSesion(cabecerasCookie(inicio.cookie));
      expect(await ctx.identidad.sesion(cabecerasCookie(inicio.cookie))).toBeNull();
    });

    it('FR-024: el botón de demostración abre una sesión marcada, sin rol', t, async () => {
      const ctx = await preparar();
      const inicio = await ctx.identidad.entrarComoDemostracion();
      expect(inicio.tipo).toBe('sesion');
      if (inicio.tipo !== 'sesion') return;
      expect(inicio.sesion.demostracion).toBe(true);
      expect(inicio.sesion).not.toHaveProperty('rol');
    });

    it('FR-035: la purga borra la sesión vencida y no alarga una vigente', t, async () => {
      const ctx = await preparar();
      if (!ctx.avanzar) return;
      const inicio = await ctx.identidad.iniciarSesion(ctx.correo, ctx.contrasena, ctx.codigo);
      expect(inicio.tipo).toBe('sesion');
      if (inicio.tipo !== 'sesion') return;
      const vence = inicio.sesion.venceEn.getTime();
      ctx.avanzar(1000);
      const otra = await ctx.identidad.sesion(cabecerasCookie(inicio.cookie));
      expect(otra?.venceEn.getTime()).toBe(vence);

      ctx.avanzar(ctx.duracionSesionSegundos * 1000);
      expect(await ctx.identidad.sesion(cabecerasCookie(inicio.cookie))).toBeNull();
      const borradas = await ctx.identidad.purgarSesionesVencidas(
        new Date(vence + ctx.duracionSesionSegundos * 1000),
      );
      expect(borradas).toBeGreaterThanOrEqual(1);
      if (ctx.sesionesGuardadas) expect(ctx.sesionesGuardadas()).toBe(0);
    });

    it('invitar crea la cuenta y dar de baja cierra el acceso', t, async () => {
      const ctx = await preparar();
      const invitado = await ctx.identidad.invitar({
        correo: `invitado-${ctx.funcionarioId}@example.test`,
        nombre: 'Funcionaria invitada',
      });
      expect(invitado.correo.toLowerCase()).toBe(
        `invitado-${ctx.funcionarioId}@example.test`.toLowerCase(),
      );
      expect(invitado.id.length).toBeGreaterThan(0);

      const inicio = await ctx.identidad.iniciarSesion(ctx.correo, ctx.contrasena, ctx.codigo);
      expect(inicio.tipo).toBe('sesion');
      if (inicio.tipo !== 'sesion') return;
      await ctx.identidad.darDeBaja(ctx.funcionarioId);
      expect(await ctx.identidad.sesion(cabecerasCookie(inicio.cookie))).toBeNull();
      const otra = await ctx.identidad.iniciarSesion(ctx.correo, ctx.contrasena, ctx.codigo);
      expect(otra.tipo).toBe('rechazado');
    });

    it('reiniciar el segundo factor cierra la sesión abierta', t, async () => {
      const ctx = await preparar();
      const inicio = await ctx.identidad.iniciarSesion(ctx.correo, ctx.contrasena, ctx.codigo);
      expect(inicio.tipo).toBe('sesion');
      if (inicio.tipo !== 'sesion') return;
      await ctx.identidad.reiniciarSegundoFactor(ctx.funcionarioId);
      expect(await ctx.identidad.sesion(cabecerasCookie(inicio.cookie))).toBeNull();
    });
  });
}

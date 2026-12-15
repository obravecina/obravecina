/**
 * Batería de contrato por puerto (001/research.md D-14; T018). Cada función recibe una fábrica
 * de adaptador y corre las mismas pruebas contra memoria, Docker y, a mano, la nube. Los datos que
 * escribe son siempre de prueba y únicos por corrida, para poder repetirla en `preview`.
 */
import { describe, expect, it } from 'vitest';
import type {
  AlmacenFotos,
  NuevaCaptura,
  ProveedorClaves,
  RegistroCron,
  RepositorioCapturas,
  RepositorioPuntos,
  SubidaFirmada,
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

/**
 * Batería de contrato compartida de los repositorios de 009 (T044; research.md D-146). No lleva
 * `it` propios en este archivo: exporta tres funciones que cada adaptador llama con su fábrica
 * (memoria, PostgREST de Docker y la Data API del stack local de Amplify).
 *
 * Los datos son siempre de prueba y únicos por corrida (`@demo.example`), para poder repetirla
 * sobre una base que ya tiene datos de otra corrida. Lo que la batería cambia en la
 * configuración de la instalación lo restablece al terminar.
 */
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { catalogo, objetoReducido, puedeDarDeBaja } from '@obravecina/domain';
import type {
  ActorOperacion,
  AlmacenFotos,
  RepositorioConfiguracion,
  RepositorioConservacion,
  RepositorioPuntos,
  RepositorioOperacion,
  EstadoObra,
  RepositorioReducidas,
} from '@obravecina/ports';

export interface OpcionesBateriaOperacion {
  readonly saltar?: boolean;
  readonly tiempoMs?: number;
}

/** Lo que la batería necesita sembrar y que ningún puerto de 009 ofrece (cada adaptador lo da). */
export interface SiembraOperacion {
  obraConArea(id: string, estado: EstadoObra, area: unknown): Promise<void>;
  /** `invitado → activo` de una funcionaria (lo hace el flujo de 004, no este puerto). */
  activarAdministradora(funcionarioId: string): Promise<void>;
}

export interface SiembraConservacion {
  /** Una obra activa y un punto activo de la municipalidad. */
  obraConPunto(municipalidadId: string): Promise<{ obraId: string; puntoId: string }>;
  /** Una captura con su objeto ya guardado en el almacén. Devuelve su id. */
  captura(
    puntoId: string,
    estado: 'en_cuarentena' | 'aprobada',
    enviadaEn: Date,
    objeto: string,
  ): Promise<string>;
  /** Cambia el estado de la obra; al terminarla pone `terminada_en` = `terminadaEn`. */
  estadoObra(obraId: string, estado: 'activa' | 'terminada', terminadaEn?: Date): Promise<void>;
  existeCaptura(capturaId: string): Promise<boolean>;
}

/** Una cuenta de la identidad. Con `credencial`, la RLS ve su `auth.uid()` (Data API de Amplify). */
export interface CuentaDePrueba {
  readonly id: string;
  readonly correo: string;
  readonly credencial?: string;
}

export interface ContextoOperacion {
  readonly operacion: RepositorioOperacion;
  readonly siembra: SiembraOperacion;
  /**
   * Crea una cuenta real en la identidad. Sin ella, la batería usa ids inventados, que bastan
   * donde la credencial es un JWT firmado con un secreto que la prueba conoce (PostgREST).
   */
  readonly nuevaCuenta?: () => Promise<CuentaDePrueba>;
}

export interface ContextoConfiguracion extends ContextoOperacion {
  readonly configuracion: RepositorioConfiguracion;
}

export interface ContextoConservacion extends ContextoOperacion {
  readonly conservacion: RepositorioConservacion;
  readonly almacen: AlmacenFotos;
  readonly reducidas: RepositorioReducidas;
  readonly siembraConservacion: SiembraConservacion;
}

/** El primer valor o un error claro: las pruebas no usan `!`. */
export function requerir<T>(valor: T | undefined): T {
  if (valor === undefined) throw new Error('Falta un valor que la prueba da por existente');
  return valor;
}

const hex = (n = 6): string => randomBytes(n).toString('hex');
const DIA_MS = 24 * 60 * 60 * 1000;

function opcionesDe(o: OpcionesBateriaOperacion): { timeout?: number } {
  return o.tiempoMs === undefined ? {} : { timeout: o.tiempoMs };
}

/** Un operador activo con el factor confirmado, como lo deja el flujo de primer ingreso. */
async function operadorActivo(ctx: ContextoOperacion, nombre = 'Operadora de prueba') {
  const { operacion } = ctx;
  const cuenta = ctx.nuevaCuenta
    ? await ctx.nuevaCuenta()
    : { id: `op-${hex()}`, correo: `op-${hex()}@demo.example` };
  const { id, correo } = cuenta;
  const ahora = new Date();
  const alta = await operacion.crearOperador({
    id,
    correo,
    nombre,
    invitadoPor: null,
    creadoEn: ahora,
  });
  expect(alta).toBe('ok');
  expect(await operacion.activarOperador(id)).toBe(true);
  expect(await operacion.confirmarFactor(id, ahora)).toBe(true);
  const actor: ActorOperacion = {
    id,
    ...('credencial' in cuenta && cuenta.credencial && { credencial: cuenta.credencial }),
  };
  return { id, correo, nombre, actor };
}

async function municipalidadDePrueba(
  operacion: RepositorioOperacion,
  operador: { id: string; nombre: string },
) {
  const r = await operacion.crearMunicipalidad(
    { nombre: `Municipalidad de prueba ${hex(4)}`, pais: 'pe', demostracion: false },
    operador,
    new Date(),
  );
  if (r.tipo !== 'creada') throw new Error(`No se pudo crear la municipalidad: ${r.tipo}`);
  return r.municipalidad;
}

export function probarRepositorioOperacion(
  nombre: string,
  preparar: () => Promise<ContextoOperacion & { puntos: Pick<RepositorioPuntos, 'zonasMapa'> }>,
  opciones: OpcionesBateriaOperacion = {},
): void {
  const t = opcionesDe(opciones);

  describe.skipIf(opciones.saltar)(`RepositorioOperacion: ${nombre}`, () => {
    it(
      'FR-004 FR-006 SC-003 versiona el mapa y separa las áreas por municipalidad y estado',
      t,
      async () => {
        const ctx = await preparar();
        const { operacion, siembra, puntos } = ctx;
        const operador = await operadorActivo(ctx);
        const { id, nombre } = await municipalidadDePrueba(operacion, operador);
        const otra = await municipalidadDePrueba(operacion, operador);
        const area = {
          type: 'Polygon',
          coordinates: [
            [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 0],
            ],
          ],
        };
        for (const estado of ['activa', 'terminada', 'inactiva'] as const)
          await siembra.obraConArea(id, estado, area);
        await siembra.obraConArea(otra.id, 'activa', area);
        expect(await operacion.areasDeObras(id)).toEqual([area, area]);
        const datos = {
          pmtilesUrl: '/mapas/prueba.pmtiles',
          bbox: [0, 0, 1, 1],
          bytes: 100,
        } as const;
        const zonas = async () =>
          (await puntos.zonasMapa()).filter((z) => [id, otra.id].includes(z.municipalidadId));
        expect(await zonas()).toEqual([]);
        expect(await operacion.vincularMapa(id, datos)).toEqual({ ...datos, version: 1 });
        const cambio = { ...datos, bytes: 200 };
        expect(await operacion.vincularMapa(id, cambio)).toEqual({ ...cambio, version: 2 });
        expect(await zonas()).toEqual([{ municipalidadId: id, nombre, ...cambio, version: 2 }]);
        expect(await operacion.quitarMapa(id)).toBe(true);
        expect(await operacion.mapaMunicipalidad(id)).toEqual({ mapa: null, version: 3 });
        expect(await zonas()).toEqual([]);
        await Promise.all([operacion.vincularMapa(id, datos), operacion.vincularMapa(id, cambio)]);
        expect((await operacion.mapaMunicipalidad(id))?.version).toBe(5);
      },
    );

    it('FR-002: crea un operador, lo lee y rechaza el correo o el id repetidos', t, async () => {
      const ctx = await preparar();
      const { operacion } = ctx;
      const id = `op-${hex()}`;
      const correo = `${id}@demo.example`;
      const nuevo = { id, correo, nombre: 'Ana', invitadoPor: null, creadoEn: new Date() };
      expect(await operacion.crearOperador(nuevo)).toBe('ok');

      const leido = await operacion.operador(id);
      expect(leido).toMatchObject({
        id,
        correo,
        nombre: 'Ana',
        estado: 'invitado',
        factorConfirmadoEn: null,
        invitadoPor: null,
        bajaEn: null,
      });
      expect((await operacion.listarOperadores()).some((o) => o.id === id)).toBe(true);

      expect(
        await operacion.crearOperador({
          ...nuevo,
          id: `op-${hex()}`,
          correo: correo.toUpperCase(),
        }),
      ).toBe('correo_repetido');
      expect(await operacion.crearOperador({ ...nuevo, correo: `otro-${correo}` })).toBe(
        'id_repetido',
      );
      expect(await operacion.operador(`inexistente-${hex()}`)).toBeUndefined();
    });

    it('D-133: activa al operador y confirma o reinicia el factor', t, async () => {
      const ctx = await preparar();
      const { operacion } = ctx;
      const id = `op-${hex()}`;
      await operacion.crearOperador({
        id,
        correo: `${id}@demo.example`,
        nombre: 'Beto',
        invitadoPor: null,
        creadoEn: new Date(),
      });
      expect(await operacion.activarOperador(id)).toBe(true);
      expect(await operacion.activarOperador(id)).toBe(false);
      const en = new Date('2026-12-01T10:00:00Z');
      expect(await operacion.confirmarFactor(id, en)).toBe(true);
      expect((await operacion.operador(id))?.factorConfirmadoEn?.toISOString()).toBe(
        en.toISOString(),
      );
      expect(await operacion.confirmarFactor(id, null)).toBe(true);
      expect((await operacion.operador(id))?.factorConfirmadoEn).toBeNull();
      expect(await operacion.confirmarFactor(`inexistente-${hex()}`, en)).toBe(false);
      expect((await operacion.operador(id))?.estado).toBe('activo');
    });

    it('FR-024, SC-008, D-135: nunca se da de baja al último operador activo', t, async () => {
      const ctx = await preparar();
      const { operacion } = ctx;
      const a = await operadorActivo(ctx);
      const b = await operadorActivo(ctx);

      // Con otro activo, la baja de `a` pasa y deja bajaEn.
      expect(await operacion.darDeBajaOperador(a.id, new Date())).toBe('ok');
      expect((await operacion.operador(a.id))?.estado).toBe('de_baja');
      expect((await operacion.operador(a.id))?.bajaEn).not.toBeNull();
      expect(await operacion.darDeBajaOperador(a.id, new Date())).toBe('ya_de_baja');
      expect(await operacion.darDeBajaOperador(`inexistente-${hex()}`, new Date())).toBe(
        'no_encontrado',
      );

      // La regla del dominio y la de la base coinciden sobre el estado real.
      const lista = await operacion.listarOperadores();
      const regla = puedeDarDeBaja(
        lista.map((o) => ({ id: o.id, estado: o.estado })),
        b.id,
      );
      const resultado = await operacion.darDeBajaOperador(b.id, new Date());
      expect(resultado).toBe(regla.ok ? 'ok' : 'ultimo_operador');
      if (!regla.ok) expect((await operacion.operador(b.id))?.estado).toBe('activo');
    });

    it(
      'FR-023: avisa del alta a los demás operadores activos, que lo marcan visto una vez',
      t,
      async () => {
        const ctx = await preparar();
        const { operacion } = ctx;
        const a = await operadorActivo(ctx, 'Operadora A');
        const b = await operadorActivo(ctx, 'Operadora B');
        const nuevo = await operadorActivo(ctx, 'Operadora nueva');

        const creados = await operacion.avisarAltaOperador(nuevo.id, new Date());
        expect(creados).toBeGreaterThanOrEqual(2);

        const deA = (await operacion.avisosPendientes(a.id, a.actor)).filter(
          (x) => x.operadorNuevoId === nuevo.id,
        );
        expect(deA).toHaveLength(1);
        expect(deA[0]).toMatchObject({
          destinatarioId: a.id,
          operadorNuevoNombre: 'Operadora nueva',
          vistoEn: null,
        });
        // El nuevo no se avisa a sí mismo.
        expect(
          (await operacion.avisosPendientes(nuevo.id, nuevo.actor)).some(
            (x) => x.operadorNuevoId === nuevo.id,
          ),
        ).toBe(false);

        const aviso = requerir(deA[0]);
        // Un aviso es de su destinatario: otro operador no lo marca.
        expect(await operacion.marcarAvisoVisto(b.id, aviso.id, new Date(), b.actor)).toBe(false);
        expect(await operacion.marcarAvisoVisto(a.id, aviso.id, new Date(), a.actor)).toBe(true);
        expect(await operacion.marcarAvisoVisto(a.id, aviso.id, new Date(), a.actor)).toBe(false);
        expect(
          (await operacion.avisosPendientes(a.id, a.actor)).some((x) => x.id === aviso.id),
        ).toBe(false);
      },
    );

    it(
      'FR-003, US2-4, US2-5: crea una municipalidad y la marca de demostración no cambia',
      t,
      async () => {
        const ctx = await preparar();
        const { operacion } = ctx;
        const op = await operadorActivo(ctx);
        const muni = await municipalidadDePrueba(operacion, op);
        expect(muni).toMatchObject({ pais: 'pe', esDemostracion: false });
        expect((await operacion.listarMunicipalidades()).some((m) => m.id === muni.id)).toBe(true);

        const ficha = await operacion.fichaMunicipalidad(muni.id, op.actor);
        expect(ficha).toMatchObject({ id: muni.id, nombre: muni.nombre, administradoras: [] });
        expect(await operacion.fichaMunicipalidad(crypto.randomUUID(), op.actor)).toBeUndefined();

        expect(
          await operacion.crearMunicipalidad(
            { nombre: `Municipalidad sin país ${hex(3)}`, pais: 'zz', demostracion: false },
            op,
            new Date(),
          ),
        ).toEqual({ tipo: 'pais_desconocido' });

        // Solo puede haber una municipalidad de demostración: si no existía, la crea y la segunda falla.
        const demo = await operacion.crearMunicipalidad(
          { nombre: 'Municipalidad de demostración', pais: 'pe', demostracion: true },
          op,
          new Date(),
        );
        expect(['creada', 'demostracion_existente']).toContain(demo.tipo);
        expect(
          await operacion.crearMunicipalidad(
            { nombre: 'Otra demostración', pais: 'pe', demostracion: true },
            op,
            new Date(),
          ),
        ).toEqual({ tipo: 'demostracion_existente' });

        expect(await operacion.cambiarMarcaDemostracion(muni.id, true)).toBe('rechazada');
        expect(await operacion.cambiarMarcaDemostracion(muni.id, false)).toBe('sin_cambio');
        expect(await operacion.cambiarMarcaDemostracion(crypto.randomUUID(), true)).toBe(
          'no_encontrada',
        );
        expect((await operacion.fichaMunicipalidad(muni.id, op.actor))?.esDemostracion).toBe(false);
      },
    );

    it('D-136, FR-004: la primera administradora, solo si no hay otra activa', t, async () => {
      const ctx = await preparar();
      const { operacion, siembra } = ctx;
      const op = await operadorActivo(ctx);
      const muni = await municipalidadDePrueba(operacion, op);
      const id = `fun-${hex()}`;
      const datos = { id, correo: `${id}@demo.example`, nombre: 'Carla' };

      expect(await operacion.contarAdministradorasActivas(muni.id)).toBe(0);
      expect(await operacion.crearPrimeraAdministradora(muni.id, datos, op.id, new Date())).toBe(
        'ok',
      );
      // Invitada, todavía no activa: no cuenta.
      expect(await operacion.contarAdministradorasActivas(muni.id)).toBe(0);
      await siembra.activarAdministradora(id);
      expect(await operacion.contarAdministradorasActivas(muni.id)).toBe(1);

      const ficha = await operacion.fichaMunicipalidad(muni.id, op.actor);
      expect(ficha?.administradoras).toEqual([
        { id, municipalidadId: muni.id, nombre: 'Carla', correo: datos.correo, estado: 'activo' },
      ]);

      const otra = `fun-${hex()}`;
      expect(
        await operacion.crearPrimeraAdministradora(
          muni.id,
          { id: otra, correo: `${otra}@demo.example`, nombre: 'Dora' },
          op.id,
          new Date(),
        ),
      ).toBe('ya_tiene_administradora');

      // Una cuenta de operador no puede ser administradora (D-132).
      const sinAdmin = await municipalidadDePrueba(operacion, op);
      expect(
        await operacion.crearPrimeraAdministradora(
          sinAdmin.id,
          { id: op.id, correo: `otro-${op.correo}`, nombre: 'Operadora' },
          op.id,
          new Date(),
        ),
      ).toBe('correo_de_operador');
      expect(
        await operacion.crearPrimeraAdministradora(
          sinAdmin.id,
          { id: `fun-${hex()}`, correo: op.correo.toUpperCase(), nombre: 'Operadora' },
          op.id,
          new Date(),
        ),
      ).toBe('correo_de_operador');
      expect(
        await operacion.crearPrimeraAdministradora(
          crypto.randomUUID(),
          { id: `fun-${hex()}`, correo: `x-${hex()}@demo.example`, nombre: 'Nadie' },
          op.id,
          new Date(),
        ),
      ).toBe('municipalidad_no_encontrada');
    });

    it(
      'FR-006: toda acción sobre una municipalidad deja dos entradas, y la propia se lee',
      t,
      async () => {
        const ctx = await preparar();
        const { operacion } = ctx;
        const op = await operadorActivo(ctx);
        const muni = await municipalidadDePrueba(operacion, op);

        const instalacion = await operacion.paginaAuditoriaInstalacion(
          { accion: 'municipalidad.creada', municipalidadId: muni.id },
          null,
          10,
          op.actor,
        );
        expect(instalacion.entradas).toHaveLength(1);
        expect(instalacion.entradas[0]).toMatchObject({
          operadorId: op.id,
          accion: 'municipalidad.creada',
          municipalidadId: muni.id,
          objetivoTipo: 'municipalidad',
          objetivoId: muni.id,
        });

        const propias = await operacion.auditoriaMunicipalPropia(op.id, muni.id, op.actor);
        expect(propias).toHaveLength(1);
        expect(propias[0]).toMatchObject({
          personaId: op.id,
          accion: 'municipalidad.creada',
          elementoTipo: 'municipalidad',
          elementoId: muni.id,
        });
        // Otro operador no ve las acciones de este.
        const otro = await operadorActivo(ctx);
        expect(await operacion.auditoriaMunicipalPropia(otro.id, muni.id, otro.actor)).toEqual([]);
      },
    );

    it('FR-004, FR-006: agrega a la auditoría de la instalación y la pagina', t, async () => {
      const ctx = await preparar();
      const { operacion } = ctx;
      const op = await operadorActivo(ctx);
      const muni = await municipalidadDePrueba(operacion, op);
      const ahora = new Date();
      const vence = new Date(ahora.getTime() + 5 * 365 * DIA_MS);
      for (const motivo of ['Perdió el teléfono con la app', 'Cambió de teléfono institucional']) {
        await operacion.agregarAuditoriaInstalacion({
          operadorId: op.id,
          operadorNombre: op.nombre,
          accion: 'administradora.factor_reiniciado',
          municipalidadId: muni.id,
          objetivoTipo: 'funcionario',
          objetivoId: `fun-${hex()}`,
          motivo,
          canalVerificacion: 'telefono_institucional',
          detalle: { origen: 'prueba' },
          creadaEn: new Date(ahora.getTime() + (motivo.startsWith('Perdió') ? 0 : 1000)),
          anonimizarEn: vence,
        });
      }
      const filtros = {
        accion: 'administradora.factor_reiniciado' as const,
        municipalidadId: muni.id,
      };
      const primera = await operacion.paginaAuditoriaInstalacion(filtros, null, 1, op.actor);
      expect(primera.entradas).toHaveLength(1);
      expect(primera.siguiente).not.toBeNull();
      // De la más nueva a la más antigua.
      expect(primera.entradas[0]).toMatchObject({
        motivo: 'Cambió de teléfono institucional',
        canalVerificacion: 'telefono_institucional',
        detalle: { origen: 'prueba' },
      });
      const segunda = await operacion.paginaAuditoriaInstalacion(
        filtros,
        primera.siguiente,
        1,
        op.actor,
      );
      expect(segunda.entradas).toHaveLength(1);
      expect(segunda.entradas[0]?.motivo).toBe('Perdió el teléfono con la app');
      expect(segunda.entradas[0]?.id).not.toBe(primera.entradas[0]?.id);
      expect(segunda.siguiente).toBeNull();
    });
  });
}

export function probarRepositorioConfiguracion(
  nombre: string,
  preparar: () => Promise<ContextoConfiguracion>,
  opciones: OpcionesBateriaOperacion = {},
): void {
  const t = opcionesDe(opciones);

  /** Una municipalidad nueva con su administradora y un operador que la creó. */
  async function escenario() {
    const ctx = await preparar();
    const op = await operadorActivo(ctx);
    const muni = await municipalidadDePrueba(ctx.operacion, op);
    const cuenta = ctx.nuevaCuenta
      ? await ctx.nuevaCuenta()
      : { id: `fun-${hex()}`, correo: `fun-${hex()}@demo.example` };
    const adminId = cuenta.id;
    expect(
      await ctx.operacion.crearPrimeraAdministradora(
        muni.id,
        { id: adminId, correo: cuenta.correo, nombre: 'Administradora' },
        op.id,
        new Date(),
      ),
    ).toBe('ok');
    await ctx.siembra.activarAdministradora(adminId);
    const admin: ActorOperacion = {
      id: adminId,
      ...('credencial' in cuenta && cuenta.credencial && { credencial: cuenta.credencial }),
    };
    return { ...ctx, op, muni, admin };
  }

  describe.skipIf(opciones.saltar)(`RepositorioConfiguracion: ${nombre}`, () => {
    it(
      'FR-014, FR-021: resuelve el catálogo entero de un nivel con origen, rango y permiso',
      t,
      async () => {
        const { configuracion, op, muni, admin } = await escenario();
        const instalacion = await configuracion.resueltos(op.actor, 'instalacion', {});
        expect(instalacion.map((p) => p.clave).sort()).toEqual(catalogo.map((p) => p.clave).sort());
        const huella = requerir(instalacion.find((p) => p.clave === 'opinion.huella_red_horas'));
        expect(huella).toMatchObject({
          tipo: 'entero',
          unidad: 'horas',
          privacidad: 'solo_bajar',
          cambiaDesde: 'instalacion',
          puedeCambiar: true,
          rango: { min: 24, max: 48 },
        });
        const soloCodigo = requerir(
          instalacion.find((p) => p.clave === 'captura.fotos_por_telefono_punto_dia'),
        );
        expect(soloCodigo).toMatchObject({
          cambiaDesde: 'solo_codigo',
          puedeCambiar: false,
          origen: 'codigo',
        });
        const modelo = requerir(instalacion.find((p) => p.clave === 'ia.modelo_bedrock'));
        expect(modelo.rango).toEqual({ permitidos: ['us.amazon.nova-2-lite-v1:0'] });

        const municipal = await configuracion.resueltos(admin, 'municipalidad', {
          municipalidadId: muni.id,
        });
        expect(municipal.find((p) => p.clave === 'opinion.huella_red_horas')?.puedeCambiar).toBe(
          false,
        );
        expect(municipal.find((p) => p.clave === 'opinion.minimo_publicar')?.puedeCambiar).toBe(
          true,
        );
      },
    );

    it('US5: fija en la instalación, ve el origen y vuelve al heredado', t, async () => {
      const { configuracion, op } = await escenario();
      const clave = 'opinion.huella_red_horas';
      await configuracion.volverAlHeredado(op.actor, 'instalacion', {}, clave);
      try {
        const fijado = await configuracion.fijar(op.actor, 'instalacion', {}, clave, 36);
        expect(fijado.ok).toBe(true);
        const p = requerir(
          (await configuracion.resueltos(op.actor, 'instalacion', {})).find(
            (x) => x.clave === clave,
          ),
        );
        expect(p).toMatchObject({
          vigente: 36,
          origen: 'instalacion',
          valorPropio: 36,
          ajustado: false,
        });
        expect(typeof p.version).toBe('string');

        const vuelto = await configuracion.volverAlHeredado(op.actor, 'instalacion', {}, clave);
        expect(vuelto.ok).toBe(true);
        const q = requerir(
          (await configuracion.resueltos(op.actor, 'instalacion', {})).find(
            (x) => x.clave === clave,
          ),
        );
        expect(q).toMatchObject({ vigente: 48, origen: 'codigo', valorPropio: null });
      } finally {
        await configuracion.volverAlHeredado(op.actor, 'instalacion', {}, clave);
      }
    });

    it('FR-009, FR-010, US5-3: rechaza con el motivo de D-140 y el rango', t, async () => {
      const { configuracion, op, muni, admin } = await escenario();
      const claveMin = 'opinion.minimo_publicar';
      await configuracion.volverAlHeredado(op.actor, 'instalacion', {}, claveMin);
      try {
        expect(await configuracion.fijar(op.actor, 'instalacion', {}, claveMin, 5)).toEqual({
          ok: false,
          motivo: 'fuera_de_rango',
          rango: { min: 10, max: 50 },
        });
        expect(
          await configuracion.fijar(
            op.actor,
            'instalacion',
            {},
            'captura.fotos_por_telefono_punto_dia',
            1,
          ),
        ).toMatchObject({ ok: false, motivo: 'solo_codigo' });

        // Un nivel más bajo que `cambiaDesde`.
        expect(
          await configuracion.fijar(
            admin,
            'municipalidad',
            { municipalidadId: muni.id },
            'opinion.huella_red_horas',
            30,
          ),
        ).toMatchObject({ ok: false, motivo: 'nivel_no_autorizado' });

        // Hacia menos privacidad que el nivel de arriba (`solo_subir`).
        expect((await configuracion.fijar(op.actor, 'instalacion', {}, claveMin, 20)).ok).toBe(
          true,
        );
        expect(
          await configuracion.fijar(
            admin,
            'municipalidad',
            { municipalidadId: muni.id },
            claveMin,
            15,
          ),
        ).toMatchObject({ ok: false, motivo: 'menos_privado' });
        expect(
          (
            await configuracion.fijar(
              admin,
              'municipalidad',
              { municipalidadId: muni.id },
              claveMin,
              25,
            )
          ).ok,
        ).toBe(true);
      } finally {
        await configuracion.volverAlHeredado(
          admin,
          'municipalidad',
          { municipalidadId: muni.id },
          claveMin,
        );
        await configuracion.volverAlHeredado(op.actor, 'instalacion', {}, claveMin);
      }
    });

    it('FR-013: solo quien tiene el rol y la municipalidad cambia el valor', t, async () => {
      const { configuracion, op, muni, admin, operacion } = await escenario();
      const otra = await municipalidadDePrueba(operacion, op);
      const clave = 'opinion.ventana_semanas';
      // Una administradora no escribe en otra municipalidad ni en la instalación.
      expect(
        await configuracion.fijar(admin, 'municipalidad', { municipalidadId: otra.id }, clave, 6),
      ).toMatchObject({ ok: false, motivo: 'sin_permiso' });
      expect(
        await configuracion.fijar(admin, 'instalacion', {}, 'opinion.huella_red_horas', 30),
      ).toMatchObject({
        ok: false,
        motivo: 'sin_permiso',
      });
      // Un operador no escribe en una municipalidad.
      expect(
        await configuracion.fijar(
          op.actor,
          'municipalidad',
          { municipalidadId: muni.id },
          clave,
          6,
        ),
      ).toMatchObject({ ok: false, motivo: 'sin_permiso' });
      // Y la suya sí.
      expect(
        (await configuracion.fijar(admin, 'municipalidad', { municipalidadId: muni.id }, clave, 6))
          .ok,
      ).toBe(true);
      await configuracion.volverAlHeredado(
        admin,
        'municipalidad',
        { municipalidadId: muni.id },
        clave,
      );
    });

    it('US5-5: un cambio con la versión vieja da version_cambiada', t, async () => {
      const { configuracion, admin, muni } = await escenario();
      const ambito = { municipalidadId: muni.id };
      const clave = 'opinion.temas_max_activos';
      const primero = await configuracion.fijar(
        admin,
        'municipalidad',
        ambito,
        clave,
        6,
        undefined,
        null,
      );
      expect(primero.ok).toBe(true);
      const v1 = primero.ok ? primero.version : null;
      const segundo = await configuracion.fijar(
        admin,
        'municipalidad',
        ambito,
        clave,
        7,
        undefined,
        v1,
      );
      expect(segundo.ok).toBe(true);
      expect(
        await configuracion.fijar(admin, 'municipalidad', ambito, clave, 8, undefined, v1),
      ).toMatchObject({
        ok: false,
        motivo: 'version_cambiada',
      });
      expect(
        await configuracion.volverAlHeredado(admin, 'municipalidad', ambito, clave, v1),
      ).toMatchObject({
        ok: false,
        motivo: 'version_cambiada',
      });
      const actual = requerir(
        (await configuracion.resueltos(admin, 'municipalidad', ambito)).find(
          (p) => p.clave === clave,
        ),
      );
      expect(actual.vigente).toBe(7);
      expect(
        (
          await configuracion.volverAlHeredado(
            admin,
            'municipalidad',
            ambito,
            clave,
            actual.version,
          )
        ).ok,
      ).toBe(true);
    });

    it('FR-009, D-139: un estrechamiento ajusta al leer y lista a las afectadas', t, async () => {
      const { configuracion, op, admin, muni } = await escenario();
      const ambito = { municipalidadId: muni.id };
      const clave = 'obra.puntos_max_activos';
      // `obra.puntos_max_activos` se cambia desde la obra: la municipalidad fija 25.
      await configuracion.volverAlHeredado(op.actor, 'instalacion', {}, clave);
      try {
        expect((await configuracion.fijar(admin, 'municipalidad', ambito, clave, 25)).ok).toBe(
          true,
        );
        expect(
          await configuracion.fijar(op.actor, 'instalacion', {}, clave, 12, { min: 5, max: 10 }),
        ).toMatchObject({ ok: false, motivo: 'fuera_de_rango' });
        expect(
          (await configuracion.fijar(op.actor, 'instalacion', {}, clave, 12, { min: 5, max: 15 }))
            .ok,
        ).toBe(true);

        const p = requerir(
          (await configuracion.resueltos(admin, 'municipalidad', ambito)).find(
            (x) => x.clave === clave,
          ),
        );
        expect(p).toMatchObject({
          vigente: 15,
          origen: 'municipalidad',
          valorPropio: 25,
          ajustado: true,
        });
        expect(p.rango).toEqual({ min: 5, max: 15 });

        const afectadas = await configuracion.afectadasPorEstrechamiento(clave, 'instalacion');
        const mia = afectadas.find((a) => a.municipalidadId === muni.id);
        expect(mia).toMatchObject({ nivel: 'municipalidad', valorPropio: 25, vigente: 15 });
      } finally {
        await configuracion.volverAlHeredado(admin, 'municipalidad', ambito, clave);
        await configuracion.volverAlHeredado(op.actor, 'instalacion', {}, clave);
      }
      const despues = await configuracion.afectadasPorEstrechamiento(clave, 'instalacion');
      expect(despues.some((a) => a.municipalidadId === muni.id)).toBe(false);
    });
  });
}

export function probarRepositorioConservacion(
  nombre: string,
  preparar: () => Promise<ContextoConservacion>,
  opciones: OpcionesBateriaOperacion = {},
): void {
  const t = opcionesDe(opciones);

  describe.skipIf(opciones.saltar)(`RepositorioConservacion: ${nombre}`, () => {
    it(
      'FR-019, SC-007: lista las vencidas por plazo y respeta obra activa o reabierta',
      t,
      async () => {
        const ctx = await preparar();
        const { conservacion, siembraConservacion: s } = ctx;
        const op = await operadorActivo(ctx);
        const muni = await municipalidadDePrueba(ctx.operacion, op);
        const { obraId, puntoId } = await s.obraConPunto(muni.id);
        const ahora = new Date();
        const sufijo = hex(4);

        const vieja = await s.captura(
          puntoId,
          'en_cuarentena',
          new Date(ahora.getTime() - 20 * DIA_MS),
          `cuarentena/c-${sufijo}-1.webp`,
        );
        const reciente = await s.captura(
          puntoId,
          'en_cuarentena',
          new Date(ahora.getTime() - 2 * DIA_MS),
          `cuarentena/c-${sufijo}-2.webp`,
        );
        const aprobada = await s.captura(
          puntoId,
          'aprobada',
          new Date(ahora.getTime() - 3 * DIA_MS),
          `aprobadas/c-${sufijo}-3.webp`,
        );

        const ids = async (cuando: Date) =>
          (await conservacion.vencidas(cuando, 500))
            .filter((v) => v.obraId === obraId)
            .map((v) => [v.capturaId, v.plazo, v.objeto] as const);

        // Cuarentena: vence la de 20 días (máximo 14), no la de 2; la aprobada de obra activa nunca.
        expect(await ids(ahora)).toEqual([[vieja, 'cuarentena', `cuarentena/c-${sufijo}-1.webp`]]);
        expect(
          (await conservacion.vencidas(ahora, 500)).filter((v) => v.obraId === obraId),
        ).toHaveLength(1);
        expect(
          (await conservacion.vencidas(new Date(ahora.getTime() + 2 * 3650 * DIA_MS), 500)).some(
            (v) => v.capturaId === aprobada,
          ),
        ).toBe(false);
        expect(reciente).not.toBe(vieja);
        // La auditoría del borrado (FR-020) va a la municipalidad de la obra.
        expect(
          (await conservacion.vencidas(ahora, 500))
            .filter((v) => v.obraId === obraId)
            .every((v) => typeof v.municipalidadId === 'string' && v.municipalidadId.length > 0),
        ).toBe(true);

        // Obra terminada hace más de 1825 días: vence la aprobada, `tras_cierre`.
        await s.estadoObra(obraId, 'terminada', new Date(ahora.getTime() - 1900 * DIA_MS));
        const conCierre = await ids(ahora);
        expect(conCierre).toContainEqual([aprobada, 'tras_cierre', `aprobadas/c-${sufijo}-3.webp`]);

        // El límite se respeta.
        expect(await conservacion.vencidas(ahora, 1)).toHaveLength(1);

        // Reabierta: el plazo se suspende.
        await s.estadoObra(obraId, 'activa');
        expect((await ids(ahora)).some(([id]) => id === aprobada)).toBe(false);
      },
    );

    it('D-143: borra la captura (reducidas, original y fila) y es idempotente', t, async () => {
      const ctx = await preparar();
      const { conservacion, almacen, reducidas, siembraConservacion: s } = ctx;
      const op = await operadorActivo(ctx);
      const muni = await municipalidadDePrueba(ctx.operacion, op);
      const { puntoId } = await s.obraConPunto(muni.id);
      const sufijo = hex(4);
      const objeto = `aprobadas/b-${sufijo}.webp`;
      const id = await s.captura(puntoId, 'aprobada', new Date(Date.now() - 1000), objeto);

      const clave = randomBytes(16).toString('base64url');
      await reducidas.guardar(id, clave, [480, 1280]);
      const bytes = new Uint8Array([1, 2, 3]);
      for (const ancho of [480, 1280])
        await almacen.guardar(objetoReducido(clave, ancho), bytes, 'image/webp');
      expect(await almacen.existe(objeto)).toBe(true);

      expect(await conservacion.borrarCaptura(id)).toBe(true);
      expect(await almacen.existe(objeto)).toBe(false);
      for (const ancho of [480, 1280])
        expect(await almacen.existe(objetoReducido(clave, ancho))).toBe(false);
      expect(await reducidas.deCaptura(id)).toBeUndefined();
      expect(await s.existeCaptura(id)).toBe(false);

      // Segunda corrida: nada que borrar y nada que falle.
      expect(await conservacion.borrarCaptura(id)).toBe(false);
      expect(await conservacion.borrarCaptura(crypto.randomUUID())).toBe(false);
    });

    it(
      'D-143: borrarCaptura limpia también el objeto que quedó en otra etapa y retoma una caída',
      t,
      async () => {
        const ctx = await preparar();
        const { conservacion, almacen, siembraConservacion: s } = ctx;
        const op = await operadorActivo(ctx);
        const muni = await municipalidadDePrueba(ctx.operacion, op);
        const { puntoId } = await s.obraConPunto(muni.id);
        const sufijo = hex(4);
        const objeto = `cuarentena/r-${sufijo}.webp`;
        const resto = `revisadas/r-${sufijo}.webp`;
        const id = await s.captura(
          puntoId,
          'en_cuarentena',
          new Date(Date.now() - 20 * DIA_MS),
          objeto,
        );
        await almacen.guardar(resto, new Uint8Array([9]), 'image/webp');

        // Una corrida anterior ya borró el objeto principal y cayó antes de borrar la fila.
        await almacen.borrar(objeto);
        expect(await conservacion.borrarCaptura(id)).toBe(true);
        expect(await almacen.existe(resto)).toBe(false);
        expect(await s.existeCaptura(id)).toBe(false);
      },
    );

    it('US7-2: registra el borrado por obra y plazo', t, async () => {
      const ctx = await preparar();
      const op = await operadorActivo(ctx);
      const muni = await municipalidadDePrueba(ctx.operacion, op);
      const { obraId } = await ctx.siembraConservacion.obraConPunto(muni.id);
      await expect(
        ctx.conservacion.registrarBorrado(obraId, 'cuarentena', 2, new Date()),
      ).resolves.toBeUndefined();
      await expect(
        ctx.conservacion.registrarBorrado(obraId, 'tras_cierre', 1, new Date()),
      ).resolves.toBeUndefined();
    });
  });
}

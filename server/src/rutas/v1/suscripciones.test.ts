import { beforeEach, describe, expect, it } from 'vitest';
import {
  descifrarSecreto,
  generarClaveCliente,
  hashClave,
  numeroVigente,
  prefijoClave,
} from '@obravecina/domain';
import {
  AlmacenFotosEnMemoria,
  crearMemoriaWebhooks,
  crearOrigenPedidoLocal,
  ProveedorClavesEnMemoria,
  RelojFijo,
  RepositorioCapturasEnMemoria,
  RepositorioPuntosEnMemoria,
} from '@obravecina/adapters-local';
import type { AlcanceClaveApi, EntradaAuditoriaNueva } from '@obravecina/ports';
import { crearApp } from '../../app.js';

/**
 * 008 T078: `/api/v1/suscripciones`. FR-015 (secreto una sola vez), FR-023 y FR-025 (clave y
 * alcance), D-114 (SSRF al suscribir) y D-115 (secreto cifrado y rotación con doble firma).
 */

const AHORA = new Date('2026-12-19T15:00:00Z');
const MUNI = '00000000-0000-4000-8000-0000000000aa';
const OTRA_MUNI = '00000000-0000-4000-8000-0000000000bb';
const CLAVE_CIFRADO = new Uint8Array(32).fill(7);

interface Problema {
  type: string;
  codigo: string;
  status: number;
  errors?: { puntero: string; codigo: string }[];
}

interface Suscripcion {
  id: string;
  url: string;
  tipos: string[];
  estado: string;
  creada_en: string;
  rotacion_hasta: string | null;
  secreto?: string;
}

const aHex = (b: Uint8Array) => Buffer.from(b).toString('hex');

function montar() {
  const reloj = new RelojFijo(AHORA);
  const memoria = crearMemoriaWebhooks({ reloj });
  const auditoria: EntradaAuditoriaNueva[] = [];
  const consultasDns: string[] = [];
  let respuestasDns: Record<string, string[]> = { 'receptor.example': ['93.184.216.34'] };
  const app = crearApp({
    v1: {
      puntos: new RepositorioPuntosEnMemoria([]),
      capturas: new RepositorioCapturasEnMemoria(),
      claves: new ProveedorClavesEnMemoria(),
      almacen: new AlmacenFotosEnMemoria(),
      reloj,
      origen: crearOrigenPedidoLocal(),
      clavesApi: memoria.claves,
      contadorLimites: memoria.contadores,
      webhooks: memoria.webhooks,
      claveCifradoWebhooks: CLAVE_CIFRADO,
      dns: {
        resolver: async (host: string) => {
          consultasDns.push(host);
          const r = respuestasDns[host];
          if (!r) throw new Error('no resuelve');
          return r;
        },
      },
      auditar: async (e) => void auditoria.push(e),
    },
  });
  async function crearClave(
    alcances: AlcanceClaveApi[] = ['webhooks:suscribir'],
    municipalidadId = MUNI,
  ) {
    const clave = generarClaveCliente('demo');
    const fila = await memoria.claves.crear({
      municipalidadId,
      nombre: 'Clave de prueba',
      prefijo: prefijoClave(clave) as string,
      hashHex: aHex(await hashClave(clave)),
      alcances,
      creadaPor: 'funcionario-1',
      creadaEn: AHORA,
    });
    return { clave, id: fila.id };
  }
  const llamar = (
    clave: string | null,
    metodo: string,
    ruta: string,
    cuerpo?: unknown,
    tipo = 'application/json',
  ) =>
    app.request(`/api/v1/suscripciones${ruta}`, {
      method: metodo,
      headers: {
        ...(cuerpo !== undefined && { 'Content-Type': tipo }),
        ...(clave && { Authorization: `Bearer ${clave}` }),
      },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
    });
  return {
    memoria,
    auditoria,
    consultasDns,
    ponerDns: (r: Record<string, string[]>) => (respuestasDns = r),
    crearClave,
    llamar,
  };
}

const BUENA = { url: 'https://receptor.example/hook', tipos: ['captura.aprobada'] };

describe('POST /api/v1/suscripciones (FR-015, FR-023, D-114, D-115)', () => {
  let m: ReturnType<typeof montar>;
  beforeEach(() => {
    m = montar();
  });

  it('FR-015: crea la suscripción y devuelve el secreto una sola vez; después no vuelve a salir', async () => {
    const { clave } = await m.crearClave();
    const r = await m.llamar(clave, 'POST', '', BUENA);
    expect(r.status).toBe(201);
    const creada = (await r.json()) as Suscripcion;
    expect(creada.secreto).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
    expect(creada).toMatchObject({ url: BUENA.url, tipos: BUENA.tipos, estado: 'activa' });
    expect(r.headers.get('Location')).toBe(`/api/v1/suscripciones/${creada.id}`);

    const leida = await m.llamar(clave, 'GET', `/${creada.id}`);
    expect(leida.status).toBe(200);
    expect(await leida.text()).not.toContain('secreto');
    const lista = await (await m.llamar(clave, 'GET', '')).text();
    expect(lista).not.toContain('secreto');
    expect(lista).not.toContain('whsec_');
  });

  it('D-115: el secreto se guarda cifrado (la fila no lo trae en claro) y se descifra con la clave de la instalación', async () => {
    const { clave } = await m.crearClave();
    const creada = (await (await m.llamar(clave, 'POST', '', BUENA)).json()) as Suscripcion;
    const fila = m.memoria.almacen.suscripciones.get(creada.id);
    expect(fila).toBeDefined();
    expect(JSON.stringify(fila)).not.toContain(creada.secreto as string);
    expect(fila?.secretoCifrado).toMatch(/^v1\./);
    expect(await descifrarSecreto(CLAVE_CIFRADO, creada.id, fila?.secretoCifrado as string)).toBe(
      creada.secreto,
    );
  });

  it('D-114: rechaza http, IP privada literal, el servicio de metadatos y un nombre que resuelve a una IP privada', async () => {
    const { clave } = await m.crearClave();
    m.ponerDns({
      'interno.example': ['10.0.0.5'],
      'mixto.example': ['93.184.216.34', '169.254.169.254'],
    });
    for (const url of [
      'http://receptor.example/hook',
      'https://10.0.0.5/hook',
      'https://169.254.169.254/latest/meta-data',
      'https://interno.example/hook',
      'https://mixto.example/hook',
      'https://no-resuelve.example/hook',
      'https://usuario:clave@receptor.example/hook',
    ]) {
      const r = await m.llamar(clave, 'POST', '', { ...BUENA, url });
      expect(r.status, url).toBe(422);
      expect(((await r.json()) as Problema).codigo, url).toBe('destino_no_permitido');
    }
    expect(m.memoria.almacen.suscripciones.size).toBe(0);
  });

  it('valida los tipos y los campos con todos los errores a la vez', async () => {
    const { clave } = await m.crearClave();
    const r = await m.llamar(clave, 'POST', '', {
      url: BUENA.url,
      tipos: ['otro.evento'],
      extra: 1,
    });
    expect(r.status).toBe(422);
    const p = (await r.json()) as Problema;
    expect(p.errors?.map((e) => e.puntero).sort()).toEqual(['/extra', '/tipos']);
    expect((await m.llamar(clave, 'POST', '', { url: BUENA.url, tipos: [] })).status).toBe(422);
    expect(
      (
        await m.llamar(clave, 'POST', '', {
          url: BUENA.url,
          tipos: ['captura.aprobada', 'captura.aprobada'],
        })
      ).status,
    ).toBe(422);
    expect((await m.llamar(clave, 'POST', '', BUENA, 'text/plain')).status).toBe(415);
  });

  it('FR-023, FR-025: sin clave 401; sin el alcance webhooks:suscribir 403; clave revocada 401', async () => {
    expect((await m.llamar(null, 'GET', '')).status).toBe(401);
    const { clave: soloObras } = await m.crearClave(['obras:escribir']);
    const sin = await m.llamar(soloObras, 'POST', '', BUENA);
    expect(sin.status).toBe(403);
    expect(((await sin.json()) as Problema).codigo).toBe('sin_alcance');
    const { clave, id } = await m.crearClave();
    await m.memoria.claves.revocar(MUNI, id, AHORA);
    expect((await m.llamar(clave, 'GET', '')).status).toBe(401);
  });

  it('FR-025: la suscripción de otra municipalidad responde 404 en leer, cambiar y rotar', async () => {
    const { clave: ajena } = await m.crearClave(['webhooks:suscribir'], OTRA_MUNI);
    const { clave } = await m.crearClave();
    const creada = (await (await m.llamar(clave, 'POST', '', BUENA)).json()) as Suscripcion;
    expect((await m.llamar(ajena, 'GET', `/${creada.id}`)).status).toBe(404);
    expect(
      (await m.llamar(ajena, 'PATCH', `/${creada.id}`, { estado: 'desactivada' })).status,
    ).toBe(404);
    expect((await m.llamar(ajena, 'POST', `/${creada.id}/rotar-secreto`)).status).toBe(404);
    expect(
      ((await (await m.llamar(ajena, 'GET', '')).json()) as { suscripciones: unknown[] })
        .suscripciones,
    ).toEqual([]);
    expect(m.memoria.almacen.suscripciones.get(creada.id)?.datos.estado).toBe('activa');
  });
});

describe('PATCH y rotar-secreto (FR-015, D-114, D-115)', () => {
  it('PATCH cambia la URL (la revalida con el DNS), los tipos y el estado', async () => {
    const m = montar();
    const { clave } = await m.crearClave();
    const creada = (await (await m.llamar(clave, 'POST', '', BUENA)).json()) as Suscripcion;
    m.consultasDns.length = 0;
    m.ponerDns({
      'receptor.example': ['93.184.216.34'],
      'nuevo.example': ['93.184.216.35'],
      'malo.example': ['127.0.0.1'],
    });

    const url = await m.llamar(
      clave,
      'PATCH',
      `/${creada.id}`,
      { url: 'https://nuevo.example/x' },
      'application/merge-patch+json',
    );
    expect(url.status).toBe(200);
    expect(m.consultasDns).toEqual(['nuevo.example']);
    expect(((await url.json()) as Suscripcion).url).toBe('https://nuevo.example/x');

    const malo = await m.llamar(clave, 'PATCH', `/${creada.id}`, { url: 'https://malo.example/x' });
    expect(malo.status).toBe(422);
    expect(((await malo.json()) as Problema).codigo).toBe('destino_no_permitido');
    expect(m.memoria.almacen.suscripciones.get(creada.id)?.datos.url).toBe(
      'https://nuevo.example/x',
    );

    const tipos = await m.llamar(clave, 'PATCH', `/${creada.id}`, {
      tipos: ['punto.sin_fotos', 'resumen.semanal'],
    });
    expect(((await tipos.json()) as Suscripcion).tipos).toEqual([
      'punto.sin_fotos',
      'resumen.semanal',
    ]);

    expect((await m.llamar(clave, 'PATCH', `/${creada.id}`, {})).status).toBe(422);
    expect((await m.llamar(clave, 'PATCH', `/${creada.id}`, { secreto: 'x' })).status).toBe(422);

    const off = await m.llamar(clave, 'PATCH', `/${creada.id}`, { estado: 'desactivada' });
    expect(((await off.json()) as Suscripcion).estado).toBe('desactivada');
  });

  it('desactivar deja sus envíos pendientes como fallidos', async () => {
    const m = montar();
    const { clave } = await m.crearClave();
    const creada = (await (await m.llamar(clave, 'POST', '', BUENA)).json()) as Suscripcion;
    m.memoria.almacen.agregarEvento(MUNI, 'captura.aprobada', 'captura:1:aprobada', {
      schema_version: 1,
    });
    await m.memoria.webhooks.expandir(10);
    await m.llamar(clave, 'PATCH', `/${creada.id}`, { estado: 'desactivada' });
    const envios = [...m.memoria.almacen.envios.values()];
    expect(envios).toHaveLength(1);
    expect(envios[0]).toMatchObject({ estado: 'fallido', ultimoMotivo: 'suscripcion_desactivada' });
  });

  it('rotar-secreto devuelve el nuevo una vez y fija rotacion_hasta = ahora + webhook.rotacion_secreto_horas', async () => {
    const m = montar();
    const { clave } = await m.crearClave();
    const creada = (await (await m.llamar(clave, 'POST', '', BUENA)).json()) as Suscripcion;
    const r = await m.llamar(clave, 'POST', `/${creada.id}/rotar-secreto`);
    expect(r.status).toBe(200);
    const rotada = (await r.json()) as Suscripcion;
    expect(rotada.secreto).toMatch(/^whsec_/);
    expect(rotada.secreto).not.toBe(creada.secreto);
    const horas = numeroVigente('webhook.rotacion_secreto_horas');
    expect(rotada.rotacion_hasta).toBe(new Date(AHORA.getTime() + horas * 3_600_000).toISOString());

    // El nuevo es el vigente y el anterior sigue guardado (cifrado) para la doble firma.
    const fila = m.memoria.almacen.suscripciones.get(creada.id);
    expect(await descifrarSecreto(CLAVE_CIFRADO, creada.id, fila?.secretoCifrado as string)).toBe(
      rotada.secreto,
    );
    expect(
      await descifrarSecreto(CLAVE_CIFRADO, creada.id, fila?.secretoAnteriorCifrado as string),
    ).toBe(creada.secreto);

    const leida = await (await m.llamar(clave, 'GET', `/${creada.id}`)).text();
    expect(leida).not.toContain('whsec_');
    expect(JSON.parse(leida)).toMatchObject({ rotacion_hasta: rotada.rotacion_hasta });
  });
});

describe('auditoría (D-129)', () => {
  it('deja suscripcion.creada, suscripcion.secreto_rotado y suscripcion.desactivada, sin secretos', async () => {
    const m = montar();
    const { clave, id: claveId } = await m.crearClave();
    const creada = (await (await m.llamar(clave, 'POST', '', BUENA)).json()) as Suscripcion;
    const rotada = (await (
      await m.llamar(clave, 'POST', `/${creada.id}/rotar-secreto`)
    ).json()) as Suscripcion;
    await m.llamar(clave, 'PATCH', `/${creada.id}`, { estado: 'desactivada' });

    expect(m.auditoria.map((e) => e.accion)).toEqual([
      'suscripcion.creada',
      'suscripcion.secreto_rotado',
      'suscripcion.desactivada',
    ]);
    for (const e of m.auditoria) {
      expect(e).toMatchObject({
        municipalidad_id: MUNI,
        persona_id: `clave:${claveId}`,
        elemento_id: creada.id,
      });
    }
    const todo = JSON.stringify(m.auditoria);
    expect(todo).not.toContain(creada.secreto as string);
    expect(todo).not.toContain(rotada.secreto as string);
    expect(todo).not.toContain(clave);
  });
});

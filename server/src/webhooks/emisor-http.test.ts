import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EmisorHttp, USER_AGENT_WEBHOOKS } from './emisor-http.js';
import { ResolvedorDnsNode } from './resolvedor-dns.js';

/**
 * FR-009, D-114: el emisor contra un servidor HTTPS local con un certificado propio (se genera en
 * la prueba con `openssl`; ninguna clave vive en el repositorio). El nombre del receptor es
 * `receptor.example`, que no resuelve a nada: la conexión va a la IP que se le da.
 */
const NOMBRE = 'receptor.example';

let servidor: Server;
let puerto = 0;
let ca = '';
let carpeta = '';
const recibidos: {
  metodo?: string;
  url?: string;
  host?: string;
  agente?: string;
  cuerpo: string;
  ip?: string;
}[] = [];
let modo: 'ok' | 'redireccion' | 'lento' | 'error' = 'ok';

beforeAll(async () => {
  carpeta = mkdtempSync(join(tmpdir(), 'obravecina-emisor-'));
  const llave = join(carpeta, 'llave.pem');
  const cert = join(carpeta, 'cert.pem');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      llave,
      '-out',
      cert,
      '-days',
      '1',
      '-subj',
      `/CN=${NOMBRE}`,
      '-addext',
      `subjectAltName=DNS:${NOMBRE}`,
    ],
    { stdio: 'ignore' },
  );
  ca = readFileSync(cert, 'utf8');
  servidor = createServer({ key: readFileSync(llave), cert: ca }, (req, res) => {
    const trozos: Buffer[] = [];
    req.on('data', (t: Buffer) => trozos.push(t));
    req.on('end', () => {
      recibidos.push({
        ...(req.method !== undefined && { metodo: req.method }),
        ...(req.url !== undefined && { url: req.url }),
        ...(req.headers.host !== undefined && { host: req.headers.host }),
        ...(typeof req.headers['user-agent'] === 'string' && { agente: req.headers['user-agent'] }),
        cuerpo: Buffer.concat(trozos).toString(),
      });
      if (modo === 'redireccion') {
        res.writeHead(302, { location: 'https://169.254.169.254/latest/meta-data' }).end();
      } else if (modo === 'lento') {
        setTimeout(() => res.writeHead(200).end('tarde'), 2000).unref();
      } else if (modo === 'error') {
        res.writeHead(503).end('secreto-del-receptor');
      } else {
        res.writeHead(204).end();
      }
    });
  });
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
  puerto = (servidor.address() as { port: number }).port;
});

afterAll(async () => {
  servidor.closeAllConnections();
  await new Promise<void>((ok) => servidor.close(() => ok()));
  rmSync(carpeta, { recursive: true, force: true });
});

const pedido = (extra: Partial<Parameters<EmisorHttp['enviar']>[0]> = {}) => ({
  ip: '127.0.0.1',
  host: NOMBRE,
  puerto,
  ruta: '/hook?x=1',
  encabezados: { 'Content-Type': 'application/json', 'ObraVecina-Evento': 'captura.aprobada' },
  cuerpo: '{"id":"e1"}',
  tiempoMaxS: 5,
  ...extra,
});

describe('EmisorHttp (FR-009, D-114)', () => {
  it('2xx → código; conecta a la IP dada con el nombre en Host y SNI y manda el User-Agent fijo', async () => {
    modo = 'ok';
    recibidos.length = 0;
    const emisor = new EmisorHttp({ ca });
    expect(await emisor.enviar(pedido())).toEqual({ codigo: 204 });
    expect(recibidos[0]).toMatchObject({
      metodo: 'POST',
      url: '/hook?x=1',
      host: `${NOMBRE}:${puerto}`,
      agente: USER_AGENT_WEBHOOKS,
      cuerpo: '{"id":"e1"}',
    });
  });

  it('el despachador no puede cambiar Host ni User-Agent', async () => {
    modo = 'ok';
    recibidos.length = 0;
    await new EmisorHttp({ ca }).enviar(
      pedido({ encabezados: { Host: 'otro.example', 'User-Agent': 'x', 'Idempotency-Key': 'k' } }),
    );
    expect(recibidos[0]).toMatchObject({
      host: `${NOMBRE}:${puerto}`,
      agente: USER_AGENT_WEBHOOKS,
    });
  });

  it('un código 5xx se informa tal cual y el cuerpo de la respuesta no sale del emisor', async () => {
    modo = 'error';
    const r = await new EmisorHttp({ ca }).enviar(pedido());
    expect(r).toEqual({ codigo: 503 });
    expect(JSON.stringify(r)).not.toContain('secreto-del-receptor');
  });

  it('3xx → redireccion, sin seguir el Location', async () => {
    modo = 'redireccion';
    recibidos.length = 0;
    expect(await new EmisorHttp({ ca }).enviar(pedido())).toEqual({ fallo: 'redireccion' });
    expect(recibidos).toHaveLength(1);
  });

  it('una demora mayor que tiempoMaxS → tiempo', async () => {
    modo = 'lento';
    const t0 = Date.now();
    expect(await new EmisorHttp({ ca }).enviar(pedido({ tiempoMaxS: 0.3 }))).toEqual({
      fallo: 'tiempo',
    });
    expect(Date.now() - t0).toBeLessThan(1500);
  });

  it('conexión rechazada → red', async () => {
    expect(await new EmisorHttp({ ca }).enviar(pedido({ puerto: 1 }))).toEqual({ fallo: 'red' });
  });

  it('un certificado que no es del receptor → red (la verificación nunca se apaga)', async () => {
    modo = 'ok';
    expect(await new EmisorHttp({ ca }).enviar(pedido({ host: 'otro.example' }))).toEqual({
      fallo: 'red',
    });
    expect(await new EmisorHttp().enviar(pedido())).toEqual({ fallo: 'red' });
  });
});

describe('ResolvedorDnsNode (D-114)', () => {
  it('junta A y AAAA; una IP literal se devuelve sin consultar al DNS', async () => {
    const r = new ResolvedorDnsNode({
      resolve4: async () => ['203.0.113.5'],
      resolve6: async () => ['2001:db8::1'],
    });
    expect(await r.resolver(NOMBRE)).toEqual(['203.0.113.5', '2001:db8::1']);
    expect(await r.resolver('192.0.2.7')).toEqual(['192.0.2.7']);
    expect(await r.resolver('[2001:db8::7]')).toEqual(['2001:db8::7']);
  });

  it('sin registros de un tipo no es falla; sin ninguna dirección, sí', async () => {
    const sinDatos = Object.assign(new Error('x'), { code: 'ENODATA' });
    const solo4 = new ResolvedorDnsNode({
      resolve4: async () => ['198.51.100.9'],
      resolve6: async () => Promise.reject(sinDatos),
    });
    expect(await solo4.resolver(NOMBRE)).toEqual(['198.51.100.9']);
    const nada = new ResolvedorDnsNode({
      resolve4: async () => Promise.reject(sinDatos),
      resolve6: async () => Promise.reject(sinDatos),
    });
    await expect(nada.resolver(NOMBRE)).rejects.toThrow(/no tiene direcciones/);
  });

  it('si un tipo falla por otra causa, no se valida solo la mitad: falla todo', async () => {
    const r = new ResolvedorDnsNode({
      resolve4: async () => ['203.0.113.5'],
      resolve6: async () => Promise.reject(Object.assign(new Error('x'), { code: 'ESERVFAIL' })),
    });
    await expect(r.resolver(NOMBRE)).rejects.toThrow();
  });
});

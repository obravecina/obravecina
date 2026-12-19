import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verificarFirma } from '../../packages/domain/src/index.js';

/**
 * Receptor de webhooks para las pruebas de contrato (008 T081): un servidor HTTPS local con un
 * certificado propio (se genera con `openssl` en una carpeta temporal; ninguna clave vive en el
 * repositorio). Hace lo que debe hacer un receptor real (`contracts/eventos.md`): verifica la
 * firma con `verificarFirma`, registra `Idempotency-Key` y puede responder 500 las primeras N
 * veces para probar los reintentos.
 */
export const NOMBRE_RECEPTOR = 'receptor.example';

export interface EnvioRecibido {
  readonly firma: string;
  readonly firmaValida: boolean;
  /** Cuántas partes `v1=` trae la firma (2 durante la rotación del secreto). */
  readonly cantidadV1: number;
  readonly idempotencyKey: string;
  readonly tipo: string;
  readonly eventoId: string;
  readonly cuerpoTexto: string;
  readonly cuerpo: unknown;
  readonly respondido: number;
}

export interface OpcionesReceptor {
  /** Secretos con los que verifica; se pueden cambiar con `fijarSecretos`. */
  readonly secretos: readonly string[];
  readonly ahoraSeg: () => number;
  /** Responde 500 a los primeros N envíos. */
  readonly fallosIniciales?: number;
}

export interface ReceptorPrueba {
  readonly puerto: number;
  readonly ca: string;
  readonly recibidos: EnvioRecibido[];
  fijarSecretos(secretos: readonly string[]): void;
  cerrar(): Promise<void>;
}

export async function crearReceptorPrueba(opciones: OpcionesReceptor): Promise<ReceptorPrueba> {
  const carpeta = mkdtempSync(join(tmpdir(), 'obravecina-receptor-'));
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
      `/CN=${NOMBRE_RECEPTOR}`,
      '-addext',
      `subjectAltName=DNS:${NOMBRE_RECEPTOR}`,
    ],
    { stdio: 'ignore' },
  );
  const ca = readFileSync(cert, 'utf8');
  let secretos = [...opciones.secretos];
  let fallosRestantes = opciones.fallosIniciales ?? 0;
  const recibidos: EnvioRecibido[] = [];

  const servidor: Server = createServer({ key: readFileSync(llave), cert: ca }, (req, res) => {
    const trozos: Buffer[] = [];
    req.on('data', (t: Buffer) => trozos.push(t));
    req.on('end', () => {
      void (async () => {
        const cuerpoTexto = Buffer.concat(trozos).toString();
        const cabecera = (n: string): string => {
          const v = req.headers[n];
          return Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
        };
        const firma = cabecera('obravecina-firma');
        const r = await verificarFirma({
          encabezado: firma,
          secretos,
          cuerpo: cuerpoTexto,
          ahoraSeg: opciones.ahoraSeg(),
          toleranciaMin: 5,
        });
        const falla = fallosRestantes > 0;
        if (falla) fallosRestantes -= 1;
        const codigo = falla ? 500 : r.ok ? 204 : 401;
        let cuerpo: unknown = null;
        try {
          cuerpo = JSON.parse(cuerpoTexto);
        } catch {
          /* se deja null */
        }
        recibidos.push({
          firma,
          firmaValida: r.ok,
          cantidadV1: firma.split(',').filter((p) => p.startsWith('v1=')).length,
          idempotencyKey: cabecera('idempotency-key'),
          tipo: cabecera('obravecina-evento'),
          eventoId: cabecera('obravecina-evento-id'),
          cuerpoTexto,
          cuerpo,
          respondido: codigo,
        });
        res.writeHead(codigo).end();
      })();
    });
  });
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
  const puerto = (servidor.address() as { port: number }).port;

  return {
    puerto,
    ca,
    recibidos,
    fijarSecretos: (nuevos) => void (secretos = [...nuevos]),
    cerrar: async () => {
      servidor.closeAllConnections();
      await new Promise<void>((ok) => servidor.close(() => ok()));
      rmSync(carpeta, { recursive: true, force: true });
    },
  };
}

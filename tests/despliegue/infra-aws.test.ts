import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parametro } from '../../packages/domain/src/configuracion/catalogo.js';

/**
 * platform/aws/ (docs/despliegue-aws.md): crear-bucket.sh y conectar-integraciones.sh los corre
 * Marco (principio XII). Estas pruebas no los ejecutan: revisan su texto, las plantillas y las
 * funciones de comun.sh, que no llaman a AWS.
 */
const raiz = new URL('../../', import.meta.url);
const leer = (ruta: string) => readFileSync(new URL(ruta, raiz), 'utf8');
const crearBucket = leer('platform/aws/crear-bucket.sh');
const conectar = leer('platform/aws/conectar-integraciones.sh');
const comun = leer('platform/aws/comun.sh');
const scripts = { 'crear-bucket.sh': crearBucket, 'conectar-integraciones.sh': conectar };

/** Líneas de código, sin comentarios. */
const codigo = (texto: string) =>
  texto
    .split('\n')
    .filter((l) => !l.trim().startsWith('#'))
    .join('\n');

/** Corre una función de comun.sh en bash, con un .aws-local.env temporal. */
function bashComun(script: string, archivoLocal: string): string {
  return execFileSync(
    'bash',
    ['-c', `source platform/aws/comun.sh; ENTORNO=preview; PERFIL=obravecina; ${script}`],
    {
      cwd: new URL('.', raiz).pathname,
      env: { ...process.env, OBRAVECINA_AWS_LOCAL: archivoLocal },
      encoding: 'utf8',
    },
  );
}

describe('scripts de platform/aws', () => {
  it.each(Object.keys(scripts))('%s es ejecutable y se detiene ante cualquier error', (nombre) => {
    const ruta = new URL(`platform/aws/${nombre}`, raiz);
    expect(statSync(ruta).mode & 0o111).not.toBe(0);
    expect(scripts[nombre as keyof typeof scripts]).toMatch(/^set -euo pipefail$/m);
    execFileSync('bash', ['-n', ruta.pathname]);
  });

  it('usan solo la región del proyecto', () => {
    expect(comun).toMatch(/^REGION="us-east-2"/m);
    for (const texto of [crearBucket, conectar, comun]) {
      const regiones = codigo(texto).match(/\b(us|eu|ap|sa|ca|me|af)-[a-z]+-\d\b/g) ?? [];
      expect(regiones.every((r) => r === 'us-east-2')).toBe(true);
    }
  });

  it('nunca despliegan, borran ni tocan IAM', () => {
    for (const texto of Object.values(scripts).map(codigo)) {
      expect(texto).not.toMatch(
        /amplifygen3 (deploy|promote|rollback)|delete-|s3 rm|aws iam|--allow-destroy|--yes/,
      );
    }
    expect(codigo(conectar)).not.toMatch(/lifecycle/);
  });

  it('el ciclo de vida sale solo de platform/aws/s3-ciclo-de-vida.json, sin copias', () => {
    expect(comun).toMatch(/^CICLO_DE_VIDA="\$RAIZ\/platform\/aws\/s3-ciclo-de-vida\.json"$/m);
    const aplicaciones = codigo(crearBucket).match(
      /put-bucket-lifecycle-configuration[^\n]*\n[^\n]*/g,
    );
    expect(aplicaciones).toHaveLength(1);
    expect(aplicaciones?.[0]).toContain('--lifecycle-configuration "file://$CICLO_DE_VIDA"');
    // Ninguna regla escrita en los scripts ni en las plantillas.
    for (const texto of [crearBucket, comun]) {
      expect(codigo(texto)).not.toMatch(/"Days"|Days=|cuarentena\/|revisadas\//);
    }
    const carpeta = new URL('platform/aws/politicas/', raiz);
    for (const archivo of readdirSync(carpeta)) {
      expect(readFileSync(new URL(archivo, carpeta), 'utf8')).not.toMatch(/Expiration|Lifecycle/);
    }
    // La verificación lee el ciclo de vida del bucket y lo compara con el archivo.
    expect(crearBucket).toContain('get-bucket-lifecycle-configuration');
    expect(crearBucket).toContain('comparar_ciclo_de_vida "$CICLO_DE_VIDA"');
  });

  it('con --verificar no cambia nada: los cambios están fuera de ese modo', () => {
    const texto = codigo(crearBucket);
    const inicioCambios = texto.indexOf('if [ "$VERIFICAR" = "0" ]; then');
    const finCambios = texto.indexOf('Verificando $BUCKET');
    expect(inicioCambios).toBeGreaterThan(0);
    for (const m of texto.matchAll(/aws s3api put-/g)) {
      expect(m.index).toBeGreaterThan(inicioCambios);
      expect(m.index).toBeLessThan(finCambios);
    }
    // create-bucket solo en la rama de bucket nuevo, que va después de la de verificación.
    const ramaVerificar = texto.indexOf('if [ "$VERIFICAR" = "1" ]; then');
    const ramaNuevo = texto.indexOf('elif [ "$estado" = "nuevo" ]; then');
    expect(ramaVerificar).toBeGreaterThan(0);
    expect(ramaNuevo).toBeGreaterThan(ramaVerificar);
    expect(texto.indexOf('aws s3api create-bucket')).toBeGreaterThan(ramaNuevo);
    // La verificación avisa de cada problema y falla al final si hubo alguno.
    expect(texto).toMatch(/problema "El ciclo de vida del bucket no coincide/);
    expect(texto).toMatch(/if \[ "\$PROBLEMAS" -gt 0 \]/);
  });

  it('el nombre del bucket no usa el número de cuenta', () => {
    expect(codigo(crearBucket)).not.toMatch(/get-caller-identity|Account/);
    expect(codigo(comun)).not.toMatch(/--query\s+Account/);
    expect(crearBucket).toMatch(/BUCKET="obravecina-fotos-\$\{ENTORNO\}-\$\{sufijo\}"/);
    expect(crearBucket).toContain('/dev/urandom');
  });

  it('piden confirmación antes de cambiar algo', () => {
    for (const texto of Object.values(scripts)) {
      const primeraConfirmacion = texto.indexOf('confirmar "');
      const primerCambio = texto.search(
        /create-bucket |put-bucket|put-public-access|integration connect/,
      );
      expect(primeraConfirmacion).toBeGreaterThan(0);
      expect(primeraConfirmacion).toBeLessThan(primerCambio);
    }
  });

  it('bedrock se fija al modelo por defecto del catálogo (ADR 0010)', () => {
    const modelo = parametro('ia.modelo_bedrock').defecto;
    expect(conectar).toContain(`MODELO_BEDROCK="${String(modelo)}"`);
    expect(conectar).toMatch(/\[status,inferenceProfileArn\]/);
    expect(conectar).toMatch(/= "ACTIVE"/);
    expect(conectar).not.toMatch(/global\./);
  });

  it('conectar-integraciones muestra integration get al final', () => {
    const ultimoConnect = conectar.lastIndexOf('integration connect');
    expect(conectar.indexOf('integration get', ultimoConnect)).toBeGreaterThan(ultimoConnect);
  });
});

describe('plantillas de platform/aws/politicas', () => {
  const carpeta = new URL('platform/aws/politicas/', raiz);
  const archivos = readdirSync(carpeta).filter((f) => f.endsWith('.json'));

  it.each(archivos)('%s es JSON válido', (archivo) => {
    expect(() => JSON.parse(readFileSync(new URL(archivo, carpeta), 'utf8'))).not.toThrow();
  });

  it('solo-tls niega todo pedido sin TLS sobre el bucket y sus objetos', () => {
    const p = JSON.parse(readFileSync(new URL('solo-tls.json', carpeta), 'utf8'));
    const regla = p.Statement[0];
    expect(regla.Effect).toBe('Deny');
    expect(regla.Principal).toBe('*');
    expect(regla.Condition.Bool['aws:SecureTransport']).toBe('false');
    expect(regla.Resource).toEqual(['arn:aws:s3:::__BUCKET__', 'arn:aws:s3:::__BUCKET__/*']);
  });

  it('cors solo permite GET (siluetas) y POST (subida) desde el origen del entorno', () => {
    const reglas = JSON.parse(readFileSync(new URL('cors.json', carpeta), 'utf8')).CORSRules;
    expect(reglas).toHaveLength(1);
    const regla = reglas[0];
    expect(regla.AllowedMethods).toEqual(['GET', 'POST']);
    expect(regla.AllowedOrigins).toEqual(['__ORIGEN__']);
  });

  it('cifrado AES256, bloqueo público completo y ACL desactivadas', () => {
    const cifrado = JSON.parse(readFileSync(new URL('cifrado.json', carpeta), 'utf8'));
    expect(cifrado.Rules[0].ApplyServerSideEncryptionByDefault.SSEAlgorithm).toBe('AES256');
    const bloqueo = JSON.parse(readFileSync(new URL('bloqueo-publico.json', carpeta), 'utf8'));
    expect(Object.values(bloqueo)).toEqual([true, true, true, true]);
    const propiedad = JSON.parse(readFileSync(new URL('propiedad.json', carpeta), 'utf8'));
    expect(propiedad.Rules[0].ObjectOwnership).toBe('BucketOwnerEnforced');
  });
});

describe('comparar_ciclo_de_vida (sin AWS)', () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'obravecina-ciclo-'));
  const esperado = new URL('platform/aws/s3-ciclo-de-vida.json', raiz).pathname;
  const reglas = JSON.parse(readFileSync(esperado, 'utf8')).Rules as Record<string, unknown>[];

  function comparar(actual: unknown): { iguales: boolean; salida: string } {
    const ruta = join(carpeta, `actual-${Math.random().toString(36).slice(2)}.json`);
    writeFileSync(ruta, JSON.stringify(actual));
    try {
      const salida = bashComun(
        `comparar_ciclo_de_vida "${esperado}" "${ruta}"`,
        join(carpeta, 'local'),
      );
      return { iguales: true, salida };
    } catch (e) {
      return { iguales: false, salida: String((e as { stdout?: string }).stdout ?? '') };
    }
  }

  it('acepta las mismas reglas aunque AWS las devuelva en otro orden y con su forma', () => {
    // AWS devuelve un filtro vacío como {"Prefix": ""} y agrega claves de primer nivel.
    const comoAws = {
      TransitionDefaultMinimumObjectSize: 'all_storage_classes_128K',
      Rules: [...reglas]
        .reverse()
        .map((r) => (JSON.stringify(r.Filter) === '{}' ? { ...r, Filter: { Prefix: '' } } : r)),
    };
    expect(comparar(comoAws).iguales).toBe(true);
  });

  it('avisa si una regla tiene otro plazo', () => {
    const cambiadas = reglas.map((r) =>
      r.ID === 'revisadas-respaldo-15-dias' ? { ...r, Expiration: { Days: 1 } } : r,
    );
    const { iguales, salida } = comparar({ Rules: cambiadas });
    expect(iguales).toBe(false);
    expect(salida).toContain('revisadas-respaldo-15-dias es distinta');
  });

  it('avisa si falta una regla o sobra otra', () => {
    const { iguales, salida } = comparar({
      Rules: [
        ...reglas.slice(1),
        { ID: 'regla-a-mano', Status: 'Enabled', Filter: {}, Expiration: { Days: 3 } },
      ],
    });
    expect(iguales).toBe(false);
    expect(salida).toContain(`falta la regla ${String(reglas[0]?.ID)}`);
    expect(salida).toContain('sobra la regla regla-a-mano');
  });

  it('avisa si el bucket no tiene ciclo de vida', () => {
    expect(comparar({ Rules: [] }).iguales).toBe(false);
  });
});

describe('comun.sh (sin AWS)', () => {
  const archivoLocal = join(mkdtempSync(join(tmpdir(), 'obravecina-')), '.aws-local.env');

  it('guarda y lee valores por perfil y entorno, y reemplaza sin duplicar', () => {
    expect(bashComun('clave_local BUCKET_FOTOS', archivoLocal)).toBe(
      'BUCKET_FOTOS__obravecina__preview\n',
    );
    bashComun('guardar_local BUCKET_FOTOS__obravecina__preview uno', archivoLocal);
    bashComun('guardar_local BUCKET_FOTOS__obravecina__preview dos', archivoLocal);
    expect(bashComun('leer_local BUCKET_FOTOS__obravecina__preview', archivoLocal)).toBe('dos\n');
    expect(readFileSync(archivoLocal, 'utf8').match(/BUCKET_FOTOS__/g)).toHaveLength(1);
    expect(statSync(archivoLocal).mode & 0o077).toBe(0);
  });

  it('la plantilla reemplaza los marcadores y da JSON válido', () => {
    const salida = bashComun(
      'f=$(plantilla cors.json ORIGEN https://preview-ab12--obravecina.amplify.app); cat "$f"; rm -f "$f"',
      archivoLocal,
    );
    expect(JSON.parse(salida).CORSRules[0].AllowedOrigins).toEqual([
      'https://preview-ab12--obravecina.amplify.app',
    ]);
  });

  it('el archivo local está fuera de git', () => {
    expect(leer('.gitignore')).toMatch(/^\/\.aws-local\.env$/m);
  });
});

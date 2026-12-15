import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * 001/research.md D-08: las reglas de ciclo de vida del bucket de fotos son solo un respaldo del
 * borrado que hace la app. Nunca deben borrar una foto antes de su plazo (009 FR-019).
 */
const raiz = new URL('../../', import.meta.url);

interface Regla {
  ID: string;
  Filter: { Prefix?: string };
  Status: string;
  Expiration?: { Days: number };
  AbortIncompleteMultipartUpload?: { DaysAfterInitiation: number };
}

const reglas = (
  JSON.parse(readFileSync(new URL('platform/aws/s3-ciclo-de-vida.json', raiz), 'utf8')) as {
    Rules: Regla[];
  }
).Rules;

function diasDe(prefijo: string): number | undefined {
  return reglas.find((r) => r.Filter.Prefix === prefijo)?.Expiration?.Days;
}

/** Máximo del rango de un parámetro en el inventario de la 009 ("7–14 días" → 14). */
function maximoDelInventario(clave: string): number {
  const spec = readFileSync(new URL('specs/009-configuracion-instalacion/spec.md', raiz), 'utf8');
  const fila = spec.split('\n').find((l) => l.startsWith(`| \`${clave}\` |`));
  if (!fila) throw new Error(`${clave} no está en el inventario de la 009`);
  const rango = fila.split('|')[3] ?? '';
  const numeros = [...rango.matchAll(/\d+/g)].map((m) => Number(m[0]));
  return Math.max(...numeros);
}

describe('ciclo de vida del bucket de fotos (D-08)', () => {
  it('todas las reglas están activas', () => {
    expect(reglas.every((r) => r.Status === 'Enabled')).toBe(true);
  });

  it('revisadas/ (espera moderación) dura más que el máximo de fotos.cuarentena_max_dias', () => {
    expect(diasDe('revisadas/')).toBe(maximoDelInventario('fotos.cuarentena_max_dias') + 1);
  });

  it('cuarentena/ (subida sin revisar) se borra a 1 día como respaldo', () => {
    expect(diasDe('cuarentena/')).toBe(1);
  });

  it('aprobadas/ y reducidas/ no tienen regla: dependen del cierre de la obra', () => {
    for (const prefijo of ['aprobadas/', 'reducidas/']) {
      expect(reglas.some((r) => (r.Filter.Prefix ?? '').startsWith(prefijo))).toBe(false);
    }
    // Ninguna regla de vencimiento cubre todo el bucket.
    expect(reglas.some((r) => r.Expiration && !r.Filter.Prefix)).toBe(false);
  });

  it('las subidas multiparte incompletas se borran a 1 día', () => {
    expect(reglas.some((r) => r.AbortIncompleteMultipartUpload?.DaysAfterInitiation === 1)).toBe(
      true,
    );
  });
});

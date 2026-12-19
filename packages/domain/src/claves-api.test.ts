import { describe, expect, it } from 'vitest';
import {
  ALCANCES,
  claveEnUrl,
  generarClaveCliente,
  hashClave,
  leerBearer,
  prefijoClave,
  tieneAlcance,
} from './claves-api.js';

describe('generarClaveCliente (D-113, FR-023, FR-024)', () => {
  it('da ovk_<entorno>_<prefijo 8>_<secreto base32 de 32 bytes>', () => {
    const k = generarClaveCliente('prod');
    expect(k).toMatch(/^ovk_prod_[A-Z2-7]{8}_[A-Z2-7]{52}$/);
  });

  it('en la demostración empieza con ovk_demo_', () => {
    expect(generarClaveCliente('demo')).toMatch(/^ovk_demo_[A-Z2-7]{8}_[A-Z2-7]{52}$/);
  });

  it('es distinta cada vez y el prefijo se puede leer', () => {
    const a = generarClaveCliente('demo');
    const b = generarClaveCliente('demo');
    expect(a).not.toBe(b);
    expect(prefijoClave(a)).toBe(a.split('_')[2]);
    expect(prefijoClave('basura')).toBeNull();
  });
});

describe('hashClave', () => {
  it('es sha256 (32 bytes), estable y distinto por clave', async () => {
    const h = await hashClave('ovk_demo_AAAAAAAA_' + 'A'.repeat(52));
    expect(h).toBeInstanceOf(Uint8Array);
    expect(h.length).toBe(32);
    // sha256("abc") de referencia: confirma que es SHA-256 puro sobre los bytes UTF-8.
    const abc = Array.from(await hashClave('abc'), (b) => b.toString(16).padStart(2, '0')).join('');
    expect(abc).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await hashClave('x')).not.toEqual(await hashClave('y'));
  });
});

describe('leerBearer (FR-023)', () => {
  const clave = 'ovk_demo_ABCDEFGH_' + 'A2'.repeat(26);
  it('acepta solo Bearer <clave>', () => {
    expect(leerBearer(`Bearer ${clave}`)).toBe(clave);
    expect(leerBearer(`bearer ${clave}`)).toBe(clave);
  });

  it.each([
    undefined,
    null,
    '',
    'Bearer',
    'Bearer ',
    'Basic abc',
    'Token ovk_demo_ABCDEFGH_' + 'A'.repeat(52),
    'Bearer  ovk_demo_ABCDEFGH_' + 'A'.repeat(52),
    'Bearer ovk_demo_ABCDEFGH_' + 'A'.repeat(52) + ' extra',
    'Bearer otra-cosa',
    'Bearer ovk_demo_ABCDEFGH_' + 'A'.repeat(51),
    'ovk_demo_ABCDEFGH_' + 'A'.repeat(52),
  ])('rechaza %j', (valor) => {
    expect(leerBearer(valor)).toBeNull();
  });
});

describe('claveEnUrl (FR-023)', () => {
  it('detecta ovk_ en cualquier parámetro de consulta', () => {
    expect(claveEnUrl('https://x.example/v1/obras?a=ovk_demo_ABCDEFGH_AAAA')).toBe(true);
    expect(claveEnUrl('/v1/obras?pagina=2&z=ovk_prod_x')).toBe(true);
    expect(claveEnUrl('/v1/obras?z=%6Fvk_prod_x')).toBe(true);
  });

  it.each(['api_key', 'apikey', 'clave', 'token', 'access_token', 'API_KEY', 'Access_Token'])(
    'detecta el nombre de parámetro %s',
    (n) => {
      expect(claveEnUrl(`/v1/obras?${n}=abc`)).toBe(true);
      expect(claveEnUrl(`/v1/obras?otro=1&${n}=`)).toBe(true);
    },
  );

  it('no marca URLs sin clave', () => {
    expect(claveEnUrl('/v1/obras?pagina=2&por_pagina=50')).toBe(false);
    expect(claveEnUrl('/v1/obras')).toBe(false);
    expect(claveEnUrl('https://x.example/v1/obras/DEMO-0001')).toBe(false);
    expect(claveEnUrl('/v1/obras?tokenizar=1')).toBe(false);
  });
});

describe('tieneAlcance (FR-025)', () => {
  it('exige el alcance en la lista de la clave', () => {
    expect(tieneAlcance(['obras:escribir'], 'obras:escribir')).toBe(true);
    expect(tieneAlcance(['obras:escribir'], 'webhooks:suscribir')).toBe(false);
    expect(tieneAlcance([], 'obras:escribir')).toBe(false);
  });

  it('los alcances conocidos son los de data-model', () => {
    expect([...ALCANCES]).toEqual(['obras:escribir', 'webhooks:suscribir']);
  });
});

import { describe, expect, it } from 'vitest';
import { cifrarSecreto, descifrarSecreto, generarSecretoWebhook } from './cifrado.js';

const clave = Uint8Array.from({ length: 32 }, (_, i) => i + 1);
const ID = '5b0a0c0e-4b6f-4d0e-8f4e-0000000000a1';
const SECRETO = 'whsec_demo_0000000000000000000000000000';

describe('cifrarSecreto / descifrarSecreto (D-115)', () => {
  it('descifra lo que cifró', async () => {
    const c = await cifrarSecreto(clave, ID, SECRETO);
    expect(c).not.toContain(SECRETO);
    expect(await descifrarSecreto(clave, ID, c)).toBe(SECRETO);
  });

  it('usa un nonce distinto en cada cifrado', async () => {
    const [a, b] = await Promise.all([
      cifrarSecreto(clave, ID, SECRETO),
      cifrarSecreto(clave, ID, SECRETO),
    ]);
    expect(a).not.toBe(b);
    expect(await descifrarSecreto(clave, ID, a)).toBe(await descifrarSecreto(clave, ID, b));
  });

  it('descifrar con otro id (dato asociado) falla', async () => {
    const c = await cifrarSecreto(clave, ID, SECRETO);
    await expect(
      descifrarSecreto(clave, '5b0a0c0e-4b6f-4d0e-8f4e-0000000000a2', c),
    ).rejects.toThrow();
  });

  it('descifrar con otra clave falla', async () => {
    const c = await cifrarSecreto(clave, ID, SECRETO);
    await expect(
      descifrarSecreto(
        clave.map((x) => x ^ 1),
        ID,
        c,
      ),
    ).rejects.toThrow();
  });

  it('un byte cambiado en el texto cifrado falla', async () => {
    const c = await cifrarSecreto(clave, ID, SECRETO);
    const [version, nonce, datos] = c.split('.') as [string, string, string];
    const alterado = `${datos[0] === 'A' ? 'B' : 'A'}${datos.slice(1)}`;
    await expect(descifrarSecreto(clave, ID, `${version}.${nonce}.${alterado}`)).rejects.toThrow();
    const otroNonce = `${nonce[0] === 'A' ? 'B' : 'A'}${nonce.slice(1)}`;
    await expect(descifrarSecreto(clave, ID, `${version}.${otroNonce}.${datos}`)).rejects.toThrow();
  });

  it('rechaza una clave que no es de 32 bytes y un formato desconocido', async () => {
    await expect(cifrarSecreto(new Uint8Array(16), ID, SECRETO)).rejects.toThrow();
    await expect(descifrarSecreto(clave, ID, 'basura')).rejects.toThrow();
    await expect(descifrarSecreto(clave, ID, 'v2.AAAA.BBBB')).rejects.toThrow();
  });
});

describe('generarSecretoWebhook (D-115)', () => {
  it('da whsec_ y el base64url de 32 bytes', () => {
    const s = generarSecretoWebhook();
    expect(s).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
  });

  it('es distinto cada vez', () => {
    expect(generarSecretoWebhook()).not.toBe(generarSecretoWebhook());
  });
});

import { describe, expect, it } from 'vitest';
import { AlmacenFotosEnMemoria } from '../../packages/adapters-local/src/index.js';
import { objetoReducido } from '../../packages/domain/src/reducidas.js';
import {
  AlmacenNoLocalError,
  comprobarAlmacenLocal,
  fotosDemo,
  generarFotosDemo,
  generarImagenSintetica,
} from './generar-fotos-demo.js';

/** 007 D-107: imágenes sintéticas de la demostración, solo contra un almacén local. */

const LOCAL = {
  OBRAVECINA_ARCHIVOS: 'seaweedfs',
  OBRAVECINA_S3_ENDPOINT: 'http://localhost:8333',
};

describe('claves fijas de la demostración', () => {
  it('son 24 claves de 22 caracteres, distintas, con las semanas de la siembra', () => {
    const fotos = fotosDemo();
    expect(fotos).toHaveLength(24);
    expect(new Set(fotos.map((f) => f.clave)).size).toBe(24);
    for (const f of fotos) expect(f.clave).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const por = (codigo: string) => fotos.filter((f) => f.codigo === codigo);
    expect(por('K7MPQ2RX')).toHaveLength(10);
    expect(por('H4TWN8CE')).toHaveLength(10);
    expect(por('Z3VFB6JY').map((f) => f.semana)).toEqual([7, 8, 9, 10]);
  });

  it('coinciden con la fórmula de la migración (Demo + código + semana + 8 A)', () => {
    expect(fotosDemo()[0]?.clave).toBe('DemoK7MPQ2RX01AAAAAAAA');
    expect(fotosDemo().find((f) => f.codigo === 'Z3VFB6JY' && f.semana === 10)?.clave).toBe(
      'DemoZ3VFB6JY10AAAAAAAA',
    );
  });

  it('las fechas son lunes de siete en siete días y la última es el 14 de diciembre de 2026', () => {
    const k7 = fotosDemo().filter((f) => f.codigo === 'K7MPQ2RX');
    expect(k7[0]?.fecha).toBe('2026-10-12');
    expect(k7.at(-1)?.fecha).toBe('2026-12-14');
  });
});

describe('generarFotosDemo', () => {
  it('guarda 480 y 1280 de cada foto en reducidas/v-{clave}-{ancho}.webp', async () => {
    const almacen = new AlmacenFotosEnMemoria();
    const pedidos: [string, number][] = [];
    const n = await generarFotosDemo(almacen, async (foto, ancho) => {
      pedidos.push([foto.clave, ancho]);
      return new Uint8Array([1]);
    });
    expect(n).toBe(48);
    for (const foto of fotosDemo()) {
      for (const ancho of [480, 1280]) {
        expect(await almacen.existe(objetoReducido(foto.clave, ancho))).toBe(true);
      }
    }
    expect(pedidos).toHaveLength(48);
  });

  it('es repetible: una segunda corrida deja lo mismo', async () => {
    const almacen = new AlmacenFotosEnMemoria();
    const imagen = async () => new Uint8Array([7]);
    await generarFotosDemo(almacen, imagen);
    expect(await generarFotosDemo(almacen, imagen)).toBe(48);
  });

  it('la imagen sintética es un WebP del ancho pedido', async () => {
    const foto = fotosDemo()[0];
    if (!foto) throw new Error('sin fotos');
    const bytes = await generarImagenSintetica(foto, 480);
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe('RIFF');
    expect(new TextDecoder().decode(bytes.slice(8, 12))).toBe('WEBP');
  });
});

describe('se niega a correr si el almacén no es local', () => {
  it('acepta SeaweedFS en localhost y en 127.0.0.1', () => {
    expect(() => comprobarAlmacenLocal(LOCAL)).not.toThrow();
    expect(() =>
      comprobarAlmacenLocal({ ...LOCAL, OBRAVECINA_S3_ENDPOINT: 'http://127.0.0.1:8333' }),
    ).not.toThrow();
  });

  it('rechaza S3 de AWS, aunque el endpoint sea local', () => {
    expect(() => comprobarAlmacenLocal({ ...LOCAL, OBRAVECINA_ARCHIVOS: 's3' })).toThrow(
      AlmacenNoLocalError,
    );
  });

  it('rechaza un endpoint remoto, sin endpoint o inválido', () => {
    for (const endpoint of ['https://s3.us-east-2.amazonaws.com', undefined, 'no es una url']) {
      expect(() => comprobarAlmacenLocal({ ...LOCAL, OBRAVECINA_S3_ENDPOINT: endpoint })).toThrow(
        AlmacenNoLocalError,
      );
    }
  });

  it('rechaza si no hay almacén configurado', () => {
    expect(() => comprobarAlmacenLocal({})).toThrow(AlmacenNoLocalError);
  });
});

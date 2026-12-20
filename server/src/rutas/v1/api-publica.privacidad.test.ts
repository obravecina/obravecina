import { describe, expect, it } from 'vitest';
import type { InstantaneaPublica } from '@obravecina/ports';
import { CODIGO, CUI, instantanea, montarApiPublica } from './prueba-api-publica.js';

/**
 * 008 FR-005, SC-007: ninguna respuesta pública trae datos privados. Los datos trampa están donde
 * peor podrían llegar: dentro de la propia fila de la instantánea (campos que ningún tipo admite)
 * y en las tablas privadas del resto del sistema, que la lectura ni consulta.
 */

const TRAMPAS = [
  'COMENTARIO-PRIVADO-77',
  'CASO-PRIVADO-AB12',
  'contacto-privado@example.test',
  '+51 999 000 111',
  'FUNCIONARIO-PRIVADO-Ruiz',
  'FOTO-SIN-APROBAR-ZZ',
];

/** La instantánea de siempre, con basura privada metida en cada nivel por un cast. */
function conTrampas(): InstantaneaPublica {
  const base = instantanea();
  const sucia = {
    ...base,
    comentarios: [TRAMPAS[0]],
    casos: [{ codigo: TRAMPAS[1] }],
    contacto: TRAMPAS[2],
    funcionarios: [{ nombre: TRAMPAS[4], telefono: TRAMPAS[3] }],
    obra: { ...base.obra, contacto: TRAMPAS[2], funcionario: TRAMPAS[4] },
    ficha: {
      queSeConstruye: 'Parque',
      ejecutor: 'Consorcio Demo',
      monto: 1000,
      moneda: 'PEN',
      plazoInicio: '2026-01-01',
      plazoFin: '2026-12-31',
      avancePct: 40,
      fuente: 'Demostración',
      datosAl: base.generadaEn,
      contacto: TRAMPAS[3],
    },
    puntos: base.puntos.map((p) => ({
      ...p,
      comentarios: [TRAMPAS[0]],
      codigoCaso: TRAMPAS[1],
      fotosSinAprobar: [TRAMPAS[5]],
      cuadros: p.cuadros.map((c) => ({ ...c, capturaId: TRAMPAS[5], comentario: TRAMPAS[0] })),
    })),
    respuestas: [
      {
        id: 'r1',
        publicadaEn: base.generadaEn,
        es: 'Gracias por su aporte',
        en: null,
        enAprobado: false,
        autor: TRAMPAS[4],
        casoCodigo: TRAMPAS[1],
      },
    ],
  };
  return sucia as unknown as InstantaneaPublica;
}

describe('privacidad de las lecturas (T074; FR-005, SC-007)', () => {
  it('ninguna respuesta contiene comentarios, casos, contactos, funcionarios ni fotos sin aprobar', async () => {
    const m = await montarApiPublica(conTrampas());
    const cuerpos: string[] = [];
    for (const ruta of [`/${CUI}/resumen`, `/${CUI}/puntos/${CODIGO}/time-lapse`]) {
      for (const idioma of ['es', 'en']) {
        const r = await m.leer(ruta, { 'Accept-Language': idioma });
        expect(r.status).toBe(200);
        cuerpos.push(await r.text());
      }
    }
    // La respuesta sí lleva lo público, para que la búsqueda no pase por una respuesta vacía.
    expect(cuerpos[0]).toContain('Gracias por su aporte');
    for (const cuerpo of cuerpos) {
      for (const trampa of TRAMPAS) expect(cuerpo).not.toContain(trampa);
      for (const campo of [
        'comentario',
        'codigoCaso',
        'casoCodigo',
        'contacto',
        'funcionario',
        'autor',
        'capturaId',
      ]) {
        expect(cuerpo.toLowerCase()).not.toContain(campo.toLowerCase());
      }
    }
  });

  it('las cabeceras tampoco llevan datos privados ni Set-Cookie', async () => {
    const m = await montarApiPublica(conTrampas());
    const r = await m.leer(`/${CUI}/resumen`);
    const cabeceras = JSON.stringify([...r.headers.entries()]);
    for (const trampa of TRAMPAS) expect(cabeceras).not.toContain(trampa);
    expect(r.headers.get('set-cookie')).toBeNull();
  });

  it('la lectura no consulta tablas privadas: solo la instantánea (leer)', async () => {
    const m = await montarApiPublica(conTrampas());
    m.llamadas.length = 0;
    await m.leer(`/${CUI}/resumen`);
    await m.leer(`/${CUI}/puntos/${CODIGO}/time-lapse`);
    expect(new Set(m.llamadas)).toEqual(new Set(['leer']));
  });
});

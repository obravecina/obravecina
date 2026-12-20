/**
 * 009 FR-019; D-143. Vencimiento de las fotos: la cuarentena corre desde `enviada_en`, las
 * aprobadas desde `terminada_en` de la obra. Misma regla que `capturas_vencidas_por_plazo`.
 */
import { describe, expect, it } from 'vitest';
import { objetosDeCaptura, porVencer, venceEn, type CapturaConservacion } from './conservacion.js';

const parametros = { cuarentenaMaxDias: 14, aprobadasTrasCierreDias: 1825 };
const dia = 24 * 60 * 60 * 1000;
const enviada = new Date('2026-12-01T10:00:00Z');
const terminada = new Date('2026-06-01T00:00:00Z');

const captura = (estado: CapturaConservacion['estado']): CapturaConservacion => ({
  estado,
  enviadaEn: enviada,
});

describe('venceEn (FR-019, D-143)', () => {
  it('una captura en cuarentena vence a los días de cuarentena desde enviada_en', () => {
    expect(venceEn(captura('en_cuarentena'), { terminadaEn: null }, parametros)).toEqual(
      new Date(enviada.getTime() + 14 * dia),
    );
  });

  it('una captura revisada sigue en la cola y vence igual', () => {
    expect(venceEn(captura('revisada'), { terminadaEn: null }, parametros)).toEqual(
      new Date(enviada.getTime() + 14 * dia),
    );
  });

  it('la cuarentena no depende de la obra', () => {
    expect(venceEn(captura('en_cuarentena'), { terminadaEn: terminada }, parametros)).toEqual(
      new Date(enviada.getTime() + 14 * dia),
    );
  });

  it('una aprobada de una obra terminada vence desde terminada_en', () => {
    expect(venceEn(captura('aprobada'), { terminadaEn: terminada }, parametros)).toEqual(
      new Date(terminada.getTime() + 1825 * dia),
    );
  });

  it('una aprobada de una obra sin terminar no vence (null)', () => {
    expect(venceEn(captura('aprobada'), { terminadaEn: null }, parametros)).toBeNull();
  });

  it('con la obra reabierta (terminada_en = null) el plazo se suspende', () => {
    expect(venceEn(captura('aprobada'), { terminadaEn: null }, parametros)).toBeNull();
    expect(venceEn(captura('en_cuarentena'), { terminadaEn: null }, parametros)).not.toBeNull();
  });

  it.each(['reservada', 'rechazada', 'vencida'] as const)(
    'una captura %s no entra en este plazo',
    (estado) => {
      expect(venceEn(captura(estado), { terminadaEn: terminada }, parametros)).toBeNull();
    },
  );

  it('usa los plazos que recibe (el valor vigente de la municipalidad)', () => {
    expect(
      venceEn(
        captura('aprobada'),
        { terminadaEn: terminada },
        { ...parametros, aprobadasTrasCierreDias: 730 },
      ),
    ).toEqual(new Date(terminada.getTime() + 730 * dia));
  });
});

describe('porVencer (FR-019, US7-4)', () => {
  const vence = new Date('2026-12-15T10:00:00Z');

  it('es verdadero cuando faltan los días de aviso o menos', () => {
    expect(porVencer(vence, new Date(vence.getTime() - 3 * dia), 3)).toBe(true);
    expect(porVencer(vence, new Date(vence.getTime() - 1 * dia), 3)).toBe(true);
  });

  it('es falso cuando falta más que el aviso', () => {
    expect(porVencer(vence, new Date(vence.getTime() - 3 * dia - 1), 3)).toBe(false);
  });

  it('sigue verdadero una vez vencida (aún no la borró la tarea)', () => {
    expect(porVencer(vence, new Date(vence.getTime() + 1000), 3)).toBe(true);
  });

  it('sin fecha de vencimiento nunca está por vencer', () => {
    expect(porVencer(null, new Date(), 3)).toBe(false);
  });
});

describe('objetosDeCaptura (D-143, 004 D-52)', () => {
  it('incluye el objeto de la etapa vecina', () => {
    expect(objetosDeCaptura('cuarentena/a.webp')).toEqual([
      'cuarentena/a.webp',
      'revisadas/a.webp',
    ]);
    expect(objetosDeCaptura('revisadas/a.webp')).toEqual(['revisadas/a.webp', 'cuarentena/a.webp']);
  });

  it('una aprobada solo tiene el suyo', () => {
    expect(objetosDeCaptura('aprobadas/a.webp')).toEqual(['aprobadas/a.webp']);
  });
});

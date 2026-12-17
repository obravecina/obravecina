import { describe, expect, it } from 'vitest';
import { en } from './en.js';
import { es } from './es.js';

function claves(objeto: object, prefijo = ''): string[] {
  return Object.entries(objeto).flatMap(([clave, valor]) =>
    typeof valor === 'string'
      ? [`${prefijo}${clave}`]
      : claves(valor as object, `${prefijo}${clave}.`),
  );
}

function valores(objeto: object): string[] {
  return Object.values(objeto).flatMap((v) => (typeof v === 'string' ? [v] : valores(v as object)));
}

describe('catálogos de mensajes (principio IX)', () => {
  it('el inglés tiene exactamente las mismas claves que el español', () => {
    expect(claves(en).sort()).toEqual(claves(es).sort());
  });

  it('ningún texto está vacío', () => {
    for (const texto of [...valores(es), ...valores(en)]) expect(texto.trim()).not.toBe('');
  });

  it('cada texto usa las mismas variables {{…}} en los dos idiomas', () => {
    const variables = (texto: string) =>
      [...texto.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();
    const porClave = (objeto: object, prefijo = ''): [string, string][] =>
      Object.entries(objeto).flatMap(([clave, valor]) =>
        typeof valor === 'string'
          ? [[`${prefijo}${clave}`, valor] as [string, string]]
          : porClave(valor as object, `${prefijo}${clave}.`),
      );
    const ingles = new Map(porClave(en));
    for (const [clave, texto] of porClave(es)) {
      expect(variables(ingles.get(clave) ?? ''), clave).toEqual(variables(texto));
    }
  });

  it('FR-019: el aviso de privacidad dice cuánto espera la ubicación en la cola', () => {
    expect(es.privacidad.aviso.cola).toContain('{{horas}}');
    expect(en.privacidad.aviso.cola).toContain('{{horas}}');
  });

  it('FR-014: la captura tiene aviso, privacidad, permisos, guía, errores del contrato y pendientes', () => {
    const obligatorias = [
      'captura.noIngreses',
      'privacidad.aviso.titulo',
      'privacidad.aviso.ubicacion',
      'privacidad.aviso.cola',
      'privacidad.aviso.difuminado',
      'privacidad.aviso.identificador',
      'privacidad.aviso.huellaRed',
      'privacidad.aviso.politica',
      'privacidad.aviso.aceptar',
      'privacidad.pagina.titulo',
      'privacidad.pagina.intro',
      'permisos.titulo',
      'permisos.camara',
      'permisos.ubicacion',
      'permisos.orientacion',
      'permisos.continuar',
      'captura.guia.buscando_ubicacion',
      'captura.guia.fuera_del_radio',
      'captura.guia.ubicacion_imprecisa',
      'captura.guia.alineando',
      'captura.guia.alineado',
      'captura.guia.disparada',
      'captura.guia.manual_disponible',
      'captura.guia.orientacionDenegada',
      'captura.guia.sinSilueta',
      'captura.guia.sinBrujulaNiSilueta',
      'mapa.enlace',
      'mapa.titulo',
      'mapa.lienzo',
      'mapa.indicacion',
      'mapa.cargando',
      'mapa.error',
      'mapa.vacio',
      'mapa.obra',
      'mapa.distancia',
      'mapa.ir',
      'pendientes.enlace',
      'pendientes.titulo',
      'pendientes.vacia',
      'pendientes.foto',
      'pendientes.borrar',
      'pendientes.vencidas',
      ...[
        'punto_no_encontrado',
        'punto_inactivo',
        'fuera_del_radio',
        'ya_capturado_hoy',
        'captura_vencida',
        'pedido_invalido',
        'captura_no_encontrada',
        'archivo_no_recibido',
      ].map((codigo) => `errores.captura.${codigo}`),
    ];
    const presentes = new Set(claves(es));
    for (const clave of obligatorias) expect(presentes.has(clave), clave).toBe(true);
  });
});

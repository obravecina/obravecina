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

  it('FR-019 FR-030: toda clave nueva del panel existe en es.ts y en.ts, y las etiquetas de inglés están en el catálogo', () => {
    const obligatoriasPanel = [
      'panel.entrar',
      'panel.entrarDemo',
      'panel.demoBanner',
      'panel.privacidad',
      'panel.aviso',
      'panel.obra.preocupaciones',
      'panel.obra.tendencia',
      'panel.obra.puntosSinFotos',
      'panel.obra.respuestasTitulo',
      'panel.obra.verRespuestas',
      'panel.fotos.titulo',
      'panel.fotos.motivos.no_muestra_la_obra',
      'panel.fotos.motivos.datos_personales_visibles',
      'panel.fotos.motivos.contenido_inapropiado',
      'panel.fotos.motivos.duplicada',
      'panel.fotos.motivos.borrosa_o_mal_encuadrada',
      'panel.comentarios.titulo',
      'panel.auditoriaVista.titulo',
      'panel.auditoriaVista.acciones.respuesta_publicada',
      'panel.auditoriaVista.acciones.respuesta_editada',
      'panel.auditoriaVista.acciones.respuesta_retirada',
      'panel.auditoriaVista.acciones.respuesta_ingles_aprobado',
      'panel.auditoriaVista.acciones.configuracion_ingles_cambiado',
      'panel.funcionariosVista.titulo',
      'panel.respuestas.titulo',
      'panel.respuestas.guardarBorrador',
      'panel.respuestas.proponerIngles',
      'panel.respuestas.aprobarIngles',
      'panel.respuestas.publicar',
      'panel.respuestas.retirar',
      'panel.respuestas.etiquetaTraduccionAprobada',
      'panel.respuestas.etiquetaPublicadoEspanol',
      ...[
        'texto_muy_largo',
        'cita_invalida',
        'captura_invalida',
        'ingles_desactivado',
        'ingles_sin_aprobacion',
        'traduccion_no_disponible',
        'traduccion_fallida',
        'ya_publicada',
      ].map((codigo) => `errores.panel.${codigo}`),
    ];
    const clavesEs = new Set(claves(es));
    const clavesEn = new Set(claves(en));
    for (const clave of obligatoriasPanel) {
      expect(clavesEs.has(clave), `es: ${clave}`).toBe(true);
      expect(clavesEn.has(clave), `en: ${clave}`).toBe(true);
    }
    expect(en.panel.respuestas.etiquetaTraduccionAprobada).toBe(
      'Machine translation approved by the municipality',
    );
    expect(en.panel.respuestas.etiquetaPublicadoEspanol).toBe('Published in Spanish');
  });
  it('FR-016: las pantallas de preguntas con código y sus errores existen en es.ts y en.ts', () => {
    const obligatorias = [
      'caso.titulo',
      'caso.etiqueta',
      'caso.contador',
      'caso.avisoDatos',
      'caso.sinContacto',
      'caso.enviar',
      'caso.enviado.titulo',
      'caso.enviado.codigo',
      'caso.enviado.copiar',
      'caso.ficha.titulo',
      'caso.ficha.noDisponible',
      'caso.ficha.datosAl',
      'caso.mis.titulo',
      'caso.mis.quitar',
      'caso.mis.otro.titulo',
      'caso.mis.ver',
      ...[
        'pregunta',
        'meSirvio',
        'noMeSirvio',
        'error',
        'noDisponible',
        'soloLectura',
        'nueva',
        'anterior',
      ].map((c) => `caso.reaccion.${c}`),
      ...[
        'en_revision',
        'atencion_personal',
        'respondido',
        'cerrado',
        'archivado',
        'no_encontrado',
      ].map((e) => `caso.estado.${e}`),
      'caso.vencido',
      'caso.archivadoCanal',
      ...[
        'pedido_invalido',
        'campo_no_permitido',
        'obra_no_encontrada',
        'pregunta_vacia',
        'pregunta_larga',
        'limite_diario',
        'sin_conexion',
      ].map((c) => `errores.casos.${c}`),
    ];
    const clavesEs = new Set(claves(es));
    const clavesEn = new Set(claves(en));
    for (const clave of obligatorias) {
      expect(clavesEs.has(clave), `es: ${clave}`).toBe(true);
      expect(clavesEn.has(clave), `en: ${clave}`).toBe(true);
    }
  });

  it('FR-016: las pantallas de emergencia, denuncia, configuración y preguntas frecuentes existen en es.ts y en.ts', () => {
    const obligatorias = [
      ...[
        'titulo',
        'emergencia',
        'denuncia',
        'consulta',
        'ayudaEmergencia',
        'ayudaDenuncia',
        'ayudaConsulta',
      ].map((k) => `caso.via.${k}`),
      ...['titulo', 'intro', 'llamar', 'municipalidad', 'pregunta', 'seguir', 'volver'].map(
        (k) => `caso.emergencia.${k}`,
      ),
      ...['titulo', 'intro', 'sinCanal', 'llamar', 'abrir', 'aviso', 'seguir', 'volver'].map(
        (k) => `caso.denuncia.${k}`,
      ),
      ...[
        'titulo',
        'obra',
        'cargando',
        'vacia',
        'error',
        'traduccionAprobada',
        'publicadaEnEspanol',
        'enlace',
      ].map((k) => `caso.frecuentes.${k}`),
      'panel.casos.config.titulo',
      'panel.casos.config.enlace',
      'panel.casos.config.soloAdministracion',
      'panel.casos.config.canales.titulo',
      'panel.casos.config.canales.guardar',
      'panel.casos.config.palabras.defecto',
      'panel.casos.config.palabras.agregar',
      'panel.casos.config.palabras.soloAgregar',
      'panel.casos.errores.palabra_del_dominio',
      'panel.casos.errores.frecuente_no_permitida',
      'panel.casos.frecuente.publicar',
      'panel.casos.frecuente.aviso',
      'panel.casos.frecuente.proponerEn',
      'panel.casos.frecuente.aprobarEn',
    ];
    const clavesEs = new Set(claves(es));
    const clavesEn = new Set(claves(en));
    for (const clave of obligatorias) {
      expect(clavesEs.has(clave), `es: ${clave}`).toBe(true);
      expect(clavesEn.has(clave), `en: ${clave}`).toBe(true);
    }
  });

  it('FR-025: las notas de las preguntas frecuentes en inglés son las del contrato', () => {
    expect(en.caso.frecuentes.traduccionAprobada).toBe(
      'Machine translation approved by the municipality',
    );
    expect(en.caso.frecuentes.publicadaEnEspanol).toBe('Published in Spanish');
  });

  it('007 T035: la página pública, el retiro de fotos y el código de inserción están en ES y EN', () => {
    const obligatorias = [
      'publica.cargando',
      'publica.noEncontrada',
      'publica.error',
      'publica.terminada',
      'publica.invitacion',
      'publica.ficha.titulo',
      'publica.ficha.datosAl',
      'publica.ficha.noDisponible',
      'publica.puntos.inactivo',
      'publica.puntos.sinFotos',
      'publica.reproductor.reproducir',
      'publica.reproductor.pausar',
      'publica.reproductor.anterior',
      'publica.reproductor.siguiente',
      'publica.reproductor.cuadroAlt',
      'panel.fotos.retirar.boton',
      'panel.fotos.retirar.motivo',
      'panel.obra.insertar.codigo',
      'panel.obra.insertar.titulo_marco',
      'errores.panel.motivo_vacio',
      'errores.panel.motivo_muy_largo',
    ];
    const enEs = new Set(claves(es));
    const enEn = new Set(claves(en));
    for (const clave of obligatorias) {
      expect(enEs.has(clave), `es: ${clave}`).toBe(true);
      expect(enEn.has(clave), `en: ${clave}`).toBe(true);
    }
    expect(es.publica.puntos.sinFotos).toBe('Todavía no hay fotos de este punto');
    expect(es.publica.noEncontrada).toBe('No encontramos esta obra');
    expect(es.publica.terminada).toBe('Obra terminada');
    expect(es.publica.reproductor.cuadroAlt).toBe('{{punto}}, {{fecha}}');
    expect(en.publica.reproductor.cuadroAlt).toBe('{{punto}}, {{fecha}}');
  });
});

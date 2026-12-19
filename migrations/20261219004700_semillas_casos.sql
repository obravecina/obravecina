-- 006 T037: semillas de demostración de preguntas con código de caso (006/quickstart.md;
-- principio X). Solo datos inventados: sin direcciones, teléfonos ni nombres reales. Va después de
-- las tablas de T026 a T031 y de las semillas de la 005, que crean la municipalidad y las obras.
-- Aditiva. Los códigos de demostración son fijos y están en `tests/db/README.md`; la base guarda
-- solo `sha256('codigo-caso' || 0x00 || código)` en base64url, como el dominio.

-- Obra A (e…0011): ficha oficial de demostración. Obra B (e…0012): sin ficha.
insert into public.fichas_obra
  (obra_id, que_se_construye, ejecutor, monto, moneda, plazo_inicio, plazo_fin, avance_pct, fuente, datos_al)
values
  ('e0000000-0000-4000-8000-000000000011',
   'Mejoramiento del parque de ejemplo: veredas, áreas verdes y juegos infantiles',
   'Consorcio Ejemplo S. A. (demostración)', 1250000.00, 'PEN',
   date '2026-03-01', date '2027-02-28', 42.50,
   'Datos de demostración', timestamptz '2026-12-01 12:00:00+00')
on conflict (obra_id) do nothing;

-- Canales de la municipalidad de demostración.
insert into public.canales_oficiales
  (id, municipalidad_id, tipo, tema, nombre_es, nombre_en, telefono, enlace, orden, activo)
values
  ('e0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-000000000001',
   'denuncia', null, 'Línea de denuncias de ejemplo', 'Example reporting line',
   null, 'https://ejemplo.invalid/denuncias', 1, true),
  ('e0000000-0000-4000-8000-0000000000a2', 'e0000000-0000-4000-8000-000000000001',
   'general', null, 'Mesa de partes de ejemplo', 'Example front desk',
   '555 0100', null, 1, true),
  ('e0000000-0000-4000-8000-0000000000a3', 'e0000000-0000-4000-8000-000000000001',
   'general', null, 'Atención al vecino de ejemplo', 'Example resident services',
   null, 'https://ejemplo.invalid/atencion', 2, true),
  ('e0000000-0000-4000-8000-0000000000a4', 'e0000000-0000-4000-8000-000000000001',
   'emergencia', null, 'Serenazgo de ejemplo', 'Example neighborhood patrol',
   '555 0199', null, 1, true)
on conflict (id) do nothing;

-- Dos palabras clave agregadas a la lista por defecto del dominio.
insert into public.palabras_clave
  (id, municipalidad_id, termino, idioma, tipo, creado_por)
values
  ('e0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-000000000001',
   'zanja abierta', 'es', 'peligro', 'semilla'),
  ('e0000000-0000-4000-8000-0000000000b2', 'e0000000-0000-4000-8000-000000000001',
   'pidieron plata', 'es', 'sensible', 'semilla')
on conflict (id) do nothing;

-- Ocho casos: uno por estado, uno de denuncia y uno con peligro. Códigos DEMA23456789 a
-- DEMH23456789 (alfabeto del dominio, sin ambiguos).
insert into public.casos
  (id, obra_id, codigo_hash, via, pregunta, idioma, marca, barrera, requiere_persona, estado,
   motivo_archivo, ultima_respuesta_en)
select v.id::uuid,
       'e0000000-0000-4000-8000-000000000011',
       rtrim(translate(encode(sha256(
         convert_to('codigo-caso', 'UTF8') || '\x00'::bytea || convert_to(v.codigo, 'UTF8')
       ), 'base64'), '+/', '-_'), '='),
       v.via, v.pregunta, v.idioma, v.marca, v.barrera, v.requiere_persona, v.estado,
       v.motivo_archivo, v.ultima_respuesta_en
  from (values
    ('e0000000-0000-4000-8000-0000000000c1', 'DEMA23456789', 'consulta', '¿Cuándo terminan las obras del parque?', 'es', null, null, false, 'abierto', null, null::timestamptz),
    ('e0000000-0000-4000-8000-0000000000c2', 'DEMB23456789', 'consulta', '¿Quién es la empresa que ejecuta la obra?', 'es', null, null, false, 'en_revision', null, null),
    ('e0000000-0000-4000-8000-0000000000c3', 'DEMC23456789', 'consulta', 'When will the sidewalks be finished?', 'en', null, null, false, 'respondido', null, now() - interval '2 days'),
    ('e0000000-0000-4000-8000-0000000000c4', 'DEMD23456789', 'consulta', 'Mi pared tiene grietas desde que empezó la obra', 'es', 'sensible', 'lista', true, 'atencion_personal', null, null),
    ('e0000000-0000-4000-8000-0000000000c5', 'DEME23456789', 'consulta', '¿Habrá juegos para niños pequeños?', 'es', null, null, false, 'cerrado', null, now() - interval '20 days'),
    ('e0000000-0000-4000-8000-0000000000c6', 'DEMF23456789', 'consulta', 'Pregunta de prueba sin relación con la obra', 'es', null, null, false, 'archivado', 'fuera_de_tema', null),
    ('e0000000-0000-4000-8000-0000000000c7', 'DEMG23456789', 'denuncia', 'Quiero denunciar un cobro indebido', 'es', null, 'boton', true, 'atencion_personal', null, null),
    ('e0000000-0000-4000-8000-0000000000c8', 'DEMH23456789', 'emergencia', 'Hay una zanja abierta sin señal', 'es', 'peligro', 'boton', true, 'atencion_personal', null, null)
  ) as v(id, codigo, via, pregunta, idioma, marca, barrera, requiere_persona, estado, motivo_archivo, ultima_respuesta_en)
on conflict (id) do nothing;

-- Respuestas aprobadas del caso respondido y del cerrado.
insert into public.respuestas_caso (id, caso_id, texto, idioma, origen, aprobada_por)
values
  ('e0000000-0000-4000-8000-0000000000d1', 'e0000000-0000-4000-8000-0000000000c3',
   'According to the official sheet, the sidewalks are scheduled to finish before the end of the works period.',
   'en', 'persona', 'semilla'),
  ('e0000000-0000-4000-8000-0000000000d2', 'e0000000-0000-4000-8000-0000000000c5',
   'Sí: el proyecto incluye una zona de juegos para niños pequeños.',
   'es', 'persona', 'semilla')
on conflict (id) do nothing;

-- Dos preguntas frecuentes, sin vínculo con ningún caso: una con inglés aprobado y otra sin él.
insert into public.preguntas_frecuentes
  (id, obra_id, pregunta_es, respuesta_es, pregunta_en, respuesta_en, texto_en_estado,
   texto_en_aprobado_por, estado, publicada_por)
values
  ('e0000000-0000-4000-8000-0000000000e1', 'e0000000-0000-4000-8000-000000000011',
   '¿Cuánto dura la obra?', 'La ficha oficial indica un plazo de doce meses.',
   'How long does the work last?', 'The official sheet states a twelve-month period.',
   'aprobada', 'semilla', 'publicada', 'semilla'),
  ('e0000000-0000-4000-8000-0000000000e2', 'e0000000-0000-4000-8000-000000000011',
   '¿Dónde presento un reclamo?', 'En la mesa de partes de la municipalidad.',
   null, null, 'ausente', null, 'publicada', 'semilla')
on conflict (id) do nothing;

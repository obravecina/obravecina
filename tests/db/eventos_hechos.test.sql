-- 008 T015 (FR-009, FR-012; D-110): los hechos del panel que emiten un evento lo escriben en la
-- misma transacción que el cambio. Ningún disparador emite eventos. Solo datos de demostración.
begin;
select plan(28);

select has_function('public', 'aprobar_captura_con_evento',
  array['uuid', 'text', 'timestamp with time zone', 'uuid', 'text', 'jsonb'],
  'D-110: existe aprobar_captura_con_evento');
select has_function('public', 'guardar_punto_con_evento',
  array['uuid', 'uuid', 'text', 'text', 'numeric', 'numeric', 'smallint', 'smallint', 'smallint',
        'text', 'uuid', 'text', 'jsonb'],
  'D-110: existe guardar_punto_con_evento');
select ok(
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.prosecdef),
  'FR-021: ninguna función de public es SECURITY DEFINER');
select is(has_function_privilege('anon',
  'public.aprobar_captura_con_evento(uuid, text, timestamptz, uuid, text, jsonb)', 'execute'), false,
  'FR-021: anon no ejecuta aprobar_captura_con_evento');

-- D-110: ningún disparador de capturas, puntos_foto ni respuestas inserta en eventos_salida.
select is(
  (select count(*)::int
     from pg_trigger t
     join pg_class c on c.oid = t.tgrelid
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('capturas', 'puntos_foto', 'respuestas', 'propuestas_punto', 'obras')
      and not t.tgisinternal
      and pg_get_functiondef(t.tgfoid) ilike '%eventos_salida%'),
  0, 'D-110: ningún disparador de esas tablas escribe en eventos_salida');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000008401', 'Municipalidad hechos A'),
  ('00000000-0000-4000-8000-000000008402', 'Municipalidad hechos B');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000008411', '00000000-0000-4000-8000-000000008401', 'DEMO-8401',
   'Obra hechos A', 'activa');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values
  ('00000000-0000-4000-8000-000000008421', '00000000-0000-4000-8000-000000008411',
   'EHA22222', 'Punto hechos A', -12.1, -77.03, 25, 45, 0, 'activo');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('eh-lectura', '00000000-0000-4000-8000-000000008401', 'lectura'),
  ('eh-moderacion', '00000000-0000-4000-8000-000000008401', 'moderacion'),
  ('eh-admin', '00000000-0000-4000-8000-000000008401', 'administracion'),
  ('eh-otra', '00000000-0000-4000-8000-000000008402', 'moderacion');
insert into public.capturas
  (id, punto_id, capturada_en, enviada_en, modo_guia, id_anonimo_dia, estado, objeto, revisada_en)
values
  ('00000000-0000-4000-8000-000000008431', '00000000-0000-4000-8000-000000008421',
   '2026-12-10 10:00:00-05', '2026-12-10 10:01:00-05', 'completa', repeat('a', 43),
   'revisada', 'revisadas/eh-1.webp', '2026-12-10 10:02:00-05'),
  ('00000000-0000-4000-8000-000000008432', '00000000-0000-4000-8000-000000008421',
   '2026-12-11 10:00:00-05', '2026-12-11 10:01:00-05', 'completa', repeat('b', 43),
   'revisada', 'revisadas/eh-2.webp', '2026-12-11 10:02:00-05'),
  ('00000000-0000-4000-8000-000000008433', '00000000-0000-4000-8000-000000008421',
   '2026-12-12 10:00:00-05', '2026-12-12 10:01:00-05', 'completa', repeat('c', 43),
   'revisada', 'revisadas/eh-3.webp', '2026-12-12 10:02:00-05');
insert into public.avisos_punto_sin_fotos (punto_id, n_aviso)
  values ('00000000-0000-4000-8000-000000008421', 1);

-- Lectura y otra municipalidad no aprueban: sin cambio y sin evento.
select set_config('request.jwt.claims', '{"sub":"eh-lectura","role":"authenticated"}', true);
set local role authenticated;
select is(
  public.aprobar_captura_con_evento('00000000-0000-4000-8000-000000008431', 'aprobadas/eh-1.webp',
    now(), '00000000-0000-4000-8000-000000008401', 'captura:00000000-0000-4000-8000-000000008431:aprobada',
    '{"schema_version":1}'), false,
  'FR-012: lectura no aprueba (devuelve false)');
reset role;
select set_config('request.jwt.claims', '{"sub":"eh-otra","role":"authenticated"}', true);
set local role authenticated;
select is(
  public.aprobar_captura_con_evento('00000000-0000-4000-8000-000000008431', 'aprobadas/eh-1.webp',
    now(), '00000000-0000-4000-8000-000000008402', 'captura:00000000-0000-4000-8000-000000008431:aprobada',
    '{"schema_version":1}'), false,
  'FR-012: moderación de otra municipalidad no aprueba');
reset role;
select is((select count(*)::int from public.eventos_salida where clave_idempotencia like 'captura:%'),
  0, 'D-110: sin aprobación no hay evento');
select is((select estado from public.capturas where id = '00000000-0000-4000-8000-000000008431'),
  'revisada', 'D-110: la captura sigue revisada');

-- Moderación aprueba: la captura y el evento en la misma transacción; el aviso del punto se borra.
select set_config('request.jwt.claims', '{"sub":"eh-moderacion","role":"authenticated"}', true);
set local role authenticated;
select is(
  public.aprobar_captura_con_evento('00000000-0000-4000-8000-000000008431', 'aprobadas/eh-1.webp',
    now(), '00000000-0000-4000-8000-000000008401', 'captura:00000000-0000-4000-8000-000000008431:aprobada',
    '{"schema_version":1,"tipo":"captura.aprobada"}'), true,
  'D-110: moderación aprueba la captura');
reset role;
select is((select estado || '/' || moderada_por from public.capturas
            where id = '00000000-0000-4000-8000-000000008431'),
  'aprobada/eh-moderacion', 'D-110: la captura queda aprobada por quien la decidió');
select is((select tipo || '|' || municipalidad_id::text || '|' || obra_id::text || '|' || punto_id::text
             from public.eventos_salida
            where clave_idempotencia = 'captura:00000000-0000-4000-8000-000000008431:aprobada'),
  'captura.aprobada|00000000-0000-4000-8000-000000008401|00000000-0000-4000-8000-000000008411|00000000-0000-4000-8000-000000008421',
  'D-110: el evento captura.aprobada lleva su clave, municipalidad, obra y punto');
select is((select count(*)::int from public.avisos_punto_sin_fotos
            where punto_id = '00000000-0000-4000-8000-000000008421'), 0,
  'D-110: aprobar una foto borra el aviso de punto sin fotos');

-- Si la clave ya existe, se deshace también la aprobación.
insert into public.eventos_salida (municipalidad_id, tipo, clave_idempotencia, cuerpo) values
  ('00000000-0000-4000-8000-000000008401', 'captura.aprobada',
   'captura:00000000-0000-4000-8000-000000008432:aprobada', '{"schema_version":1}');
select set_config('request.jwt.claims', '{"sub":"eh-admin","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$select public.aprobar_captura_con_evento('00000000-0000-4000-8000-000000008432',
      'aprobadas/eh-2.webp', now(), '00000000-0000-4000-8000-000000008401',
      'captura:00000000-0000-4000-8000-000000008432:aprobada', '{"schema_version":1}')$$,
  '23505', null, 'D-110: con la clave repetida la función falla');
reset role;
select is((select estado from public.capturas where id = '00000000-0000-4000-8000-000000008432'),
  'revisada', 'D-110: y la captura no quedó aprobada');

-- Una clave que no corresponde a la captura no pasa la política de eventos_salida.
select set_config('request.jwt.claims', '{"sub":"eh-admin","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$select public.aprobar_captura_con_evento('00000000-0000-4000-8000-000000008433',
      'aprobadas/eh-3.webp', now(), '00000000-0000-4000-8000-000000008401',
      'captura:otra-cosa:aprobada', '{"schema_version":1}')$$,
  '42501', null, 'D-110: la clave debe ser la de esa captura');
select throws_ok(
  $$insert into public.eventos_salida (municipalidad_id, tipo, clave_idempotencia, cuerpo)
    values ('00000000-0000-4000-8000-000000008401', 'resumen.semanal', 'resumen:x:2026-W51',
            '{"schema_version":1}')$$,
  '42501', null, 'D-110: authenticated no escribe otros tipos de evento');
reset role;
select is((select estado from public.capturas where id = '00000000-0000-4000-8000-000000008433'),
  'revisada', 'D-110: con clave errónea tampoco queda aprobada');

-- Puntos: alta y cambio de estado con su evento punto.actualizado.
select set_config('request.jwt.claims', '{"sub":"eh-moderacion","role":"authenticated"}', true);
set local role authenticated;
select is(
  public.guardar_punto_con_evento('00000000-0000-4000-8000-000000008422',
    '00000000-0000-4000-8000-000000008411', 'EHB33333', 'Segundo punto', -12.1004, -77.0296,
    25::smallint, 180::smallint, 0::smallint, 'activo', '00000000-0000-4000-8000-000000008401',
    'punto:00000000-0000-4000-8000-000000008422:v1', '{"schema_version":1}'),
  true, 'D-110: moderación da de alta un punto');
select is(
  public.guardar_punto_con_evento('00000000-0000-4000-8000-000000008422',
    '00000000-0000-4000-8000-000000008411', 'EHB33333', 'Segundo punto', -12.1004, -77.0296,
    25::smallint, 180::smallint, 0::smallint, 'inactivo', '00000000-0000-4000-8000-000000008401',
    'punto:00000000-0000-4000-8000-000000008422:v2', '{"schema_version":1}'),
  true, 'D-110: y lo desactiva');
reset role;
select is((select estado from public.puntos_foto where id = '00000000-0000-4000-8000-000000008422'),
  'inactivo', 'D-110: el punto quedó inactivo');
select is((select string_agg(clave_idempotencia, ',' order by clave_idempotencia)
             from public.eventos_salida where tipo = 'punto.actualizado'),
  'punto:00000000-0000-4000-8000-000000008422:v1,punto:00000000-0000-4000-8000-000000008422:v2',
  'D-110: dos eventos punto.actualizado con claves punto:<id>:v<n>');
select is((select count(*)::int from public.eventos_salida
            where tipo = 'punto.actualizado' and punto_id = '00000000-0000-4000-8000-000000008422'
              and obra_id = '00000000-0000-4000-8000-000000008411'), 2,
  'D-110: los eventos de punto llevan su obra y su punto');

-- Clave repetida: se deshace todo, también el cambio de estado.
select set_config('request.jwt.claims', '{"sub":"eh-admin","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$select public.guardar_punto_con_evento('00000000-0000-4000-8000-000000008422',
      '00000000-0000-4000-8000-000000008411', 'EHB33333', 'Segundo punto', -12.1004, -77.0296,
      25::smallint, 180::smallint, 0::smallint, 'activo', '00000000-0000-4000-8000-000000008401',
      'punto:00000000-0000-4000-8000-000000008422:v2', '{"schema_version":1}')$$,
  '23505', null, 'D-110: con la clave repetida el punto no cambia');
reset role;
select is((select estado from public.puntos_foto where id = '00000000-0000-4000-8000-000000008422'),
  'inactivo', 'D-110: el punto sigue inactivo');

-- Sin rol de moderación: no.
select set_config('request.jwt.claims', '{"sub":"eh-lectura","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$select public.guardar_punto_con_evento('00000000-0000-4000-8000-000000008423',
      '00000000-0000-4000-8000-000000008411', 'EHC44444', 'Punto de lectura', -12.1, -77.03,
      25::smallint, 0::smallint, 0::smallint, 'activo', '00000000-0000-4000-8000-000000008401',
      'punto:00000000-0000-4000-8000-000000008423:v1', '{"schema_version":1}')$$,
  '42501', null, 'FR-012: lectura no da de alta puntos');
reset role;
select is((select count(*)::int from public.eventos_salida
            where clave_idempotencia = 'punto:00000000-0000-4000-8000-000000008423:v1'), 0,
  'FR-012: y no deja evento');
select is((select count(*)::int from public.puntos_foto where id = '00000000-0000-4000-8000-000000008423'),
  0, 'FR-012: ni punto');

select * from finish();
rollback;

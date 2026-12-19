-- 008 US3 (FR-012, FR-013; D-129): funciones que usan las tareas de cron de los eventos. Solo
-- datos de demostración.
begin;
select plan(12);

select has_function('public', 'puntos_activos_para_aviso', array[]::text[],
  'D-129: existe puntos_activos_para_aviso');
select has_function('public', 'emitir_evento_programado',
  array['uuid', 'text', 'text', 'jsonb', 'uuid', 'uuid', 'integer'],
  'D-129: existe emitir_evento_programado');
select has_function('public', 'limpiar_contadores_api', array['timestamp with time zone'],
  'D-129: existe limpiar_contadores_api');
select is(has_function_privilege('anon', 'public.limpiar_contadores_api(timestamptz)', 'execute'),
  false, 'anon no ejecuta limpiar_contadores_api');
select is(has_function_privilege('authenticated',
  'public.emitir_evento_programado(uuid, text, text, jsonb, uuid, uuid, integer)', 'execute'),
  false, 'authenticated no ejecuta emitir_evento_programado');
select is(has_function_privilege('service_role', 'public.puntos_activos_para_aviso()', 'execute'),
  true, 'service_role ejecuta puntos_activos_para_aviso');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000008501', 'Municipalidad programados');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000008511', '00000000-0000-4000-8000-000000008501', 'DEMO-8501',
   'Obra programados', 'activa');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values
  ('00000000-0000-4000-8000-000000008521', '00000000-0000-4000-8000-000000008511',
   'EPA22222', 'Punto programados', -12.1, -77.03, 25, 45, 0, 'activo');

select is((select count(*)::int from public.puntos_activos_para_aviso()
            where punto_id = '00000000-0000-4000-8000-000000008521'
              and ultima_foto_en is null and not avisado and avisos_emitidos = 0),
  1, 'un punto sin fotos ni avisos aparece con ultima_foto_en nula');

select isnt(public.emitir_evento_programado(
  '00000000-0000-4000-8000-000000008501', 'punto.sin_fotos', 'punto:8521:sin_fotos:1',
  '{"schema_version":1}'::jsonb, '00000000-0000-4000-8000-000000008511',
  '00000000-0000-4000-8000-000000008521', 1), null,
  'emitir escribe el evento y devuelve su id');
select is((select count(*)::int from public.avisos_punto_sin_fotos
            where punto_id = '00000000-0000-4000-8000-000000008521' and n_aviso = 1),
  1, 'emitir deja el aviso del punto');
select is(public.emitir_evento_programado(
  '00000000-0000-4000-8000-000000008501', 'punto.sin_fotos', 'punto:8521:sin_fotos:1',
  '{"schema_version":1}'::jsonb, '00000000-0000-4000-8000-000000008511',
  '00000000-0000-4000-8000-000000008521', 1), null,
  'una clave repetida no escribe nada y devuelve null');
select is((select count(*)::int from public.puntos_activos_para_aviso()
            where punto_id = '00000000-0000-4000-8000-000000008521'
              and avisado and avisos_emitidos = 1),
  1, 'el punto avisado aparece con avisado y un aviso emitido');

insert into public.contadores_api (sujeto, ventana, cuenta) values
  ('\x01', '2026-12-01 00:00:00+00', 3), ('\x02', '2026-12-19 00:00:00+00', 1);
select is(public.limpiar_contadores_api('2026-12-10 00:00:00+00'), 1,
  'limpiar borra solo las ventanas anteriores');

select * from finish();
rollback;

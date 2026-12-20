-- 008 T018 (Edge cases, principio II; D-110): el reinicio de la demostración borra las claves,
-- suscripciones, envíos, avisos, cargas y eventos de la demostración sin tocar los de otra
-- municipalidad, no emite ningún evento y deja la obra semilla en su estado inicial.
begin;
select plan(16);

-- Datos de la demostración (la obra semilla y su punto vienen de las migraciones) y de otra municipalidad.
insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000008701', 'Municipalidad ajena a la demostración 008');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000008711', '00000000-0000-4000-8000-000000008701', 'DEMO-8701',
   'Obra ajena 008', 'activa');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values
  ('00000000-0000-4000-8000-000000008721', '00000000-0000-4000-8000-000000008711',
   'WDA22222', 'Punto ajeno', -12.0, -77.0, 20, 90, 0, 'activo');

insert into public.claves_api (id, municipalidad_id, nombre, prefijo, hash, alcances, creada_por) values
  ('d0000000-0000-4000-8000-000000008801', 'd0000000-0000-4000-8000-000000000001', 'Clave demo',
   'ABCDEFGH', sha256(convert_to('ovk_demo_ABCDEFGH_x', 'UTF8')),
   array['obras:escribir', 'webhooks:suscribir'], 'semilla'),
  ('00000000-0000-4000-8000-000000008802', '00000000-0000-4000-8000-000000008701', 'Clave ajena',
   'BCDEFGHJ', sha256(convert_to('ovk_demo_BCDEFGHJ_x', 'UTF8')),
   array['obras:escribir', 'webhooks:suscribir'], 'semilla');
insert into public.suscripciones_webhook (id, municipalidad_id, clave_id, url, tipos, secreto_cifrado) values
  ('d0000000-0000-4000-8000-000000008803', 'd0000000-0000-4000-8000-000000000001',
   'd0000000-0000-4000-8000-000000008801', 'https://demo.receptor.example/hook',
   array['captura.aprobada'], '\x01'),
  ('00000000-0000-4000-8000-000000008804', '00000000-0000-4000-8000-000000008701',
   '00000000-0000-4000-8000-000000008802', 'https://ajeno.receptor.example/hook',
   array['captura.aprobada'], '\x01');
insert into public.eventos_salida (id, municipalidad_id, tipo, clave_idempotencia, cuerpo) values
  ('d0000000-0000-4000-8000-000000008805', 'd0000000-0000-4000-8000-000000000001',
   'captura.aprobada', 'captura:demo-x:aprobada', '{"schema_version":1}'),
  ('00000000-0000-4000-8000-000000008806', '00000000-0000-4000-8000-000000008701',
   'captura.aprobada', 'captura:ajena-x:aprobada', '{"schema_version":1}');
insert into public.envios_webhook (evento_id, suscripcion_id, municipalidad_id) values
  ('d0000000-0000-4000-8000-000000008805', 'd0000000-0000-4000-8000-000000008803',
   'd0000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000008806', '00000000-0000-4000-8000-000000008804',
   '00000000-0000-4000-8000-000000008701');
insert into public.avisos_punto_sin_fotos (punto_id, n_aviso) values
  ('d0000000-0000-4000-8000-000000000021', 1),
  ('00000000-0000-4000-8000-000000008721', 1);
insert into public.cargas_csv (municipalidad_id, creada_por, nombre_archivo, contenido) values
  ('d0000000-0000-4000-8000-000000000001', 'semilla', 'demo.csv', 'cui,nombre'),
  ('00000000-0000-4000-8000-000000008701', 'semilla', 'ajena.csv', 'cui,nombre');
-- La obra semilla fue cargada por la API: versión alta y hash guardado.
update public.obras set version = 5, hash_contenido = '\x0102', ultima_carga_en = now(),
  origen_carga = 'api' where id = 'd0000000-0000-4000-8000-000000000011';

select is(
  (select (select count(*) from public.claves_api where municipalidad_id = 'd0000000-0000-4000-8000-000000000001')::text
     || '/' || (select count(*) from public.suscripciones_webhook where municipalidad_id = 'd0000000-0000-4000-8000-000000000001')
     || '/' || (select count(*) from public.envios_webhook where municipalidad_id = 'd0000000-0000-4000-8000-000000000001')
     || '/' || (select count(*) from public.avisos_punto_sin_fotos where punto_id = 'd0000000-0000-4000-8000-000000000021')
     || '/' || (select count(*) from public.cargas_csv where municipalidad_id = 'd0000000-0000-4000-8000-000000000001')
     || '/' || (select count(*) from public.eventos_salida where municipalidad_id = 'd0000000-0000-4000-8000-000000000001')),
  '1/1/1/1/1/1', 'antes del reinicio la demostración tiene claves, suscripciones, envíos, avisos, cargas y eventos');

set local role service_role;
select lives_ok($$select public.reiniciar_demostracion()$$,
  'D-110: el reinicio corre con las tablas de la 008');
reset role;

select is((select count(*)::int from public.claves_api
            where municipalidad_id = 'd0000000-0000-4000-8000-000000000001'), 0,
  'el reinicio borra las claves de la demostración');
select is((select count(*)::int from public.suscripciones_webhook
            where municipalidad_id = 'd0000000-0000-4000-8000-000000000001'), 0,
  'el reinicio borra las suscripciones de la demostración');
select is((select count(*)::int from public.envios_webhook
            where municipalidad_id = 'd0000000-0000-4000-8000-000000000001'), 0,
  'el reinicio borra los envíos de la demostración');
select is((select count(*)::int from public.avisos_punto_sin_fotos
            where punto_id = 'd0000000-0000-4000-8000-000000000021'), 0,
  'el reinicio borra los avisos de punto sin fotos de la demostración');
select is((select count(*)::int from public.cargas_csv
            where municipalidad_id = 'd0000000-0000-4000-8000-000000000001'), 0,
  'el reinicio borra las cargas CSV de la demostración');
select is((select count(*)::int from public.eventos_salida
            where municipalidad_id = 'd0000000-0000-4000-8000-000000000001'), 0,
  'D-110: el reinicio no deja eventos de la demostración (no emite ninguno)');
select is((select count(*)::int from public.eventos_salida), 1,
  'D-110: ninguna fila nueva en eventos_salida: solo queda el evento de la otra municipalidad');
select is((select count(*)::int from public.envios_webhook), 1,
  'D-110: ninguna fila nueva en envios_webhook: solo queda el envío de la otra municipalidad');

select is(
  (select (select count(*) from public.claves_api where municipalidad_id = '00000000-0000-4000-8000-000000008701')::text
     || '/' || (select count(*) from public.suscripciones_webhook where municipalidad_id = '00000000-0000-4000-8000-000000008701')
     || '/' || (select count(*) from public.avisos_punto_sin_fotos where punto_id = '00000000-0000-4000-8000-000000008721')
     || '/' || (select count(*) from public.cargas_csv where municipalidad_id = '00000000-0000-4000-8000-000000008701')),
  '1/1/1/1', 'el reinicio no toca las claves, suscripciones, avisos ni cargas de otra municipalidad');

select is((select version::text || '/' || coalesce(encode(hash_contenido, 'hex'), 'null') || '/'
             || coalesce(ultima_carga_en::text, 'null') || '/' || origen_carga
             from public.obras where id = 'd0000000-0000-4000-8000-000000000011'),
  '1/null/null/semilla', 'la obra semilla vuelve a version = 1 y hash_contenido nulo');

select is((select prosecdef from pg_proc where oid = 'public.reiniciar_demostracion()'::regprocedure),
  false, 'la función sigue sin SECURITY DEFINER');
select is(has_function_privilege('anon', 'public.reiniciar_demostracion()', 'execute'), false,
  'anon no ejecuta reiniciar_demostracion');
select is(has_function_privilege('authenticated', 'public.reiniciar_demostracion()', 'execute'), false,
  'authenticated no ejecuta reiniciar_demostracion');
select is(has_function_privilege('service_role', 'public.reiniciar_demostracion()', 'execute'), true,
  'service_role sí ejecuta reiniciar_demostracion');

select * from finish();
rollback;

-- 005 T037: las decisiones de propuestas corren con la credencial del funcionario (FR-006, FR-015,
-- FR-022; D-64, D-65). Datos de demostración inventados.
begin;
select plan(11);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000000701', 'Municipalidad decisiones A'),
  ('00000000-0000-4000-8000-000000000702', 'Municipalidad decisiones B');
insert into public.obras (id, municipalidad_id, cui, nombre, area, estado) values
  ('00000000-0000-4000-8000-000000000711', '00000000-0000-4000-8000-000000000701', 'PDEC-A',
   'Obra decisiones A',
   '{"type":"Polygon","coordinates":[[[-77.05,-12.05],[-77.04,-12.05],[-77.04,-12.04],[-77.05,-12.04],[-77.05,-12.05]]]}'::jsonb,
   'activa');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('pd-lectura', '00000000-0000-4000-8000-000000000701', 'lectura'),
  ('pd-moderacion', '00000000-0000-4000-8000-000000000701', 'moderacion'),
  ('pd-otra', '00000000-0000-4000-8000-000000000702', 'moderacion');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values ('00000000-0000-4000-8000-000000000721', '00000000-0000-4000-8000-000000000711',
  'PDE23456', 'Punto existente', -12.045, -77.045, 25, 90, 0, 'activo');

set local role service_role;
insert into public.propuestas_punto
  (id, obra_id, codigo_hash, estado, lat, lng, rumbo, rumbo_origen, capturada_en, foto_estado, objeto)
values
  ('00000000-0000-4000-8000-000000000731', '00000000-0000-4000-8000-000000000711', repeat('a', 43),
   'en_revision', -12.06, -77.045, 0, 'mapa', now(), 'revisada', 'revisadas/pd-1.webp'),
  ('00000000-0000-4000-8000-000000000732', '00000000-0000-4000-8000-000000000711', repeat('b', 43),
   'en_revision', -12.06, -77.046, 0, 'mapa', now(), 'revisada', 'revisadas/pd-2.webp');
reset role;

-- FR-006: lectura y otra municipalidad no deciden; no ven filas que cambiar.
select set_config('request.jwt.claims', '{"sub":"pd-lectura","role":"authenticated"}', true);
set local role authenticated;
update public.propuestas_punto set estado = 'rechazada', motivo_rechazo = 'otro',
    decidida_por = 'pd-lectura', decidida_en = now()
  where id = '00000000-0000-4000-8000-000000000731';
reset role;
select is((select estado from public.propuestas_punto where id = '00000000-0000-4000-8000-000000000731'),
  'en_revision', 'FR-006: lectura no decide una propuesta');
select set_config('request.jwt.claims', '{"sub":"pd-otra","role":"authenticated"}', true);
set local role authenticated;
update public.propuestas_punto set estado = 'rechazada', motivo_rechazo = 'otro',
    decidida_por = 'pd-otra', decidida_en = now()
  where id = '00000000-0000-4000-8000-000000000731';
reset role;
select is((select estado from public.propuestas_punto where id = '00000000-0000-4000-8000-000000000731'),
  'en_revision', 'FR-006: otra municipalidad no cambia la propuesta');

-- FR-006, D-64: moderación aprueba con su credencial: punto, decisión y foto en la moderación.
select set_config('request.jwt.claims', '{"sub":"pd-moderacion","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$insert into public.puntos_foto
      (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
    values ('00000000-0000-4000-8000-000000000722', '00000000-0000-4000-8000-000000000711',
      'PDE23457', 'Punto nuevo', -12.06, -77.045, 25, 0, 0, 'activo')$$,
  'FR-006: moderación crea el punto activo con su credencial');
select lives_ok(
  $$update public.propuestas_punto set estado = 'aprobada',
      punto_id = '00000000-0000-4000-8000-000000000722',
      decidida_por = 'pd-moderacion', decidida_en = now()
    where id = '00000000-0000-4000-8000-000000000731' and estado = 'en_revision'$$,
  'FR-006: moderación decide la propuesta con su credencial');
select lives_ok(
  $$insert into public.capturas (punto_id, capturada_en, modo_guia, estado, objeto, revisada_en, origen, propuesta_id)
    values ('00000000-0000-4000-8000-000000000722', now(), 'sin_silueta', 'revisada',
      'revisadas/pd-1.webp', now(), 'propuesta', '00000000-0000-4000-8000-000000000731')$$,
  'FR-006: la foto de la propuesta entra a la moderación del punto');
select throws_ok(
  $$update public.propuestas_punto set estado = 'rechazada', motivo_rechazo = 'otro',
      decidida_por = 'otra-persona', decidida_en = now()
    where id = '00000000-0000-4000-8000-000000000732'$$,
  '42501', null, 'FR-015: nadie decide a nombre de otra persona');
reset role;
select is((select estado from public.propuestas_punto where id = '00000000-0000-4000-8000-000000000731'),
  'aprobada', 'FR-006: la decisión quedó guardada');

-- FR-006: una decisión se toma una sola vez (la política exige en_revision).
select set_config('request.jwt.claims', '{"sub":"pd-moderacion","role":"authenticated"}', true);
set local role authenticated;
update public.propuestas_punto set estado = 'rechazada', motivo_rechazo = 'otro',
    decidida_por = 'pd-moderacion', decidida_en = now()
  where id = '00000000-0000-4000-8000-000000000731';
reset role;
select is((select estado from public.propuestas_punto where id = '00000000-0000-4000-8000-000000000731'),
  'aprobada', 'FR-006: una propuesta ya decidida no vuelve a decidirse');

-- FR-022: desactivar y reactivar un punto conserva sus fotos.
select set_config('request.jwt.claims', '{"sub":"pd-moderacion","role":"authenticated"}', true);
set local role authenticated;
update public.puntos_foto set estado = 'inactivo' where id = '00000000-0000-4000-8000-000000000722';
reset role;
select is((select count(*)::int from public.capturas where punto_id = '00000000-0000-4000-8000-000000000722'),
  1, 'FR-022: al desactivar el punto se conservan sus fotos');
select set_config('request.jwt.claims', '{"sub":"pd-moderacion","role":"authenticated"}', true);
set local role authenticated;
update public.puntos_foto set estado = 'activo' where id = '00000000-0000-4000-8000-000000000722';
reset role;
select is((select count(*)::int from public.capturas where punto_id = '00000000-0000-4000-8000-000000000722'),
  1, 'FR-022: al reactivar el punto se conservan sus fotos');

-- FR-015: la auditoría no tiene dónde guardar el motivo del vecino ni la ubicación.
select is((select count(*)::int from information_schema.columns
            where table_schema = 'public' and table_name = 'auditoria'
              and column_name in ('lat', 'lng', 'motivo_vecino', 'ubicacion')),
  0, 'FR-015: la auditoría no guarda ubicación ni motivo del vecino');

select * from finish();
rollback;

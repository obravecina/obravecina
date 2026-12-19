-- 005 T031 (FR-024, D-68): cambiar `obras.area` solo marca `area_revisar` en las propuestas
-- `en_revision`; no calcula geometría ni rechaza. Datos de demostración inventados.
begin;
select plan(6);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000000801', 'Municipalidad área de propuestas');
insert into public.obras (id, municipalidad_id, cui, nombre, area, estado) values
  ('00000000-0000-4000-8000-000000000811', '00000000-0000-4000-8000-000000000801', 'PARE-1',
   'Obra con área que cambia',
   '{"type":"Polygon","coordinates":[[[-77.05,-12.05],[-77.04,-12.05],[-77.04,-12.04],[-77.05,-12.04],[-77.05,-12.05]]]}'::jsonb,
   'activa');

set local role service_role;
insert into public.propuestas_punto
  (id, obra_id, codigo_hash, estado, lat, lng, rumbo, rumbo_origen, capturada_en, foto_estado, objeto,
   motivo_rechazo, decidida_por, decidida_en)
values
  ('00000000-0000-4000-8000-000000000821', '00000000-0000-4000-8000-000000000811', repeat('a', 43),
   'en_revision', -12.06, -77.045, 0, 'mapa', now(), 'revisada', 'revisadas/a-1.webp', null, null, null),
  ('00000000-0000-4000-8000-000000000822', '00000000-0000-4000-8000-000000000811', repeat('b', 43),
   'reservada', -12.06, -77.046, 0, 'mapa', now(), 'reservada', 'cuarentena/a-2', null, null, null),
  ('00000000-0000-4000-8000-000000000823', '00000000-0000-4000-8000-000000000811', repeat('c', 43),
   'rechazada', -12.06, -77.047, 0, 'mapa', now(), 'borrada', null, 'otro', 'x', now());
reset role;

select is(
  (select count(*)::integer from public.propuestas_punto where area_revisar),
  0, 'FR-024: ninguna propuesta está marcada antes del cambio');

update public.obras
   set nombre = 'Otro nombre'
 where id = '00000000-0000-4000-8000-000000000811';
select is(
  (select count(*)::integer from public.propuestas_punto where area_revisar),
  0, 'FR-024: cambiar otra columna de la obra no marca nada');

update public.obras
   set area = '{"type":"Polygon","coordinates":[[[-77.06,-12.06],[-77.05,-12.06],[-77.05,-12.05],[-77.06,-12.05],[-77.06,-12.06]]]}'::jsonb
 where id = '00000000-0000-4000-8000-000000000811';

select is(
  (select area_revisar from public.propuestas_punto
    where id = '00000000-0000-4000-8000-000000000821'),
  true, 'FR-024: la propuesta en_revision queda marcada para revisar');
select is(
  (select count(*)::integer from public.propuestas_punto
    where area_revisar and estado <> 'en_revision'),
  0, 'FR-024: las reservadas y las ya decididas no se marcan');
select is(
  (select estado from public.propuestas_punto where id = '00000000-0000-4000-8000-000000000821'),
  'en_revision', 'FR-024: el cambio de área no rechaza la propuesta');
select is(
  (select area_no_cumple from public.propuestas_punto
    where id = '00000000-0000-4000-8000-000000000821'),
  null, 'D-68: el disparador no calcula geometría: area_no_cumple sigue vacía');

select * from finish();
rollback;

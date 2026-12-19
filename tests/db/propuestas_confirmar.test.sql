-- 005 T033: confirmar_propuesta, una sola transacción (FR-011, FR-020, D-61, D-63, D-67).
begin;
select plan(11);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000000701', 'Municipalidad confirmar propuestas');
insert into public.obras (id, municipalidad_id, cui, nombre, area, estado) values
  ('00000000-0000-4000-8000-000000000711', '00000000-0000-4000-8000-000000000701', 'PCON-1',
   'Obra confirmar propuestas',
   '{"type":"Polygon","coordinates":[[[-77.05,-12.05],[-77.04,-12.05],[-77.04,-12.04],[-77.05,-12.04],[-77.05,-12.05]]]}'::jsonb,
   'activa');

set local role service_role;
insert into public.propuestas_punto
  (id, obra_id, codigo_hash, estado, lat, lng, rumbo, rumbo_origen, capturada_en, foto_estado,
   objeto, secreto_subida_hash)
values
  ('00000000-0000-4000-8000-000000000731', '00000000-0000-4000-8000-000000000711', repeat('a', 43),
   'reservada', -12.06, -77.045, 0, 'mapa', now(), 'reservada', 'cuarentena/c-1', repeat('s', 43)),
  ('00000000-0000-4000-8000-000000000732', '00000000-0000-4000-8000-000000000711', repeat('b', 43),
   'reservada', -12.06, -77.046, 0, 'mapa', now(), 'reservada', 'cuarentena/c-2', repeat('t', 43)),
  ('00000000-0000-4000-8000-000000000733', '00000000-0000-4000-8000-000000000711', repeat('c', 43),
   'en_revision', -12.06, -77.047, 0, 'mapa', now(), 'revisada', 'revisadas/c-3.webp', null);

select is(
  public.confirmar_propuesta('00000000-0000-4000-8000-000000000731', repeat('x', 43),
    '00000000-0000-4000-8000-000000000711', date '2026-12-14',
    '[{"id":"00000000-0000-4000-8000-000000000731","tipo":"propuesta","ref":"00000000-0000-4000-8000-000000000733"},
      {"id":"00000000-0000-4000-8000-000000000733","tipo":"propuesta","ref":"00000000-0000-4000-8000-000000000731"}]'::jsonb),
  'ok', 'FR-020: confirmar una reserva devuelve ok');
select is(
  (select estado || '/' || foto_estado from public.propuestas_punto
    where id = '00000000-0000-4000-8000-000000000731'),
  'en_revision/en_cuarentena', 'FR-020: la propuesta pasa a en_revision con la foto en cuarentena');
select is(
  (select secreto_subida_hash from public.propuestas_punto
    where id = '00000000-0000-4000-8000-000000000731'),
  null, 'D-62: el secreto de subida se anula al confirmar');
select is(
  (select count(*)::integer from public.cupos_propuesta where id_anonimo_semana = repeat('x', 43)),
  1, 'FR-011: el cupo queda gastado');
select is(
  (select duplicado_propuesta_id from public.propuestas_punto
    where id = '00000000-0000-4000-8000-000000000733'),
  '00000000-0000-4000-8000-000000000731'::uuid, 'D-63: la marca va también en la otra propuesta');

select is(
  public.confirmar_propuesta('00000000-0000-4000-8000-000000000732', repeat('x', 43),
    '00000000-0000-4000-8000-000000000711', date '2026-12-14', '[]'::jsonb),
  'cupo_usado', 'FR-011: el mismo id anónimo en la misma semana no confirma otra');
select is(
  (select count(*)::integer from public.propuestas_punto
    where id = '00000000-0000-4000-8000-000000000732'),
  0, 'FR-020: la reserva que perdió el cupo se borra');

select is(
  public.confirmar_propuesta('00000000-0000-4000-8000-000000000731', repeat('y', 43),
    '00000000-0000-4000-8000-000000000711', date '2026-12-14', '[]'::jsonb),
  'no_vigente', 'D-67: una propuesta que ya no está reservada no se confirma otra vez');
select is(
  (select count(*)::integer from public.cupos_propuesta where id_anonimo_semana = repeat('y', 43)),
  0, 'FR-020: confirmar lo que no estaba reservado no gasta cupo');
reset role;

select ok(
  not has_function_privilege('anon', 'public.confirmar_propuesta(uuid, text, uuid, date, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.confirmar_propuesta(uuid, text, uuid, date, jsonb)', 'execute'),
  'FR-019: solo el servicio llama a confirmar_propuesta');
select ok(
  not (select prosecdef from pg_proc where proname = 'confirmar_propuesta'),
  'principio de RLS: la función no es SECURITY DEFINER');

select * from finish();
rollback;

-- 005 T009: máximo de puntos activos por obra y su valor por obra (FR-012, FR-026, SC-006).
-- Debe fallar hasta T012.
begin;
select plan(11);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000000501', 'Municipalidad propuestas A'),
  ('00000000-0000-4000-8000-000000000502', 'Municipalidad propuestas B');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000000511', '00000000-0000-4000-8000-000000000501', 'PROP-A', 'Obra propuestas A', 'activa'),
  ('00000000-0000-4000-8000-000000000512', '00000000-0000-4000-8000-000000000502', 'PROP-B', 'Obra propuestas B', 'activa');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('pr-lectura', '00000000-0000-4000-8000-000000000501', 'lectura'),
  ('pr-moderacion', '00000000-0000-4000-8000-000000000501', 'moderacion'),
  ('pr-administracion', '00000000-0000-4000-8000-000000000501', 'administracion'),
  ('pr-otra', '00000000-0000-4000-8000-000000000502', 'administracion');

create function pg_temp.punto(codigo text, estado text default 'activo') returns void
  language sql as $$
  insert into public.puntos_foto
    (obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
  values ('00000000-0000-4000-8000-000000000511', codigo, 'Punto ' || codigo, -12.05, -77.04, 25, 90, 0, estado)
$$;

select is((public.parametro_vigente('obra.puntos_max_activos', '00000000-0000-4000-8000-000000000501',
  '00000000-0000-4000-8000-000000000511') #>> '{}')::int, 12, 'FR-026: sin valor por obra rige el defecto de 12');

set local role service_role;
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, clave, valor, cambiado_por)
values ('obra', '00000000-0000-4000-8000-000000000501', '00000000-0000-4000-8000-000000000511',
  'obra.puntos_max_activos', '3', 'pr-administracion');
select lives_ok($$select pg_temp.punto('PRM2345A')$$, 'FR-012: primer punto activo');
select lives_ok($$select pg_temp.punto('PRM2345B')$$, 'FR-012: segundo punto activo');
select lives_ok($$select pg_temp.punto('PRM2345C')$$, 'FR-012: tercer punto activo, en el máximo');
select throws_ok($$select pg_temp.punto('PRM2345D')$$, '23514', null,
  'SC-006: el cuarto punto activo falla con check_violation');
select lives_ok($$select pg_temp.punto('PRM2345E', 'inactivo')$$, 'FR-022: un punto inactivo no cuenta');
select throws_ok(
  $$update public.puntos_foto set estado = 'activo' where codigo = 'PRM2345E'$$, '23514', null,
  'SC-006: reactivar en el máximo también falla');
select lives_ok(
  $$update public.puntos_foto set estado = 'inactivo' where codigo = 'PRM2345C'$$,
  'FR-022: desactivar libera un lugar');
select lives_ok(
  $$update public.puntos_foto set estado = 'activo' where codigo = 'PRM2345E'$$,
  'FR-022: reactivar con lugar libre pasa');
reset role;

-- FR-026: solo administración escribe y nunca un valor menor que los puntos activos.
select set_config('request.jwt.claims', '{"sub":"pr-moderacion","role":"authenticated"}', true);
set local role authenticated;
update public.valores_parametro set valor = '5', cambiado_por = 'pr-moderacion'
 where obra_id = '00000000-0000-4000-8000-000000000511';
select is((select valor from public.valores_parametro
            where obra_id = '00000000-0000-4000-8000-000000000511'), '3'::jsonb,
  'FR-026: moderación no cambia el máximo');
reset role;
select set_config('request.jwt.claims', '{"sub":"pr-administracion","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$update public.valores_parametro set valor = '2', cambiado_por = 'pr-administracion'
     where obra_id = '00000000-0000-4000-8000-000000000511'$$,
  '23514', null, 'FR-026: administración no baja el máximo bajo los puntos activos');
reset role;

select * from finish();
rollback;

-- 007 T007: instantáneas públicas (FR-008, FR-009; D-93, D-94; principio III).
-- `anon` solo lee, y solo de obras activas o terminadas; sin `sucia` ni `sucia_desde`.
begin;
select plan(31);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000007201', 'Municipalidad instantáneas');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000007211', '00000000-0000-4000-8000-000000007201',
   'INS-A', 'Obra activa', 'activa'),
  ('00000000-0000-4000-8000-000000007212', '00000000-0000-4000-8000-000000007201',
   'INS-T', 'Obra terminada', 'terminada'),
  ('00000000-0000-4000-8000-000000007213', '00000000-0000-4000-8000-000000007201',
   'INS-I', 'Obra inactiva', 'inactiva');

set local role service_role;
insert into public.instantaneas_publicas (obra_id, cui, esquema, version, datos, generada_en) values
  ('00000000-0000-4000-8000-000000007211', 'INS-A', 1, 1, '{"obra":"a"}', now()),
  ('00000000-0000-4000-8000-000000007212', 'INS-T', 1, 1, '{"obra":"t"}', now()),
  ('00000000-0000-4000-8000-000000007213', 'INS-I', 1, 1, '{"obra":"i"}', now());
reset role;

-- Estructura.
select has_table('public', 'instantaneas_publicas', 'existe instantaneas_publicas');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.instantaneas_publicas'::regclass),
  'instantaneas_publicas tiene RLS');
select col_default_is('public', 'instantaneas_publicas', 'sucia', 'false', 'sucia es false por defecto');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and (p.proname like '%instantanea%' or p.proname like '%reducida%')),
  0, 'ninguna función nueva es SECURITY DEFINER');
select ok(not has_table_privilege('anon', 'public.instantaneas_publicas', 'insert,update,delete'),
  'anon no tiene insert, update ni delete');
select ok(not has_table_privilege('authenticated', 'public.instantaneas_publicas', 'select'),
  'authenticated no tiene select');
select ok(has_column_privilege('anon', 'public.instantaneas_publicas', 'datos', 'select'),
  'anon lee datos');
select ok(not has_column_privilege('anon', 'public.instantaneas_publicas', 'sucia', 'select'),
  'anon no lee sucia');
select ok(not has_column_privilege('anon', 'public.instantaneas_publicas', 'sucia_desde', 'select'),
  'anon no lee sucia_desde');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'instantaneas_publicas'
      and roles && array['authenticated']::name[]),
  4, 'authenticated tiene una política por operación');

-- anon: lee solo obras activa y terminada.
set local role anon;
select is(
  (select count(*)::int from public.instantaneas_publicas
    where obra_id = '00000000-0000-4000-8000-000000007211'),
  1, 'anon lee la instantánea de una obra activa');
select is(
  (select count(*)::int from public.instantaneas_publicas
    where obra_id = '00000000-0000-4000-8000-000000007212'),
  1, 'anon lee la instantánea de una obra terminada');
select is(
  (select count(*)::int from public.instantaneas_publicas
    where obra_id = '00000000-0000-4000-8000-000000007213'),
  0, 'anon ve cero filas de una obra inactiva');
select is(
  (select datos ->> 'obra' from public.instantaneas_publicas where cui = 'INS-A'),
  'a', 'anon lee por cui');
select throws_ok($$select sucia from public.instantaneas_publicas$$, '42501', null,
  'anon no puede pedir la columna sucia');
select throws_ok($$select sucia_desde from public.instantaneas_publicas$$, '42501', null,
  'anon no puede pedir la columna sucia_desde');
select throws_ok($$select * from public.instantaneas_publicas$$, '42501', null,
  'anon no puede hacer select * (incluye columnas sin grant)');
select throws_ok(
  $$insert into public.instantaneas_publicas (obra_id, cui, esquema, version, datos, generada_en)
    values ('00000000-0000-4000-8000-000000007211', 'INS-X', 1, 1, '{}', now())$$,
  '42501', null, 'anon no inserta');
select throws_ok(
  $$update public.instantaneas_publicas set version = 9 where cui = 'INS-A'$$,
  '42501', null, 'anon no actualiza');
select throws_ok(
  $$delete from public.instantaneas_publicas where cui = 'INS-A'$$,
  '42501', null, 'anon no borra');
reset role;

-- authenticated: nada.
set local role authenticated;
-- 008: administración ve `sucia` de la suya (para marcarla); nadie más ve los datos.
select throws_ok($$select datos from public.instantaneas_publicas$$, '42501', null,
  'authenticated no lee');
select throws_ok(
  $$insert into public.instantaneas_publicas (obra_id, cui, esquema, version, datos, generada_en)
    values ('00000000-0000-4000-8000-000000007211', 'INS-X', 1, 1, '{}', now())$$,
  '42501', null, 'authenticated no inserta');
reset role;

-- service_role: todo, con las reglas de la tabla.
set local role service_role;
select is((select count(*)::int from public.instantaneas_publicas), 3,
  'service_role lee las tres (también la de la obra inactiva)');
select throws_ok(
  $$insert into public.instantaneas_publicas (obra_id, cui, esquema, version, datos, generada_en)
    values ('00000000-0000-4000-8000-000000007211', 'INS-A2', 1, 1, '{}', now())$$,
  '23505', null, 'una obra tiene una sola instantánea (PK)');
select throws_ok(
  $$update public.instantaneas_publicas set cui = 'INS-A' where cui = 'INS-T'$$,
  '23505', null, 'cui es único');
select throws_ok(
  $$update public.instantaneas_publicas set datos = '[1]' where cui = 'INS-A'$$,
  '23514', null, 'datos rechaza un jsonb que no sea objeto');
select throws_ok(
  $$update public.instantaneas_publicas set sucia = true where cui = 'INS-A'$$,
  '23514', null, 'sucia = true exige sucia_desde');
select throws_ok(
  $$update public.instantaneas_publicas set sucia_desde = now() where cui = 'INS-A'$$,
  '23514', null, 'sucia_desde exige sucia = true');
select lives_ok(
  $$update public.instantaneas_publicas set sucia = true, sucia_desde = now() where cui = 'INS-A'$$,
  'sucia = true con sucia_desde es coherente');

-- Regeneración con carrera controlada: el segundo update con la versión vieja no cambia nada.
create temp table resultado_cas (n int) on commit drop;
grant all on resultado_cas to service_role;
with a as (
  update public.instantaneas_publicas
     set version = version + 1, datos = '{"obra":"a2"}', sucia = false, sucia_desde = null
   where obra_id = '00000000-0000-4000-8000-000000007211' and version = 1
   returning 1)
insert into resultado_cas select count(*) from a;
with a as (
  update public.instantaneas_publicas
     set version = version + 1, datos = '{"obra":"a3"}'
   where obra_id = '00000000-0000-4000-8000-000000007211' and version = 1
   returning 1)
insert into resultado_cas select count(*) from a;
select is((select array_agg(n order by n desc) from resultado_cas), array[1, 0],
  'el primer update por versión cambia una fila y el segundo con la misma versión, ninguna');
select is((select version from public.instantaneas_publicas where cui = 'INS-A'), 2::bigint,
  'la versión subió una sola vez');
reset role;

select * from finish();
rollback;

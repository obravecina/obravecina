-- T003: temas configurables (003/data-model.md `temas`; D-47; FR-005, FR-013).
-- Lectura pública de los activos; anon no escribe; la escritura de administración usa
-- roles_funcionario y (select auth.uid()). El máximo de activos sale del catálogo.
-- El nombre 0008_temas.sql de tasks.md solo marca el orden: el archivo real lleva marca de tiempo.
begin;
select plan(24);

select has_table('public', 'temas', 'existe temas');
select has_table('public', 'roles_funcionario', 'existe la tabla mínima de roles');
select ok((select relrowsecurity from pg_class where oid = 'public.temas'::regclass),
  'temas tiene RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.roles_funcionario'::regclass),
  'roles_funcionario tiene RLS');

select ok(
  not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
  ),
  'ninguna función de public es SECURITY DEFINER');

select ok(
  exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'temas'
       and cmd = 'SELECT' and 'anon' = any(roles)
  ),
  'FR-005: anon lee los temas activos');

select ok(
  exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'temas'
       and (coalesce(qual, '') || coalesce(with_check, '')) like '%roles_funcionario%'
       and (coalesce(qual, '') || coalesce(with_check, '')) like '%auth.uid()%'
       and (
         (coalesce(qual, '') || coalesce(with_check, '')) like '%(select auth.uid())%'
         or (coalesce(qual, '') || coalesce(with_check, '')) like '%( SELECT auth.uid()%'
       )
  ),
  'la escritura de temas consulta roles_funcionario con (select auth.uid())');

select table_privs_are('public', 'temas', 'anon', ARRAY['SELECT'],
  'anon solo lee temas');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000000d1', 'Municipalidad de prueba de temas A'),
  ('00000000-0000-4000-8000-0000000000d2', 'Municipalidad de prueba de temas B');

insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('admin-a', '00000000-0000-4000-8000-0000000000d1', 'administracion'),
  ('admin-b', '00000000-0000-4000-8000-0000000000d2', 'administracion'),
  ('lectura-a', '00000000-0000-4000-8000-0000000000d1', 'lectura');

set local role service_role;
select lives_ok(
  $$insert into public.temas (id, municipalidad_id, texto_es, texto_en, orden, estado)
    values ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000d1',
            'Polvo', 'Dust', 1, 'activo')$$,
  'service_role crea un tema válido');
select throws_ok(
  $$insert into public.temas (municipalidad_id, texto_es, texto_en, orden, estado)
    values ('00000000-0000-4000-8000-0000000000d1', 'x', 'Dust', 2, 'activo')$$,
  '23514', null, 'el texto en español tiene entre 2 y 40 caracteres');
select throws_ok(
  $$insert into public.temas (municipalidad_id, texto_es, texto_en, orden, estado)
    values ('00000000-0000-4000-8000-0000000000d1', 'Ruido', 'N', 2, 'activo')$$,
  '23514', null, 'el texto en inglés tiene entre 2 y 40 caracteres');
select throws_ok(
  $$insert into public.temas (municipalidad_id, texto_es, texto_en, orden, estado)
    values ('00000000-0000-4000-8000-0000000000d1', 'Ruido', 'Noise', 2, 'borrador')$$,
  '23514', null, 'el estado es activo o retirado');

-- Completa hasta el máximo del catálogo (opinion.temas_max_activos, defecto 8).
insert into public.temas (municipalidad_id, texto_es, texto_en, orden, estado)
select '00000000-0000-4000-8000-0000000000d1', 'Tema ' || g, 'Topic ' || g, g + 1, 'activo'
  from generate_series(2, (public.parametro_vigente('opinion.temas_max_activos') #>> '{}')::int) g;
select throws_ok(
  $$insert into public.temas (municipalidad_id, texto_es, texto_en, orden, estado)
    values ('00000000-0000-4000-8000-0000000000d1', 'Extra', 'Extra', 20, 'activo')$$,
  '23514', null, 'FR-005: no se pasa de opinion.temas_max_activos activos');
select lives_ok(
  $$insert into public.temas (municipalidad_id, texto_es, texto_en, orden, estado)
    values ('00000000-0000-4000-8000-0000000000d1', 'Viejo', 'Old', 30, 'retirado')$$,
  'un tema retirado no cuenta para el máximo');
reset role;

set local role anon;
select is(
  (select count(*)::int from public.temas
    where municipalidad_id = '00000000-0000-4000-8000-0000000000d1' and estado = 'activo'),
  (public.parametro_vigente('opinion.temas_max_activos') #>> '{}')::int,
  'FR-005: anon ve los temas activos');
select is(
  (select count(*)::int from public.temas
    where municipalidad_id = '00000000-0000-4000-8000-0000000000d1' and estado = 'retirado'),
  0, 'anon no ve los temas retirados');
select throws_ok(
  $$insert into public.temas (municipalidad_id, texto_es, texto_en, orden, estado)
    values ('00000000-0000-4000-8000-0000000000d1', 'Otro', 'Other', 40, 'retirado')$$,
  '42501', null, 'principio III: anon no crea temas');
select throws_ok(
  $$update public.temas set texto_es = 'Cambiado'$$,
  '42501', null, 'principio III: anon no cambia temas');
select throws_ok(
  $$delete from public.temas$$,
  '42501', null, 'principio III: anon no borra temas');
reset role;

select set_config('request.jwt.claims', '{"sub":"lectura-a","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$insert into public.temas (municipalidad_id, texto_es, texto_en, orden, estado)
    values ('00000000-0000-4000-8000-0000000000d1', 'Lectura', 'Read', 41, 'retirado')$$,
  '42501', null, 'un rol de lectura no escribe temas');
reset role;

select set_config('request.jwt.claims', '{"sub":"admin-b","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$insert into public.temas (municipalidad_id, texto_es, texto_en, orden, estado)
    values ('00000000-0000-4000-8000-0000000000d1', 'Ajeno', 'Other', 42, 'retirado')$$,
  '42501', null, 'la administración de otra municipalidad no escribe estos temas');
reset role;

select set_config('request.jwt.claims', '{"sub":"admin-a","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$insert into public.temas (municipalidad_id, texto_es, texto_en, orden, estado)
    values ('00000000-0000-4000-8000-0000000000d1', 'Retiro', 'Retired', 43, 'retirado')$$,
  'la administración de la municipalidad escribe un tema retirado');
reset role;

select is(
  (select count(*)::int from public.temas t
     join public.municipalidades m on m.id = t.municipalidad_id
    where m.es_demostracion and t.estado = 'activo'),
  (public.parametro_vigente('opinion.temas_max_activos') #>> '{}')::int,
  'D-47: la demostración trae los temas base activos');
select ok(
  (select bool_and(char_length(texto_es) between 2 and 40 and char_length(texto_en) between 2 and 40)
     from public.temas t
     join public.municipalidades m on m.id = t.municipalidad_id
    where m.es_demostracion),
  'FR-013: cada tema de demostración tiene texto en español y en inglés');

select * from finish();
rollback;

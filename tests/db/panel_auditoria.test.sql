-- T003: auditoría solo-agregar y actividad sin IP (FR-015, FR-021; D-56).
-- anon y authenticated no actualizan ni borran auditoria.
-- actividad_panel no tiene columnas de IP ni de navegador.
-- Debe fallar hasta T005.
begin;
select plan(13);

select has_table('public', 'auditoria', 'FR-015: existe auditoria');
select has_table('public', 'actividad_panel', 'existe actividad_panel');
select ok(
  coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.auditoria')), false),
  'auditoria tiene RLS');
select ok(
  coalesce(
    (select relrowsecurity from pg_class where oid = to_regclass('public.actividad_panel')),
    false
  ),
  'actividad_panel tiene RLS');
select ok(
  not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
  ),
  'FR-021: ninguna función de public es SECURITY DEFINER');
select ok(
  not exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'actividad_panel'
       and (
         column_name ~* '(^|_)(ip|navegador|user_agent|useragent|direccion)(_|$)'
         or column_name in ('ip', 'ip_address', 'user_agent', 'navegador')
       )
  )
  and exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'actividad_panel'
       and column_name in ('funcionario_id', 'inicio', 'ultimo_uso')
  ),
  'FR-035: actividad_panel no tiene columnas de IP ni de navegador');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000000c1', 'Municipalidad de prueba de auditoría');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('func-auditoria', '00000000-0000-4000-8000-0000000000c1', 'administracion');

set local role service_role;
insert into public.auditoria (
  id, municipalidad_id, persona_id, persona_nombre, accion, elemento_tipo, elemento_id,
  motivo, nota_interna, detalle, creada_en, anonimizar_en
) values (
  '00000000-0000-4000-8000-0000000000c2',
  '00000000-0000-4000-8000-0000000000c1',
  'func-auditoria',
  'Funcionaria de prueba',
  'foto.rechazada',
  'foto',
  '00000000-0000-4000-8000-0000000000c3',
  'duplicada',
  null,
  '{}'::jsonb,
  now(),
  now() + interval '5 years'
);
reset role;

set local role anon;
select throws_ok(
  $$update public.auditoria set accion = 'editada'$$,
  '42501', null, 'FR-015: anon no actualiza auditoria');
select throws_ok(
  $$delete from public.auditoria$$,
  '42501', null, 'FR-015: anon no borra auditoria');
reset role;

select set_config('request.jwt.claims', '{"sub":"func-auditoria","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$update public.auditoria set accion = 'editada'$$,
  '42501', null, 'FR-015: authenticated no actualiza auditoria');
select throws_ok(
  $$delete from public.auditoria$$,
  '42501', null, 'FR-015: authenticated no borra auditoria');
reset role;

select is(
  (select accion from public.auditoria
    where id = '00000000-0000-4000-8000-0000000000c2'),
  'foto.rechazada', 'FR-015: la entrada sigue igual después de los intentos');

select ok(
  not exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'auditoria'
       and cmd in ('UPDATE', 'DELETE')
       and (roles && array['anon', 'authenticated']::name[])
  ),
  'FR-015: no hay política de UPDATE ni de DELETE para anon ni authenticated');

select ok(
  not exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename in ('auditoria', 'actividad_panel')
       and (
         coalesce(qual, '') || ' ' || coalesce(with_check, '')
       ) like '%auth.uid()%'
       and (
         coalesce(qual, '') || ' ' || coalesce(with_check, '')
       ) not like '%(select auth.uid())%'
       and (
         coalesce(qual, '') || ' ' || coalesce(with_check, '')
       ) not like '%( SELECT auth.uid()%'
  ),
  'FR-021: las políticas de auditoría usan (select auth.uid())');

select * from finish();
rollback;

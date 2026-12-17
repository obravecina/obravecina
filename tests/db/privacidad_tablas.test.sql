-- Principios III y XI: RLS en todas las tablas públicas, anon sin escritura, políticas con
-- (select auth.uid()) cuando usan la sesión, y ninguna función SECURITY DEFINER.
-- También deja fija la regla de publicación: opinion.minimo_publicar no baja de 10.
begin;
select plan(6);

select ok(
  not exists (
    select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
  ),
  'principio III: todas las tablas públicas tienen RLS');

select ok(
  not exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public'
       and grantee = 'anon'
       and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
  ),
  'principio III: anon no escribe tablas públicas');

select ok(
  not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'auth') and p.prosecdef
  ),
  'principio XI: ninguna función de public ni auth es SECURITY DEFINER');

select ok(
  not exists (
    select 1 from pg_policies
     where schemaname = 'public'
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
  'principio XI: las políticas que usan auth.uid() lo hacen con (select auth.uid())');

select is(public.parametro_vigente('opinion.minimo_publicar'), '10'::jsonb,
  'principio V: el mínimo para publicar opiniones es 10');

select ok(
  (select (minimo)::int >= 10 from public.parametros_defecto where clave = 'opinion.minimo_publicar'),
  'principio V: opinion.minimo_publicar no puede bajar de 10');

select * from finish();
rollback;

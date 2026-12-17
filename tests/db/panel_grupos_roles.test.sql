-- T002: lectura solo ve grupos sospechosos (FR-018, FR-021, FR-037, SC-011; D-55).
-- Lectura hace SELECT y no puede UPDATE el grupo ni opiniones.estado.
-- Moderación y administración sí deciden. Políticas con (select auth.uid()). Sin SECURITY DEFINER.
-- Debe fallar hasta T005, cuando la migración nueva estreche las políticas de la 003.
begin;
select plan(17);

select has_table('public', 'grupos_sospechosos', 'existe grupos_sospechosos');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.grupos_sospechosos'::regclass),
  'grupos_sospechosos tiene RLS');
select ok(
  not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
  ),
  'FR-021: ninguna función de public es SECURITY DEFINER');

select ok(
  exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'grupos_sospechosos'
       and cmd = 'SELECT' and 'authenticated' = any(roles)
       and (
     (coalesce(qual, '') || coalesce(with_check, '')) like '%(select auth.uid())%'
     or (coalesce(qual, '') || coalesce(with_check, '')) like '%( SELECT auth.uid()%'
   )
  ),
  'FR-018: el SELECT de grupos usa (select auth.uid())');

select ok(
  exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'grupos_sospechosos'
       and cmd = 'UPDATE' and 'authenticated' = any(roles)
       and (
         (coalesce(qual, '') || coalesce(with_check, '')) like '%(select auth.uid())%'
         or (coalesce(qual, '') || coalesce(with_check, '')) like '%( SELECT auth.uid()%'
       )
       and (coalesce(qual, '') || coalesce(with_check, '')) like '%moderacion%'
       and (coalesce(qual, '') || coalesce(with_check, '')) like '%administracion%'
  ),
  'FR-037: el UPDATE de grupos exige moderacion o administracion');

select ok(
  exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'opiniones'
       and cmd = 'UPDATE' and 'authenticated' = any(roles)
       and (
         (coalesce(qual, '') || coalesce(with_check, '')) like '%(select auth.uid())%'
         or (coalesce(qual, '') || coalesce(with_check, '')) like '%( SELECT auth.uid()%'
       )
       and (coalesce(qual, '') || coalesce(with_check, '')) like '%moderacion%'
       and (coalesce(qual, '') || coalesce(with_check, '')) like '%administracion%'
  ),
  'FR-037: el UPDATE de opiniones.estado exige moderacion o administracion');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000000b1', 'Municipalidad de prueba de roles A');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000b1',
   'ROLE-001', 'Obra de prueba de roles', 'activa');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values
  ('00000000-0000-4000-8000-0000000000b3', '00000000-0000-4000-8000-0000000000b2',
   'GRPB2345', 'Punto de prueba de roles', -12.1, -77.03, 25, 45, 0, 'activo');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('func-lectura', '00000000-0000-4000-8000-0000000000b1', 'lectura'),
  ('func-moderacion', '00000000-0000-4000-8000-0000000000b1', 'moderacion'),
  ('func-administracion', '00000000-0000-4000-8000-0000000000b1', 'administracion');

set local role service_role;
insert into public.grupos_sospechosos
  (id, punto_id, dia, calificacion, temas, cantidad, redes, telefonos, estado)
values
  ('00000000-0000-4000-8000-0000000000b4', '00000000-0000-4000-8000-0000000000b3',
   '2026-12-16', 1, '{}', 25, 2, 2, 'separado');
insert into public.opiniones
  (id, punto_id, obra_id, semana, calificacion, temas, comentario_tuvo_ocultamiento,
   id_anonimo_semana, estado, grupo_id)
values
  ('00000000-0000-4000-8000-0000000000b5', '00000000-0000-4000-8000-0000000000b3',
   '00000000-0000-4000-8000-0000000000b2', '2026-12-14', 1, '{}', false,
   'lectura-id-00000000000000000000000001', 'separada',
   '00000000-0000-4000-8000-0000000000b4');
reset role;

select set_config('request.jwt.claims', '{"sub":"func-lectura","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.grupos_sospechosos
    where id = '00000000-0000-4000-8000-0000000000b4'),
  1, 'FR-037: lectura hace SELECT del grupo de su municipalidad');
update public.grupos_sospechosos
   set estado = 'reintegrado',
       decidido_por = 'func-lectura',
       decidido_en = now()
 where id = '00000000-0000-4000-8000-0000000000b4';
update public.opiniones
   set estado = 'valida'
 where id = '00000000-0000-4000-8000-0000000000b5';
reset role;

select is(
  (select estado from public.grupos_sospechosos
    where id = '00000000-0000-4000-8000-0000000000b4'),
  'separado', 'FR-037: lectura no puede UPDATE el grupo');
select is(
  (select estado from public.opiniones
    where id = '00000000-0000-4000-8000-0000000000b5'),
  'separada', 'FR-037: lectura no puede UPDATE opiniones.estado');

select set_config('request.jwt.claims', '{"sub":"func-moderacion","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$update public.grupos_sospechosos
      set estado = 'reintegrado',
          decidido_por = 'func-moderacion',
          decidido_en = now()
    where id = '00000000-0000-4000-8000-0000000000b4'$$,
  'FR-018: moderacion decide el grupo');
reset role;
select is(
  (select estado from public.grupos_sospechosos
    where id = '00000000-0000-4000-8000-0000000000b4'),
  'reintegrado', 'SC-011: la decisión de moderacion se aplica');
select is(
  (select estado from public.opiniones
    where id = '00000000-0000-4000-8000-0000000000b5'),
  'valida', 'SC-011: reintegrar deja la opinión en valida');

select set_config('request.jwt.claims', '{"sub":"func-administracion","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$update public.grupos_sospechosos
      set estado = 'mantenido_fuera',
          decidido_por = 'func-administracion',
          decidido_en = now()
    where id = '00000000-0000-4000-8000-0000000000b4'$$,
  'FR-018: administracion decide el grupo');
reset role;
select is(
  (select estado from public.grupos_sospechosos
    where id = '00000000-0000-4000-8000-0000000000b4'),
  'mantenido_fuera', 'SC-011: la decisión de administracion se aplica');
select is(
  (select estado from public.opiniones
    where id = '00000000-0000-4000-8000-0000000000b5'),
  'separada', 'SC-011: mantener fuera deja la opinión separada');

select set_config('request.jwt.claims', '{"sub":"func-lectura","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.grupos_sospechosos
    where id = '00000000-0000-4000-8000-0000000000b4'),
  1, 'SC-011: lectura sigue viendo el grupo después de la decisión');
reset role;

select ok(
  not exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename in ('grupos_sospechosos', 'opiniones')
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
  'FR-021: las políticas de grupos y opiniones usan (select auth.uid())');

select * from finish();
rollback;

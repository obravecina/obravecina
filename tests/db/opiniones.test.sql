-- T015: opiniones (003/data-model.md `opiniones`; FR-006). La unicidad de id_anonimo_semana
-- rechaza la segunda fila. anon no lee ni escribe. RLS, (select auth.uid()) y sin SECURITY DEFINER.
begin;
select plan(17);

select has_table('public', 'opiniones', 'existe opiniones');
select ok((select relrowsecurity from pg_class where oid = 'public.opiniones'::regclass),
  'opiniones tiene RLS');
select ok(
  not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
  ),
  'ninguna función de public es SECURITY DEFINER');
select ok(
  not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'opiniones'
       and column_name in ('captura_id', 'token', 'token_dispositivo', 'ip', 'huella_red')
  ),
  'FR-007: opiniones no guarda captura, token, IP ni huella');
select col_is_unique('public', 'opiniones', 'id_anonimo_semana',
  'FR-006: id_anonimo_semana es único');
select table_privs_are('public', 'opiniones', 'anon', ARRAY[]::text[],
  'anon no tiene privilegios en opiniones');

select ok(
  exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'opiniones'
       and (coalesce(qual, '') || coalesce(with_check, '')) like '%roles_funcionario%'
       and (
         (coalesce(qual, '') || coalesce(with_check, '')) like '%(select auth.uid())%'
         or (coalesce(qual, '') || coalesce(with_check, '')) like '%( SELECT auth.uid()%'
       )
  ),
  'el comentario lo leen funcionarios con (select auth.uid())');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000000f1', 'Municipalidad de prueba de opiniones A'),
  ('00000000-0000-4000-8000-0000000000f2', 'Municipalidad de prueba de opiniones B');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-0000000000f3', '00000000-0000-4000-8000-0000000000f1',
   'OPIN-001', 'Obra de prueba de opiniones', 'activa');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values
  ('00000000-0000-4000-8000-0000000000f4', '00000000-0000-4000-8000-0000000000f3',
   'APNA2345', 'Punto de prueba de opiniones', -12.1, -77.03, 25, 45, 0, 'activo');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('func-a', '00000000-0000-4000-8000-0000000000f1', 'moderacion'),
  ('func-b', '00000000-0000-4000-8000-0000000000f2', 'moderacion');

set local role service_role;
select lives_ok(
  $$insert into public.opiniones
      (punto_id, obra_id, semana, calificacion, temas, comentario, comentario_tuvo_ocultamiento,
       estado_comentario, id_anonimo_semana, estado)
    values
      ('00000000-0000-4000-8000-0000000000f4', '00000000-0000-4000-8000-0000000000f3',
       '2026-12-14', 4, '{}', 'comentario filtrado', false, 'pendiente',
       'id-semanal-de-prueba-aaaaaaaaaaaaaaaaaaaaaaa', 'valida')$$,
  'service_role guarda una opinión válida');
select throws_ok(
  $$insert into public.opiniones
      (punto_id, obra_id, semana, calificacion, temas, comentario_tuvo_ocultamiento,
       id_anonimo_semana, estado)
    values
      ('00000000-0000-4000-8000-0000000000f4', '00000000-0000-4000-8000-0000000000f3',
       '2026-12-14', 2, '{}', false,
       'id-semanal-de-prueba-aaaaaaaaaaaaaaaaaaaaaaa', 'valida')$$,
  '23505', null, 'FR-006: la segunda fila con el mismo id_anonimo_semana se rechaza');
select throws_ok(
  $$insert into public.opiniones
      (punto_id, obra_id, semana, calificacion, temas, comentario_tuvo_ocultamiento,
       id_anonimo_semana, estado)
    values
      ('00000000-0000-4000-8000-0000000000f4', '00000000-0000-4000-8000-0000000000f3',
       '2026-12-14', 9, '{}', false, 'otro-id-semanal-bbbbbbbbbbbbbbbbbbbbbbbbbbb', 'valida')$$,
  '23514', null, 'la calificación solo va de 1 a 5');
select lives_ok(
  $$insert into public.opiniones
      (punto_id, obra_id, semana, calificacion, temas, comentario_tuvo_ocultamiento,
       id_anonimo_semana, estado)
    values
      ('00000000-0000-4000-8000-0000000000f4', '00000000-0000-4000-8000-0000000000f3',
       '2026-12-21', 3, '{}', false, 'id-semana-siguiente-ccccccccccccccccccccccc', 'valida')$$,
  'FR-006: otra semana acepta otra opinión del mismo punto');
reset role;

set local role anon;
select throws_ok(
  $$select comentario from public.opiniones$$,
  '42501', null, 'anon no lee opiniones');
select throws_ok(
  $$insert into public.opiniones
      (punto_id, obra_id, semana, calificacion, temas, comentario_tuvo_ocultamiento,
       id_anonimo_semana)
    values
      ('00000000-0000-4000-8000-0000000000f4', '00000000-0000-4000-8000-0000000000f3',
       '2026-12-14', 1, '{}', false, 'anon-no-escribe-ddddddddddddddddddddddddddd')$$,
  '42501', null, 'principio III: anon no escribe opiniones');
reset role;

select set_config('request.jwt.claims', '{"sub":"func-b","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.opiniones),
  0, 'un funcionario de otra municipalidad no lee el comentario');
reset role;

select set_config('request.jwt.claims', '{"sub":"func-a","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.opiniones),
  2, 'el funcionario de la municipalidad de la obra lee las opiniones');
select throws_ok(
  $$update public.opiniones set calificacion = 1$$,
  '42501', null, 'el funcionario no reescribe la opinión del vecino');
reset role;

select is(
  (select count(*)::int from public.opiniones
    where id_anonimo_semana = 'id-semanal-de-prueba-aaaaaaaaaaaaaaaaaaaaaaa'),
  1, 'FR-006: queda una sola fila con ese identificador semanal');

select * from finish();
rollback;

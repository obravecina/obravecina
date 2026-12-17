-- T020: comentarios privados (003 FR-009; research.md D-46).
-- anon no lee ningún comentario; un funcionario de otra municipalidad tampoco;
-- ninguna vista pública tiene la columna. RLS con (select auth.uid()), sin SECURITY DEFINER.
begin;
select plan(12);

select has_table('public', 'opiniones', 'existe opiniones');
select has_column('public', 'opiniones', 'comentario', 'opiniones guarda el comentario filtrado');
select has_column('public', 'opiniones', 'estado_comentario', 'el comentario tiene estado de moderación');

select ok(
  not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
  ),
  'FR-009: ninguna función de public es SECURITY DEFINER');

select ok(
  not exists (
    select 1
      from information_schema.columns c
      join information_schema.views v
        on v.table_schema = c.table_schema and v.table_name = c.table_name
     where c.table_schema = 'public'
       and c.column_name in ('comentario', 'comentario_tuvo_ocultamiento', 'estado_comentario')
  ),
  'FR-009: ninguna vista pública tiene la columna del comentario');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000000c1', 'Municipalidad de prueba de comentarios A'),
  ('00000000-0000-4000-8000-0000000000c2', 'Municipalidad de prueba de comentarios B');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000c1',
   'COME-001', 'Obra de prueba de comentarios', 'activa');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values
  ('00000000-0000-4000-8000-0000000000c4', '00000000-0000-4000-8000-0000000000c3',
   'CMNA2345', 'Punto de prueba de comentarios', -12.1, -77.03, 25, 45, 0, 'activo');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('func-com-a', '00000000-0000-4000-8000-0000000000c1', 'moderacion'),
  ('func-com-b', '00000000-0000-4000-8000-0000000000c2', 'moderacion');

set local role service_role;
insert into public.opiniones
  (punto_id, obra_id, semana, calificacion, temas, comentario, comentario_tuvo_ocultamiento,
   estado_comentario, id_anonimo_semana, estado)
values
  ('00000000-0000-4000-8000-0000000000c4', '00000000-0000-4000-8000-0000000000c3',
   '2026-12-14', 4, '{}', 'comentario ya filtrado', true, 'pendiente',
   'comentario-pendiente-aaaaaaaaaaaaaaaaaaaa', 'valida'),
  ('00000000-0000-4000-8000-0000000000c4', '00000000-0000-4000-8000-0000000000c3',
   '2026-12-21', 3, '{}', 'comentario aprobado filtrado', false, 'aprobado',
   'comentario-aprobado-bbbbbbbbbbbbbbbbbbbb', 'valida');
reset role;

set local role anon;
select throws_ok(
  $$select comentario from public.opiniones$$,
  '42501', null, 'FR-009: anon no lee ningún comentario');
select throws_ok(
  $$select comentario from public.opiniones where estado_comentario = 'aprobado'$$,
  '42501', null, 'FR-009: anon no lee comentarios aprobados');
reset role;

select set_config('request.jwt.claims', '{"sub":"func-com-b","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.opiniones where comentario is not null),
  0, 'FR-009: un funcionario de otra municipalidad no lee comentarios');
reset role;

select set_config('request.jwt.claims', '{"sub":"func-com-a","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.opiniones where comentario is not null),
  2, 'FR-009: el funcionario de la municipalidad de la obra lee los comentarios');
select is(
  (select comentario from public.opiniones where estado_comentario = 'pendiente'),
  'comentario ya filtrado',
  'FR-009: el comentario pendiente queda en la cola de la municipalidad');
reset role;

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
  'FR-009: la lectura del comentario usa roles_funcionario y (select auth.uid())');

select * from finish();
rollback;

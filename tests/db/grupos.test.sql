-- T030: grupos sospechosos (FR-012; data-model.md `grupos_sospechosos`).
-- Reintegrar o mantener fuera cambia el estado de las opiniones sin borrar ninguna.
-- Solo los funcionarios de la municipalidad de la obra pueden decidir.
begin;
select plan(15);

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
  'ninguna función de public es SECURITY DEFINER');
select table_privs_are('public', 'grupos_sospechosos', 'anon', ARRAY[]::text[],
  'anon no tiene privilegios en grupos_sospechosos');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000000a1', 'Municipalidad de prueba de grupos A'),
  ('00000000-0000-4000-8000-0000000000a2', 'Municipalidad de prueba de grupos B');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000a1',
   'GRUP-001', 'Obra de prueba de grupos', 'activa');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values
  ('00000000-0000-4000-8000-0000000000a4', '00000000-0000-4000-8000-0000000000a3',
   'GRPA2345', 'Punto de prueba de grupos', -12.1, -77.03, 25, 45, 0, 'activo');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('func-grupo-a', '00000000-0000-4000-8000-0000000000a1', 'moderacion'),
  ('func-grupo-b', '00000000-0000-4000-8000-0000000000a2', 'moderacion');

set local role service_role;
insert into public.grupos_sospechosos
  (id, punto_id, dia, calificacion, temas, cantidad, redes, telefonos, estado)
values
  ('00000000-0000-4000-8000-0000000000a5', '00000000-0000-4000-8000-0000000000a4',
   '2026-12-16', 1, '{}', 25, 2, 2, 'separado');

insert into public.opiniones
  (id, punto_id, obra_id, semana, calificacion, temas, comentario_tuvo_ocultamiento,
   id_anonimo_semana, estado, grupo_id)
select ('00000000-0000-4000-8000-0000000001' || lpad(g::text, 2, '0'))::uuid,
       '00000000-0000-4000-8000-0000000000a4',
       '00000000-0000-4000-8000-0000000000a3',
       '2026-12-14', 1, '{}', false,
       'grupo-id-' || lpad(g::text, 32, '0'),
       'separada',
       '00000000-0000-4000-8000-0000000000a5'
  from generate_series(1, 25) g;
select is((select count(*)::int from public.opiniones
            where grupo_id = '00000000-0000-4000-8000-0000000000a5'),
  25, 'hay 25 opiniones separadas del grupo');
reset role;

select set_config('request.jwt.claims', '{"sub":"func-grupo-a","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$update public.grupos_sospechosos
      set estado = 'reintegrado',
          decidido_por = 'func-grupo-a',
          decidido_en = now()
    where id = '00000000-0000-4000-8000-0000000000a5'$$,
  'FR-012: el funcionario de la municipalidad reintegra el grupo');
reset role;

select is(
  (select estado from public.grupos_sospechosos
    where id = '00000000-0000-4000-8000-0000000000a5'),
  'reintegrado', 'FR-012: el grupo queda reintegrado');
select is(
  (select count(*)::int from public.opiniones
    where grupo_id = '00000000-0000-4000-8000-0000000000a5'),
  25, 'FR-012: reintegrar no borra ninguna opinión');
select is(
  (select count(*)::int from public.opiniones
    where grupo_id = '00000000-0000-4000-8000-0000000000a5' and estado = 'valida'),
  25, 'FR-012: reintegrar devuelve las opiniones a valida');

select set_config('request.jwt.claims', '{"sub":"func-grupo-a","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$update public.grupos_sospechosos
      set estado = 'mantenido_fuera',
          decidido_por = 'func-grupo-a',
          decidido_en = now()
    where id = '00000000-0000-4000-8000-0000000000a5'$$,
  'FR-012: el funcionario mantiene el grupo fuera');
reset role;

select is(
  (select count(*)::int from public.opiniones
    where grupo_id = '00000000-0000-4000-8000-0000000000a5'),
  25, 'FR-012: mantener fuera no borra ninguna opinión');
select is(
  (select count(*)::int from public.opiniones
    where grupo_id = '00000000-0000-4000-8000-0000000000a5' and estado = 'separada'),
  25, 'FR-012: mantener fuera deja las opiniones separadas');

select set_config('request.jwt.claims', '{"sub":"func-grupo-b","role":"authenticated"}', true);
set local role authenticated;
update public.grupos_sospechosos
   set estado = 'reintegrado',
       decidido_por = 'func-grupo-b',
       decidido_en = now()
 where id = '00000000-0000-4000-8000-0000000000a5';
reset role;
select is(
  (select estado from public.grupos_sospechosos
    where id = '00000000-0000-4000-8000-0000000000a5'),
  'mantenido_fuera',
  'FR-012: un funcionario de otra municipalidad no puede decidir');

set local role anon;
select throws_ok(
  $$update public.grupos_sospechosos set estado = 'reintegrado'
    where id = '00000000-0000-4000-8000-0000000000a5'$$,
  '42501', null, 'FR-012: anon no decide sobre un grupo');
reset role;

select is(
  (select count(*)::int from public.opiniones
    where grupo_id = '00000000-0000-4000-8000-0000000000a5'),
  25, 'FR-012: las opiniones siguen guardadas después de los intentos ajenos');

select * from finish();
rollback;

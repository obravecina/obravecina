-- T027: registro de /api/cron (ADR 0009). Solo service_role lo lee y lo escribe; una tarea se
-- reserva una sola vez por ventana.
begin;
select plan(13);

select has_table('public', 'cron_llamadas', 'existe cron_llamadas');
select has_table('public', 'cron_tareas', 'existe cron_tareas');
select ok((select relrowsecurity from pg_class where oid = 'public.cron_llamadas'::regclass),
  'cron_llamadas tiene RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.cron_tareas'::regclass),
  'cron_tareas tiene RLS');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename in ('cron_llamadas', 'cron_tareas')),
  0, 'no tienen políticas: anon y authenticated no ven ninguna fila');

set local role service_role;
select lives_ok(
  $$insert into public.cron_llamadas (ventana) values ('2026-12-15 12:00:00+00'),
                                                       ('2026-12-15 12:00:00+00')$$,
  'service_role anota llamadas');
select lives_ok(
  $$insert into public.cron_tareas (tarea, ventana) values ('claves_vencidas', '2026-12-15 12:00:00+00')$$,
  'service_role reserva una tarea en la ventana');
select throws_ok(
  $$insert into public.cron_tareas (tarea, ventana) values ('claves_vencidas', '2026-12-15 12:00:00+00')$$,
  '23505', null, 'la misma tarea no se reserva dos veces en la ventana');
select throws_ok(
  $$insert into public.cron_tareas (tarea, ventana) values ('Borrar Todo', '2026-12-15 12:00:00+00')$$,
  '23514', null, 'el nombre de la tarea es un identificador en minúsculas');
select is((select count(*)::int from public.cron_llamadas where ventana = '2026-12-15 12:00:00+00'),
  2, 'service_role cuenta las llamadas de la ventana');
reset role;

set local role anon;
select throws_ok($$select * from public.cron_tareas$$, '42501', null,
  'anon no puede leer cron_tareas');
select throws_ok($$insert into public.cron_llamadas (ventana) values (now())$$, '42501', null,
  'anon no puede anotar llamadas');
reset role;

set local role authenticated;
select throws_ok($$delete from public.cron_tareas$$, '42501', null,
  'authenticated no puede borrar reservas');
reset role;

select * from finish();
rollback;

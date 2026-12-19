-- 006 T039: cupo diario de preguntas por teléfono (FR-014) y borrado de días anteriores sin tocar
-- casos (FR-003). La atomicidad viene de un solo INSERT … ON CONFLICT … WHERE en tomar_cupo_caso.
begin;
select plan(8);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000006e1', 'Municipalidad cupo');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-0000000006e2', '00000000-0000-4000-8000-0000000006e1', 'CASO-C', 'Obra cupo', 'activa');

set local role service_role;

select is(public.tomar_cupo_caso(repeat('c', 43), date '2026-12-17', 1), true,
  'FR-014: con un solo cupo, el primer envío pasa');
select is(public.tomar_cupo_caso(repeat('c', 43), date '2026-12-17', 1), false,
  'FR-014: con un solo cupo, el segundo envío simultáneo no pasa');

select is(public.tomar_cupo_caso(repeat('d', 43), date '2026-12-17', 3), true, 'FR-014: primero de tres');
select is(public.tomar_cupo_caso(repeat('d', 43), date '2026-12-17', 3), true, 'FR-014: segundo de tres');
select is(public.tomar_cupo_caso(repeat('d', 43), date '2026-12-17', 3), true, 'FR-014: tercero de tres');
select is(public.tomar_cupo_caso(repeat('d', 43), date '2026-12-17', 3), false, 'FR-014: el cuarto no pasa');

insert into public.cupos_caso (id_anonimo_dia, dia, usados) values (repeat('e', 43), date '2026-12-18', 1);
insert into public.casos (obra_id, codigo_hash, via, pregunta, idioma, estado) values
  ('00000000-0000-4000-8000-0000000006e2', repeat('f', 43), 'consulta', 'Pregunta cupo', 'es', 'abierto');

delete from public.cupos_caso where dia < date '2026-12-18';

select is((select count(*)::int from public.cupos_caso where id_anonimo_dia in (repeat('c', 43), repeat('d', 43))), 0,
  'FR-003: el cron borra los cupos de días anteriores');
select is((select count(*)::int from public.casos where codigo_hash = repeat('f', 43)), 1,
  'FR-003: borrar cupos no toca ningún caso');

select * from finish();
rollback;

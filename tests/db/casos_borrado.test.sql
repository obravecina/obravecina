-- 006 T010: borrado en cascada y separación de las preguntas frecuentes (FR-026, FR-024, SC-009).
-- Debe fallar hasta T026.
begin;
select plan(7);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000000661', 'Municipalidad borrado');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000000662', '00000000-0000-4000-8000-000000000661', 'CASO-D', 'Obra borrado', 'activa');

set local role service_role;
insert into public.casos (id, obra_id, codigo_hash, via, pregunta, idioma, estado) values
  ('00000000-0000-4000-8000-000000000671', '00000000-0000-4000-8000-000000000662', repeat('a', 43), 'consulta', 'Pregunta anterior', 'es', 'abierto');
insert into public.casos (id, obra_id, codigo_hash, via, pregunta, idioma, estado, caso_anterior_id) values
  ('00000000-0000-4000-8000-000000000672', '00000000-0000-4000-8000-000000000662', repeat('b', 43), 'consulta', 'Pregunta nueva', 'es', 'abierto', '00000000-0000-4000-8000-000000000671');
insert into public.borradores_caso (id, caso_id, texto, idioma, modelo, prompt_version, fuentes) values
  ('00000000-0000-4000-8000-000000000681', '00000000-0000-4000-8000-000000000671', 'Borrador', 'es', 'm', 'v1', '[]');
insert into public.respuestas_caso (id, caso_id, texto, idioma, origen, aprobada_por) values
  ('00000000-0000-4000-8000-000000000691', '00000000-0000-4000-8000-000000000671', 'Respuesta', 'es', 'persona', 'cs-x');
insert into public.preguntas_frecuentes
  (id, obra_id, pregunta_es, respuesta_es, texto_en_estado, estado, publicada_por) values
  ('00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-000000000662', 'P frecuente', 'R frecuente', 'ausente', 'publicada', 'cs-x');

select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name = 'preguntas_frecuentes'
      and column_name in ('caso_id', 'caso_anterior_id')),
  0, 'FR-024: preguntas_frecuentes no tiene columna que apunte a casos');
select is(
  (select count(*)::int from information_schema.table_constraints c
     join information_schema.constraint_column_usage u using (constraint_name, constraint_schema)
    where c.table_name = 'preguntas_frecuentes' and c.constraint_type = 'FOREIGN KEY'
      and u.table_name = 'casos'),
  0, 'FR-024: preguntas_frecuentes no tiene llave foránea a casos');

delete from public.casos where id = '00000000-0000-4000-8000-000000000671';

select is((select count(*)::int from public.respuestas_caso where caso_id = '00000000-0000-4000-8000-000000000671'),
  0, 'FR-026: borrar un caso borra sus respuestas');
select is((select count(*)::int from public.borradores_caso where caso_id = '00000000-0000-4000-8000-000000000671'),
  0, 'FR-026: borrar un caso borra sus borradores');
select is((select caso_anterior_id from public.casos where id = '00000000-0000-4000-8000-000000000672'),
  null::uuid, 'SC-009: caso_anterior_id queda en null');
select is((select count(*)::int from public.preguntas_frecuentes
            where obra_id = '00000000-0000-4000-8000-000000000662'), 1,
  'FR-024: las preguntas frecuentes no cambian');
select is((select respuesta_es from public.preguntas_frecuentes where id = '00000000-0000-4000-8000-0000000006a1'),
  'R frecuente', 'FR-024: el texto de la pregunta frecuente sigue igual');
reset role;

select * from finish();
rollback;

-- 006 T080: el reinicio de la demostración borra casos, preguntas frecuentes, palabras clave y
-- consumo de IA de la municipalidad de demostración, los vuelve a sembrar y no toca otras
-- (demo casos; 004 FR-026). Los cupos diarios son anónimos y no se tocan.
begin;
select plan(13);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000000901', 'Municipalidad ajena a la demostración');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000000911', '00000000-0000-4000-8000-000000000901', 'CDEMO-X', 'Obra ajena', 'activa');
insert into public.casos (id, obra_id, codigo_hash, via, pregunta, idioma, estado) values
  ('00000000-0000-4000-8000-000000000921', '00000000-0000-4000-8000-000000000911', repeat('x', 43),
   'consulta', 'Pregunta de otra municipalidad', 'es', 'abierto'),
  ('d0000000-0000-4000-8000-0000000000f1', 'd0000000-0000-4000-8000-000000000011', repeat('y', 43),
   'consulta', 'Pregunta extra de la demostración', 'es', 'abierto');
insert into public.preguntas_frecuentes (id, obra_id, pregunta_es, respuesta_es, estado, publicada_por) values
  ('00000000-0000-4000-8000-000000000931', '00000000-0000-4000-8000-000000000911',
   '¿Ajena?', 'Sí.', 'publicada', 'x');
insert into public.palabras_clave (id, municipalidad_id, termino, idioma, tipo, creado_por) values
  ('00000000-0000-4000-8000-000000000941', '00000000-0000-4000-8000-000000000901', 'ajena', 'es', 'sensible', 'x'),
  ('d0000000-0000-4000-8000-0000000000f2', 'd0000000-0000-4000-8000-000000000001', 'extra', 'es', 'sensible', 'x');
insert into public.consumo_ia (municipalidad_id, mes, usd_estimado) values
  ('00000000-0000-4000-8000-000000000901', date '2026-12-01', 1),
  ('d0000000-0000-4000-8000-000000000001', date '2026-12-01', 2);
insert into public.cupos_caso (id_anonimo_dia, dia, usados) values (repeat('c', 43), current_date, 1);

select is((select count(*)::int from public.casos
            where obra_id = 'd0000000-0000-4000-8000-000000000011' and pregunta like 'Pregunta extra%'), 1,
  'demo casos: antes del reinicio la demostración tiene un caso extra');

set local role service_role;
select lives_ok($$select public.reiniciar_demostracion()$$, '004 FR-026: el reinicio corre con casos');
reset role;

select is((select count(*)::int from public.casos where pregunta like 'Pregunta extra%'), 0,
  'demo casos: el reinicio borra los casos que no son de la semilla');
select is((select count(*)::int from public.casos c
            join public.obras o on o.id = c.obra_id
            where o.municipalidad_id = 'd0000000-0000-4000-8000-000000000001'), 8,
  'demo casos: vuelve a sembrar los ocho casos de demostración');
select is((select count(*)::int from public.respuestas_caso r
            join public.casos c on c.id = r.caso_id
            where c.obra_id = 'd0000000-0000-4000-8000-000000000011'), 2,
  'demo casos: vuelve a sembrar las dos respuestas aprobadas');
select is((select count(*)::int from public.preguntas_frecuentes
            where obra_id = 'd0000000-0000-4000-8000-000000000011'), 2,
  'demo casos: vuelve a sembrar las dos preguntas frecuentes');
select is((select count(*)::int from public.palabras_clave
            where municipalidad_id = 'd0000000-0000-4000-8000-000000000001' and termino = 'extra'), 0,
  'demo casos: el reinicio borra las palabras agregadas que no son de la semilla');
select is((select count(*)::int from public.palabras_clave
            where municipalidad_id = 'd0000000-0000-4000-8000-000000000001'), 2,
  'demo casos: vuelve a sembrar las dos palabras clave');
select is((select count(*)::int from public.consumo_ia
            where municipalidad_id = 'd0000000-0000-4000-8000-000000000001'), 0,
  'demo casos: el reinicio borra el consumo de IA de la demostración');
select is((select count(*)::int from public.casos
            where obra_id = '00000000-0000-4000-8000-000000000911'), 1,
  'demo casos: no toca los casos de otra municipalidad');
select is((select count(*)::int from public.preguntas_frecuentes
            where obra_id = '00000000-0000-4000-8000-000000000911'), 1,
  'demo casos: no toca las preguntas frecuentes de otra municipalidad');
select is((select count(*)::int from public.palabras_clave
            where municipalidad_id = '00000000-0000-4000-8000-000000000901')
        + (select count(*)::int from public.consumo_ia
            where municipalidad_id = '00000000-0000-4000-8000-000000000901'), 2,
  'demo casos: no toca las palabras ni el consumo de otra municipalidad');
select is((select count(*)::int from public.cupos_caso where id_anonimo_dia = repeat('c', 43)), 1,
  'demo casos: los cupos son anónimos y no se tocan; los borra el cron');

select * from finish();
rollback;

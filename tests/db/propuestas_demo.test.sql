-- 005 T053: el reinicio de la demostración borra propuestas, cupos y valores por obra de la
-- municipalidad de demostración y no toca otras (demo propuestas; 004 FR-026).
begin;
select plan(8);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000000801', 'Municipalidad ajena a la demostración');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000000811', '00000000-0000-4000-8000-000000000801', 'PDEMO-X', 'Obra ajena', 'activa');
insert into public.propuestas_punto
  (id, obra_id, codigo_hash, estado, lat, lng, rumbo, rumbo_origen, capturada_en)
values
  ('00000000-0000-4000-8000-000000000821', '00000000-0000-4000-8000-000000000811', repeat('x', 43),
   'en_revision', -12.06, -77.045, 0, 'mapa', now()),
  ('d0000000-0000-4000-8000-0000000000a1', 'd0000000-0000-4000-8000-000000000011', repeat('y', 43),
   'en_revision', -12.06, -77.045, 0, 'mapa', now());
insert into public.cupos_propuesta (id_anonimo_semana, obra_id, semana) values
  (repeat('c', 43), '00000000-0000-4000-8000-000000000811', '2026-12-14'),
  (repeat('d', 43), 'd0000000-0000-4000-8000-000000000011', '2026-12-14');
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, clave, valor, cambiado_por) values
  ('obra', '00000000-0000-4000-8000-000000000801', '00000000-0000-4000-8000-000000000811',
   'obra.puntos_max_activos', '5', 'x'),
  ('obra', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000011',
   'obra.puntos_max_activos', '4', 'x');

select is((select count(*)::int from public.propuestas_punto
            where obra_id = 'd0000000-0000-4000-8000-000000000011'), 1,
  'demo propuestas: antes del reinicio la demostración tiene una propuesta');

set local role service_role;
select lives_ok($$select public.reiniciar_demostracion()$$, '004 FR-026: el reinicio corre con propuestas');
reset role;

select is((select count(*)::int from public.propuestas_punto
            where obra_id = 'd0000000-0000-4000-8000-000000000011'), 0,
  'demo propuestas: el reinicio borra las propuestas de la demostración');
select is((select count(*)::int from public.cupos_propuesta
            where obra_id = 'd0000000-0000-4000-8000-000000000011'), 0,
  'demo propuestas: el reinicio borra los cupos de la demostración');
select is((select count(*)::int from public.valores_parametro
            where municipalidad_id = 'd0000000-0000-4000-8000-000000000001'), 0,
  'demo propuestas: el reinicio borra los valores por obra de la demostración');
select is((select count(*)::int from public.propuestas_punto
            where obra_id = '00000000-0000-4000-8000-000000000811'), 1,
  'demo propuestas: no toca las propuestas de otra municipalidad');
select is((select count(*)::int from public.cupos_propuesta
            where obra_id = '00000000-0000-4000-8000-000000000811'), 1,
  'demo propuestas: no toca los cupos de otra municipalidad');
select is((select count(*)::int from public.valores_parametro
            where municipalidad_id = '00000000-0000-4000-8000-000000000801'), 1,
  'demo propuestas: no toca los valores de otra municipalidad');

select * from finish();
rollback;

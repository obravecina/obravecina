-- 005 T013: foto de propuesta como captura, auditoría y marca del área (FR-002, FR-015, FR-024;
-- D-59, D-68). Datos de demostración inventados.
begin;
select plan(7);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000000601', 'Municipalidad capturas de propuestas');
insert into public.obras (id, municipalidad_id, cui, nombre, area, estado) values
  ('00000000-0000-4000-8000-000000000611', '00000000-0000-4000-8000-000000000601', 'PCAP-1',
   'Obra capturas de propuestas',
   '{"type":"Polygon","coordinates":[[[-77.05,-12.05],[-77.04,-12.05],[-77.04,-12.04],[-77.05,-12.04],[-77.05,-12.05]]]}'::jsonb,
   'activa');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values ('00000000-0000-4000-8000-000000000621', '00000000-0000-4000-8000-000000000611',
  'PCP23456', 'Punto de ejemplo', -12.045, -77.045, 25, 90, 0, 'activo');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('pc-lectura', '00000000-0000-4000-8000-000000000601', 'lectura'),
  ('pc-moderacion', '00000000-0000-4000-8000-000000000601', 'moderacion');

set local role service_role;
insert into public.propuestas_punto
  (id, obra_id, codigo_hash, estado, lat, lng, rumbo, rumbo_origen, capturada_en, foto_estado, objeto)
values ('00000000-0000-4000-8000-000000000631', '00000000-0000-4000-8000-000000000611', repeat('p', 43),
  'en_revision', -12.06, -77.045, 0, 'mapa', now(), 'revisada', 'revisadas/pc-1.webp');
reset role;

select throws_ok(
  $$insert into public.capturas (punto_id, capturada_en, modo_guia, estado, objeto)
    values ('00000000-0000-4000-8000-000000000621', now(), 'sin_silueta', 'revisada', 'revisadas/x.webp')$$,
  '23514', null, 'FR-014: solo una propuesta puede no tener identificador diario');

select set_config('request.jwt.claims', '{"sub":"pc-lectura","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$insert into public.capturas (punto_id, capturada_en, modo_guia, estado, objeto, revisada_en, origen, propuesta_id)
    values ('00000000-0000-4000-8000-000000000621', now(), 'sin_silueta', 'revisada',
      'revisadas/pc-1.webp', now(), 'propuesta', '00000000-0000-4000-8000-000000000631')$$,
  '42501', null, 'FR-006: lectura no inserta la foto de una propuesta');
reset role;

select set_config('request.jwt.claims', '{"sub":"pc-moderacion","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$insert into public.capturas (punto_id, capturada_en, modo_guia, estado, objeto, revisada_en, origen, propuesta_id)
    values ('00000000-0000-4000-8000-000000000621', now(), 'sin_silueta', 'revisada',
      'revisadas/pc-1.webp', now(), 'propuesta', '00000000-0000-4000-8000-000000000631')$$,
  'D-59: moderación inserta la foto revisada de una propuesta');
select throws_ok(
  $$insert into public.capturas (punto_id, capturada_en, modo_guia, estado, objeto, revisada_en, id_anonimo_dia)
    values ('00000000-0000-4000-8000-000000000621', now(), 'completa', 'revisada',
      'revisadas/pc-2.webp', now(), repeat('a', 43))$$,
  '42501', null, 'D-59: moderación no inserta capturas de vecinos');
reset role;

select lives_ok(
  $$insert into public.auditoria (municipalidad_id, accion, elemento_tipo, elemento_id, anonimizar_en)
    values ('00000000-0000-4000-8000-000000000601', 'propuesta.rechazada', 'propuesta', 'x', now()),
           ('00000000-0000-4000-8000-000000000601', 'punto.desactivado', 'punto', 'y', now())$$,
  'FR-015: la auditoría acepta propuesta y punto');

select is((select area_revisar from public.propuestas_punto where id = '00000000-0000-4000-8000-000000000631'),
  false, 'D-68: sin cambio de área, la propuesta no queda marcada');
update public.obras set area = '{"type":"Polygon","coordinates":[[[-77.05,-12.07],[-77.04,-12.07],[-77.04,-12.06],[-77.05,-12.06],[-77.05,-12.07]]]}'::jsonb
 where id = '00000000-0000-4000-8000-000000000611';
select is((select area_revisar from public.propuestas_punto where id = '00000000-0000-4000-8000-000000000631'),
  true, 'FR-024: al cambiar el área, la propuesta en revisión queda marcada');

select * from finish();
rollback;

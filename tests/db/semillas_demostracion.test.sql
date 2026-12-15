-- T023: semillas de demostración (001/quickstart.md; D-16; principio X). Una municipalidad de
-- demostración con una obra y tres puntos: uno con foto de referencia (la recibe con T043), uno
-- sin foto (FR-010) y uno inactivo.
begin;
select plan(7);

select is(
  (select count(*)::int from public.municipalidades where es_demostracion), 1,
  'hay una municipalidad de demostración');
select is(
  (select count(*)::int from public.obras o
     join public.municipalidades m on m.id = o.municipalidad_id
    where m.es_demostracion and o.estado = 'activa'), 1,
  'la demostración tiene una obra activa');
select is(
  (select count(*)::int from public.puntos_foto p
     join public.obras o on o.id = p.obra_id
     join public.municipalidades m on m.id = o.municipalidad_id
    where m.es_demostracion), 3,
  'la obra de demostración tiene tres puntos');
select is(
  (select count(*)::int from public.puntos_foto p
     join public.obras o on o.id = p.obra_id
     join public.municipalidades m on m.id = o.municipalidad_id
    where m.es_demostracion and p.estado = 'inactivo'), 1,
  'uno de los puntos de demostración está inactivo');
select is(
  (select array_agg(radio_m order by codigo) from public.puntos_foto p
     join public.obras o on o.id = p.obra_id
     join public.municipalidades m on m.id = o.municipalidad_id
    where m.es_demostracion),
  (select array_agg((valor #>> '{}')::smallint) from public.parametros_defecto,
          generate_series(1, 3) where clave = 'captura.radio_validacion_m'),
  'los puntos de demostración usan el radio por defecto del catálogo');

select is(
  (select silueta_objeto from public.v_puntos_publicos where codigo = 'K7MPQ2RX'),
  'reducidas/d0000000-0000-4000-8000-000000000031-silueta.webp',
  'K7MPQ2RX tiene foto de referencia y silueta');

set local role anon;
select is(
  (select count(*)::int from public.v_puntos_publicos v where v.obra_nombre like '%demostración%'),
  3, 'anon ve los tres puntos de demostración en la vista pública');
reset role;

select * from finish();
rollback;

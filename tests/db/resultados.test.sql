-- T023: resultados públicos (FR-010, FR-022, FR-023, SC-005; research.md D-45).
-- Con 9 opiniones las cifras son nulas y pocas_opiniones es verdadero; con 10 hay cifras y base.
-- Las de hace 5 semanas no cuentan. La obra suma sus puntos aunque ninguno llegue a 10.
-- Cada semana con menos de 10 sale sin cifra. Las opiniones separada no cuentan.
-- Lectura para anon, sin SECURITY DEFINER. Los números salen de parametro_vigente.
begin;
select plan(30);

select has_view('public', 'v_resultado_punto', 'existe v_resultado_punto');
select has_view('public', 'v_resultado_obra', 'existe v_resultado_obra');
select has_view('public', 'v_tendencia_semanal', 'existe v_tendencia_semanal');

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
     where table_schema = 'public'
       and table_name in ('v_resultado_punto', 'v_resultado_obra', 'v_tendencia_semanal')
       and column_name in ('comentario', 'id_anonimo_semana', 'comentario_tuvo_ocultamiento')
  ),
  'FR-009: las vistas de resultados no exponen comentario ni identificador');

select table_privs_are('public', 'v_resultado_punto', 'anon', ARRAY[]::text[],
  'anon no lee v_resultado_punto: la vista respeta opiniones y el servidor usa service_role');
select table_privs_are('public', 'v_resultado_obra', 'anon', ARRAY[]::text[],
  'anon no lee v_resultado_obra: la vista respeta opiniones y el servidor usa service_role');
select table_privs_are('public', 'v_tendencia_semanal', 'anon', ARRAY[]::text[],
  'anon no lee v_tendencia_semanal: la vista respeta opiniones y el servidor usa service_role');
select table_privs_are('public', 'v_resultado_punto', 'service_role', ARRAY['SELECT'],
  'service_role lee v_resultado_punto');
select ok(
  (select 'security_invoker=true' = any(reloptions) from pg_class
    where oid = 'public.v_resultado_punto'::regclass),
  'v_resultado_punto usa security_invoker');
select ok(
  (select 'security_invoker=true' = any(reloptions) from pg_class
    where oid = 'public.v_resultado_obra'::regclass),
  'v_resultado_obra usa security_invoker');
select ok(
  (select 'security_invoker=true' = any(reloptions) from pg_class
    where oid = 'public.v_tendencia_semanal'::regclass),
  'v_tendencia_semanal usa security_invoker');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000000d1', 'Municipalidad de prueba de resultados');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000d1',
   '7654321', 'Obra de prueba de resultados', 'activa');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values
  ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000d2',
   'RSNA2345', 'Punto A de resultados', -12.1, -77.03, 25, 45, 0, 'activo'),
  ('00000000-0000-4000-8000-0000000000d4', '00000000-0000-4000-8000-0000000000d2',
   'RSNB2345', 'Punto B de resultados', -12.11, -77.03, 25, 45, 0, 'activo'),
  ('00000000-0000-4000-8000-0000000000d5', '00000000-0000-4000-8000-0000000000d2',
   'RSNC2345', 'Punto C de resultados', -12.12, -77.03, 25, 45, 0, 'activo');

-- Semana actual y ventana, calculadas en America/Lima. Nada de literales de comportamiento.
create temporary table semana_prueba as
select date_trunc('week', timezone('America/Lima', now()))::date as lunes,
       (public.parametro_vigente('opinion.ventana_semanas') #>> '{}')::int as ventana,
       (public.parametro_vigente('opinion.minimo_publicar') #>> '{}')::int as minimo;
grant select on semana_prueba to anon, authenticated, service_role;

set local role service_role;

-- Punto A: 9 opiniones válidas en la semana actual.
insert into public.opiniones
  (punto_id, obra_id, semana, calificacion, temas, comentario_tuvo_ocultamiento,
   id_anonimo_semana, estado)
select '00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000d2',
       s.lunes, 4, '{}', false,
       'res-a-' || lpad(g::text, 24, '0'), 'valida'
  from semana_prueba s, generate_series(1, 9) g;

select is(
  (select base from public.v_resultado_punto
    where punto_id = '00000000-0000-4000-8000-0000000000d3'),
  9, 'FR-010: con 9 opiniones la base es 9');
select ok(
  (select pocas_opiniones from public.v_resultado_punto
    where punto_id = '00000000-0000-4000-8000-0000000000d3'),
  'FR-010 SC-005: con 9 opiniones pocas_opiniones es verdadero');
select ok(
  (select promedio is null and distribucion is null and temas_top is null
     from public.v_resultado_punto
    where punto_id = '00000000-0000-4000-8000-0000000000d3'),
  'FR-010 SC-005: con 9 opiniones las cifras son nulas');

-- Décima opinión válida: ya hay cifras.
insert into public.opiniones
  (punto_id, obra_id, semana, calificacion, temas, comentario_tuvo_ocultamiento,
   id_anonimo_semana, estado)
select '00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000d2',
       s.lunes, 2, '{}', false, 'res-a-decima-000000000000000001', 'valida'
  from semana_prueba s;

select is(
  (select base from public.v_resultado_punto
    where punto_id = '00000000-0000-4000-8000-0000000000d3'),
  10, 'FR-010: con 10 opiniones la base es 10');
select ok(
  not (select pocas_opiniones from public.v_resultado_punto
        where punto_id = '00000000-0000-4000-8000-0000000000d3'),
  'FR-010: con 10 opiniones pocas_opiniones es falso');
select ok(
  (select promedio is not null and distribucion is not null and temas_top is not null
     from public.v_resultado_punto
    where punto_id = '00000000-0000-4000-8000-0000000000d3'),
  'FR-010: con 10 opiniones hay promedio, distribución y temas');

-- Opiniones de hace 5 semanas: fuera de la ventana de 4.
insert into public.opiniones
  (punto_id, obra_id, semana, calificacion, temas, comentario_tuvo_ocultamiento,
   id_anonimo_semana, estado)
select '00000000-0000-4000-8000-0000000000d4', '00000000-0000-4000-8000-0000000000d2',
       (s.lunes - 35), 5, '{}', false,
       'res-b-vieja-' || lpad(g::text, 20, '0'), 'valida'
  from semana_prueba s, generate_series(1, 25) g;
insert into public.opiniones
  (punto_id, obra_id, semana, calificacion, temas, comentario_tuvo_ocultamiento,
   id_anonimo_semana, estado)
select '00000000-0000-4000-8000-0000000000d4', '00000000-0000-4000-8000-0000000000d2',
       s.lunes, 3, '{}', false,
       'res-b-nueva-' || lpad(g::text, 20, '0'), 'valida'
  from semana_prueba s, generate_series(1, 4) g;

select is(
  (select base from public.v_resultado_punto
    where punto_id = '00000000-0000-4000-8000-0000000000d4'),
  4, 'FR-010: las opiniones de hace 5 semanas no cuentan');
select ok(
  (select pocas_opiniones and promedio is null from public.v_resultado_punto
    where punto_id = '00000000-0000-4000-8000-0000000000d4'),
  'FR-010: con 4 opiniones recientes el punto sigue en pocas opiniones');

-- Opiniones separada no entran al resultado.
insert into public.opiniones
  (punto_id, obra_id, semana, calificacion, temas, comentario_tuvo_ocultamiento,
   id_anonimo_semana, estado)
select '00000000-0000-4000-8000-0000000000d4', '00000000-0000-4000-8000-0000000000d2',
       s.lunes, 1, '{}', false,
       'res-b-sep-' || lpad(g::text, 22, '0'), 'separada'
  from semana_prueba s, generate_series(1, 8) g;

select is(
  (select base from public.v_resultado_punto
    where punto_id = '00000000-0000-4000-8000-0000000000d4'),
  4, 'FR-010: las opiniones separada no cuentan');

-- Obra: punto A tiene 10; B tiene 4 recientes; C tiene 4. La obra suma 18.
insert into public.opiniones
  (punto_id, obra_id, semana, calificacion, temas, comentario_tuvo_ocultamiento,
   id_anonimo_semana, estado)
select '00000000-0000-4000-8000-0000000000d5', '00000000-0000-4000-8000-0000000000d2',
       s.lunes, 5, '{}', false,
       'res-c-' || lpad(g::text, 26, '0'), 'valida'
  from semana_prueba s, generate_series(1, 4) g;

select ok(
  (select pocas_opiniones from public.v_resultado_punto
    where punto_id = '00000000-0000-4000-8000-0000000000d5'),
  'FR-022: un punto con 4 opiniones no publica cifras');
select is(
  (select base from public.v_resultado_obra
    where obra_id = '00000000-0000-4000-8000-0000000000d2'),
  18, 'FR-022: la obra suma las opiniones válidas de todos sus puntos');
select ok(
  not (select pocas_opiniones from public.v_resultado_obra
        where obra_id = '00000000-0000-4000-8000-0000000000d2')
  and (select promedio is not null from public.v_resultado_obra
        where obra_id = '00000000-0000-4000-8000-0000000000d2'),
  'FR-022: la obra publica si la suma llega al mínimo aunque ningún punto extra lo alcance solo');

-- Tendencia: la semana actual del punto B tiene 4, sin cifra. El punto A, con 10, sí.
select ok(
  (select pocas_opiniones and promedio is null
     from public.v_tendencia_semanal t, semana_prueba s
    where t.punto_id = '00000000-0000-4000-8000-0000000000d4'
      and t.semana = s.lunes),
  'FR-023: una semana con menos de 10 opiniones sale sin cifra');
select ok(
  (select not pocas_opiniones and promedio is not null
     from public.v_tendencia_semanal t, semana_prueba s
    where t.punto_id = '00000000-0000-4000-8000-0000000000d3'
      and t.semana = s.lunes),
  'FR-023: una semana con 10 o más opiniones muestra la cifra');
select ok(
  (select not pocas_opiniones and promedio is not null
     from public.v_tendencia_semanal t, semana_prueba s
    where t.obra_id = '00000000-0000-4000-8000-0000000000d2'
      and t.punto_id is null
      and t.semana = s.lunes),
  'FR-023: la tendencia de la obra sigue la misma regla de mínimo');

reset role;

set local role anon;
select throws_ok(
  $$select base from public.v_resultado_punto
    where punto_id = '00000000-0000-4000-8000-0000000000d3'$$,
  '42501', null, 'SC-005: anon no lee la vista ni las opiniones');
select throws_ok(
  $$select comentario from public.opiniones$$,
  '42501', null, 'SC-005: anon no lee la tabla de opiniones');
reset role;

set local role service_role;
select ok(
  (select count(*)::int from public.v_resultado_punto
    where punto_id = '00000000-0000-4000-8000-0000000000d3') = 1,
  'SC-005: service_role lee el resultado agregado del punto');
reset role;

select * from finish();
rollback;

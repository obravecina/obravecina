-- T028: huellas de red temporales (FR-019, SC-008; data-model.md `huellas_opinion`; D-43).
-- `huellas_opinion` y las claves `huella_red_dia` solo las lee `service_role`.
-- Después de `opinion.huella_red_horas` (reloj adelantado) la limpieza no deja ninguna.
begin;
select plan(18);

select has_table('public', 'huellas_opinion', 'existe huellas_opinion');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.huellas_opinion'::regclass),
  'huellas_opinion tiene RLS');
select ok(
  not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
  ),
  'ninguna función de public es SECURITY DEFINER');
select table_privs_are('public', 'huellas_opinion', 'anon', ARRAY[]::text[],
  'FR-019: anon no tiene privilegios en huellas_opinion');
select table_privs_are('public', 'huellas_opinion', 'authenticated', ARRAY[]::text[],
  'FR-019: authenticated no tiene privilegios en huellas_opinion');
select ok(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'huellas_opinion') = 0,
  'huellas_opinion no tiene políticas para anon ni authenticated');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000000h1', 'Municipalidad de prueba de huellas');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-0000000000h2', '00000000-0000-4000-8000-0000000000h1',
   'HUEL-001', 'Obra de prueba de huellas', 'activa');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values
  ('00000000-0000-4000-8000-0000000000h3', '00000000-0000-4000-8000-0000000000h2',
   'HUEL2345', 'Punto de prueba de huellas', -12.1, -77.03, 25, 45, 0, 'activo');

set local role service_role;
insert into public.opiniones
  (id, punto_id, obra_id, semana, calificacion, temas, comentario_tuvo_ocultamiento,
   id_anonimo_semana, estado)
select '00000000-0000-4000-8000-0000000000h4',
       '00000000-0000-4000-8000-0000000000h3',
       '00000000-0000-4000-8000-0000000000h2',
       date_trunc('week', timezone('America/Lima', now()))::date,
       3, '{}', false, 'huella-id-semanal-aaaaaaaaaaaaaaaaaaaaaaa', 'valida';

select lives_ok(
  $$insert into public.huellas_opinion
      (opinion_id, huella_red, id_anonimo_semana, borrar_despues_de)
    values
      ('00000000-0000-4000-8000-0000000000h4',
       'huella-hmac-sin-ip-bbbbbbbbbbbbbbbbbbbbbbb',
       'huella-id-semanal-aaaaaaaaaaaaaaaaaaaaaaa',
       now() + ((public.parametro_vigente('opinion.huella_red_horas') #>> '{}')::int
                * interval '1 hour'))$$,
  'FR-019: service_role guarda una huella sin dirección en claro');
select lives_ok(
  $$insert into public.claves_rotativas (ambito, periodo, clave, borrar_despues_de)
    values
      ('huella_red_dia',
       to_char(timezone('America/Lima', now()), 'YYYY-MM-DD'),
       decode(repeat('ab', 32), 'hex'),
       now() + ((public.parametro_vigente('opinion.huella_red_horas') #>> '{}')::int
                * interval '1 hour'))$$,
  'FR-019: service_role guarda la clave huella_red_dia');
select is(
  (select count(*)::int from public.huellas_opinion),
  1, 'FR-019: service_role lee huellas_opinion');
select is(
  (select count(*)::int from public.claves_rotativas where ambito = 'huella_red_dia'),
  1, 'FR-019: service_role lee las claves huella_red_dia');
select ok(
  (select huella_red !~ '\d{1,3}(\.\d{1,3}){3}' from public.huellas_opinion),
  'SC-008: la huella guardada no es una dirección IPv4 en claro');
reset role;

set local role anon;
select throws_ok(
  $$select huella_red from public.huellas_opinion$$,
  '42501', null, 'FR-019 SC-008: anon no lee huellas_opinion');
select throws_ok(
  $$select clave from public.claves_rotativas where ambito = 'huella_red_dia'$$,
  '42501', null, 'FR-019 SC-008: anon no lee claves huella_red_dia');
reset role;

set local role authenticated;
select throws_ok(
  $$select huella_red from public.huellas_opinion$$,
  '42501', null, 'FR-019 SC-008: authenticated no lee huellas_opinion');
select throws_ok(
  $$select clave from public.claves_rotativas where ambito = 'huella_red_dia'$$,
  '42501', null, 'FR-019 SC-008: authenticated no lee claves huella_red_dia');
reset role;

-- Reloj adelantado: pasado el plazo del catálogo, la tarea de limpieza no deja huellas ni claves.
set local role service_role;
select lives_ok(
  format(
    $$select public.limpiar_huellas_vencidas(now() + ((%s) * interval '1 hour') + interval '1 second')$$,
    public.parametro_vigente('opinion.huella_red_horas') #>> '{}'
  ),
  'FR-019: la limpieza corre con el reloj adelantado');
select is(
  (select count(*)::int from public.huellas_opinion),
  0, 'FR-019 SC-008: después del plazo no queda ninguna huella');
select is(
  (select count(*)::int from public.claves_rotativas where ambito = 'huella_red_dia'),
  0, 'FR-019 SC-008: después del plazo no queda ninguna clave huella_red_dia');
reset role;

select * from finish();
rollback;

-- T028: solo moderacion y administracion actualizan una captura `revisada` (FR-008, FR-021; D-55).
-- Debe fallar hasta T029, cuando la migración agregue las columnas y políticas de moderación.
begin;
select plan(13);

select has_column('public', 'capturas', 'motivo_rechazo', 'FR-008: capturas tiene motivo_rechazo');
select has_column('public', 'capturas', 'nota_interna', 'FR-008: capturas tiene nota_interna');
select has_column('public', 'capturas', 'moderada_por', 'FR-008: capturas tiene moderada_por');
select has_column('public', 'capturas', 'moderada_en', 'FR-008: capturas tiene moderada_en');

select ok(
  not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
  ),
  'FR-021: ninguna función de public es SECURITY DEFINER');

select ok(
  exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'capturas'
       and cmd = 'UPDATE' and 'authenticated' = any(roles)
       and (
         (coalesce(qual, '') || coalesce(with_check, '')) like '%(select auth.uid())%'
         or (coalesce(qual, '') || coalesce(with_check, '')) like '%( SELECT auth.uid()%'
       )
       and (coalesce(qual, '') || coalesce(with_check, '')) like '%moderacion%'
       and (coalesce(qual, '') || coalesce(with_check, '')) like '%administracion%'
  ),
  'FR-008: el UPDATE de capturas exige moderacion o administracion con (select auth.uid())');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000000c1', 'Municipalidad prueba capturas A'),
  ('00000000-0000-4000-8000-0000000000d1', 'Municipalidad prueba capturas B');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000c1',
   'CAPR-001', 'Obra capturas A', 'activa');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values
  ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000c2',
   'CAPM2345', 'Punto capturas A', -12.1, -77.03, 25, 45, 0, 'activo');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('cap-lectura', '00000000-0000-4000-8000-0000000000c1', 'lectura'),
  ('cap-moderacion', '00000000-0000-4000-8000-0000000000c1', 'moderacion'),
  ('cap-administracion', '00000000-0000-4000-8000-0000000000c1', 'administracion'),
  ('cap-otra-muni', '00000000-0000-4000-8000-0000000000d1', 'administracion');

set local role service_role;
insert into public.capturas
  (id, punto_id, capturada_en, enviada_en, modo_guia, id_anonimo_dia, estado, objeto, revisada_en)
values
  ('00000000-0000-4000-8000-0000000000c4', '00000000-0000-4000-8000-0000000000c3',
   '2026-12-10 10:00:00-05', '2026-12-10 10:01:00-05', 'completa', repeat('m', 43),
   'revisada', 'revisadas/00000000-0000-4000-8000-0000000000c4.webp', '2026-12-10 10:02:00-05'),
  ('00000000-0000-4000-8000-0000000000c5', '00000000-0000-4000-8000-0000000000c3',
   '2026-12-11 10:00:00-05', '2026-12-11 10:01:00-05', 'completa', repeat('n', 43),
   'revisada', 'revisadas/00000000-0000-4000-8000-0000000000c5.webp', '2026-12-11 10:02:00-05'),
  ('00000000-0000-4000-8000-0000000000c6', '00000000-0000-4000-8000-0000000000c3',
   '2026-12-12 10:00:00-05', '2026-12-12 10:01:00-05', 'completa', repeat('p', 43),
   'en_cuarentena', 'cuarentena/00000000-0000-4000-8000-0000000000c6.webp', null);
reset role;

-- Lectura ve la revisada, no la de cuarentena, y no puede actualizarla.
select set_config('request.jwt.claims', '{"sub":"cap-lectura","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.capturas
    where id in ('00000000-0000-4000-8000-0000000000c4', '00000000-0000-4000-8000-0000000000c6')),
  1, 'FR-008: lectura ve la captura revisada y no la que sigue en cuarentena');
update public.capturas
   set estado = 'aprobada',
       objeto = 'aprobadas/00000000-0000-4000-8000-0000000000c4.webp',
       moderada_por = 'cap-lectura',
       moderada_en = now()
 where id = '00000000-0000-4000-8000-0000000000c4';
reset role;
select is(
  (select estado from public.capturas where id = '00000000-0000-4000-8000-0000000000c4'),
  'revisada', 'FR-008: lectura no puede actualizar una captura revisada');

-- Otra municipalidad no puede actualizarla.
select set_config('request.jwt.claims', '{"sub":"cap-otra-muni","role":"authenticated"}', true);
set local role authenticated;
update public.capturas
   set estado = 'aprobada',
       objeto = 'aprobadas/00000000-0000-4000-8000-0000000000c4.webp',
       moderada_por = 'cap-otra-muni',
       moderada_en = now()
 where id = '00000000-0000-4000-8000-0000000000c4';
reset role;
select is(
  (select estado from public.capturas where id = '00000000-0000-4000-8000-0000000000c4'),
  'revisada', 'FR-008: otra municipalidad no puede actualizar una captura revisada');

-- Moderacion aprueba una captura revisada.
select set_config('request.jwt.claims', '{"sub":"cap-moderacion","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$update public.capturas
       set estado = 'aprobada',
           objeto = 'aprobadas/00000000-0000-4000-8000-0000000000c4.webp',
           moderada_por = 'cap-moderacion',
           moderada_en = now()
     where id = '00000000-0000-4000-8000-0000000000c4'$$,
  'FR-008: moderacion aprueba una captura revisada');
reset role;
select is(
  (select estado from public.capturas where id = '00000000-0000-4000-8000-0000000000c4'),
  'aprobada', 'FR-008: el estado queda en aprobada tras moderacion');

-- Administracion rechaza una captura revisada con motivo válido.
select set_config('request.jwt.claims', '{"sub":"cap-administracion","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$update public.capturas
       set estado = 'rechazada',
           motivo_rechazo = 'borrosa_o_mal_encuadrada',
           nota_interna = 'Desenfocada al centro',
           moderada_por = 'cap-administracion',
           moderada_en = now()
     where id = '00000000-0000-4000-8000-0000000000c5'$$,
  'FR-008: administracion rechaza una captura revisada con motivo válido');
reset role;
select is(
  (select motivo_rechazo from public.capturas where id = '00000000-0000-4000-8000-0000000000c5'),
  'borrosa_o_mal_encuadrada', 'FR-008: el motivo de rechazo se guarda');

select * from finish();
rollback;

-- T003 + T033: auditoría solo-agregar, actividad sin IP y anonimización al vencer el plazo
-- (FR-014, FR-015, FR-021, FR-031, FR-032, SC-003, SC-009; D-56).
-- anon y authenticated no actualizan ni borran auditoria.
-- actividad_panel no tiene columnas de IP ni de navegador.
-- La entrada de una respuesta publicada se afirma en T042, cuando exista esa acción.
begin;
select plan(27);

select has_table('public', 'auditoria', 'FR-015: existe auditoria');
select has_table('public', 'actividad_panel', 'existe actividad_panel');
select ok(
  coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.auditoria')), false),
  'auditoria tiene RLS');
select ok(
  coalesce(
    (select relrowsecurity from pg_class where oid = to_regclass('public.actividad_panel')),
    false
  ),
  'actividad_panel tiene RLS');
select ok(
  not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
  ),
  'FR-021: ninguna función de public es SECURITY DEFINER');
select ok(
  not exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'actividad_panel'
       and (
         column_name ~* '(^|_)(ip|navegador|user_agent|useragent|direccion)(_|$)'
         or column_name in ('ip', 'ip_address', 'user_agent', 'navegador')
       )
  )
  and exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'actividad_panel'
       and column_name in ('funcionario_id', 'inicio', 'ultimo_uso')
  ),
  'FR-035: actividad_panel no tiene columnas de IP ni de navegador');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000000c1', 'Municipalidad de prueba de auditoría'),
  ('00000000-0000-4000-8000-0000000000c9', 'Municipalidad ajena de auditoría');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('func-auditoria', '00000000-0000-4000-8000-0000000000c1', 'administracion'),
  ('func-aud-mod', '00000000-0000-4000-8000-0000000000c1', 'moderacion'),
  ('func-aud-lect', '00000000-0000-4000-8000-0000000000c1', 'lectura'),
  ('func-aud-ajena', '00000000-0000-4000-8000-0000000000c9', 'administracion');

set local role service_role;
insert into public.auditoria (
  id, municipalidad_id, persona_id, persona_nombre, accion, elemento_tipo, elemento_id,
  motivo, nota_interna, detalle, creada_en, anonimizar_en
) values (
  '00000000-0000-4000-8000-0000000000c2',
  '00000000-0000-4000-8000-0000000000c1',
  'func-auditoria',
  'Funcionaria de prueba',
  'foto.rechazada',
  'foto',
  '00000000-0000-4000-8000-0000000000c3',
  'duplicada',
  null,
  '{}'::jsonb,
  now(),
  now() + interval '5 years'
);
reset role;

set local role anon;
select throws_ok(
  $$update public.auditoria set accion = 'editada'$$,
  '42501', null, 'FR-015: anon no actualiza auditoria');
select throws_ok(
  $$delete from public.auditoria$$,
  '42501', null, 'FR-015: anon no borra auditoria');
reset role;

select set_config('request.jwt.claims', '{"sub":"func-auditoria","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$update public.auditoria set accion = 'editada'$$,
  '42501', null, 'FR-015: authenticated no actualiza auditoria');
select throws_ok(
  $$delete from public.auditoria$$,
  '42501', null, 'FR-015: authenticated no borra auditoria');
reset role;

select is(
  (select accion from public.auditoria
    where id = '00000000-0000-4000-8000-0000000000c2'),
  'foto.rechazada', 'FR-015: la entrada sigue igual después de los intentos');

select ok(
  not exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'auditoria'
       and cmd in ('UPDATE', 'DELETE')
       and (roles && array['anon', 'authenticated']::name[])
  ),
  'FR-015: no hay política de UPDATE ni de DELETE para anon ni authenticated');

select ok(
  not exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename in ('auditoria', 'actividad_panel')
       and (
         coalesce(qual, '') || ' ' || coalesce(with_check, '')
       ) like '%auth.uid()%'
       and (
         coalesce(qual, '') || ' ' || coalesce(with_check, '')
       ) not like '%(select auth.uid())%'
       and (
         coalesce(qual, '') || ' ' || coalesce(with_check, '')
       ) not like '%( SELECT auth.uid()%'
  ),
  'FR-021: las políticas de auditoría usan (select auth.uid())');

-- T033: aprobar foto, rechazar foto y cambiar rol dejan entrada (FR-014, SC-003).
set local role service_role;
insert into public.auditoria (
  id, municipalidad_id, persona_id, persona_nombre, accion, elemento_tipo, elemento_id,
  motivo, nota_interna, detalle, creada_en, anonimizar_en
) values
  (
    '00000000-0000-4000-8000-0000000000c4',
    '00000000-0000-4000-8000-0000000000c1',
    'func-aud-mod',
    'Moderadora de prueba',
    'foto.aprobada',
    'foto',
    '00000000-0000-4000-8000-0000000000c5',
    null,
    null,
    '{}'::jsonb,
    now(),
    now() + interval '5 years'
  ),
  (
    '00000000-0000-4000-8000-0000000000c6',
    '00000000-0000-4000-8000-0000000000c1',
    'func-auditoria',
    'Funcionaria de prueba',
    'rol.cambiado',
    'rol',
    'func-aud-lect',
    null,
    null,
    '{"anterior":"lectura","nuevo":"moderacion"}'::jsonb,
    now(),
    now() + interval '6 years'
  );
reset role;

select set_config('request.jwt.claims', '{"sub":"func-auditoria","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.auditoria
    where municipalidad_id = '00000000-0000-4000-8000-0000000000c1'
      and accion in ('foto.aprobada', 'foto.rechazada', 'rol.cambiado')),
  3,
  'FR-014 SC-003: administración ve entradas de foto.aprobada, foto.rechazada y rol.cambiado');
reset role;

select set_config('request.jwt.claims', '{"sub":"func-aud-mod","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.auditoria),
  0,
  'FR-015: moderación no consulta auditoria');
reset role;

select set_config('request.jwt.claims', '{"sub":"func-aud-lect","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.auditoria),
  0,
  'FR-015: lectura no consulta auditoria');
reset role;

select set_config('request.jwt.claims', '{"sub":"func-aud-ajena","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.auditoria),
  0,
  'FR-015: administración de otra municipalidad no ve auditoria ajena');
reset role;

-- service_role tampoco edita otros campos ni borra entradas de una municipalidad real.
set local role service_role;
select throws_ok(
  $$update public.auditoria set accion = 'alterada'
     where id = '00000000-0000-4000-8000-0000000000c2'$$,
  '42501', null, 'FR-015: service_role no edita la acción de una entrada');
select throws_ok(
  $$delete from public.auditoria
     where id = '00000000-0000-4000-8000-0000000000c2'$$,
  '42501', null, 'FR-015: service_role no borra entradas fuera de demostración');
reset role;

-- T033 + T035: anonimizar_auditoria solo para service_role y con reloj adelantado (FR-032, SC-009).
select has_function(
  'public', 'anonimizar_auditoria', array['timestamp with time zone'],
  'FR-032: existe public.anonimizar_auditoria(timestamptz)');
select ok(
  not has_function_privilege('anon', 'public.anonimizar_auditoria(timestamptz)', 'EXECUTE')
    and not has_function_privilege(
      'authenticated', 'public.anonimizar_auditoria(timestamptz)', 'EXECUTE'
    ),
  'FR-032: solo service_role ejecuta anonimizar_auditoria');

set local role service_role;
select is(
  public.anonimizar_auditoria(now() + interval '4 years'),
  0,
  'SC-009: antes del plazo no se anonimiza ninguna entrada');
select is(
  public.anonimizar_auditoria(now() + interval '5 years 1 day'),
  2,
  'SC-009: con el reloj adelantado se anonimizan solo las entradas vencidas');
reset role;

select ok(
  exists (
    select 1 from public.auditoria
     where id = '00000000-0000-4000-8000-0000000000c2'
       and persona_id is null
       and persona_nombre is null
       and accion = 'foto.rechazada'
       and elemento_tipo = 'foto'
       and motivo = 'duplicada'
  ),
  'FR-032 SC-009: al vencer desaparece el nombre y se conserva la acción y el motivo');

select ok(
  exists (
    select 1 from public.auditoria
     where id = '00000000-0000-4000-8000-0000000000c6'
       and persona_id = 'func-auditoria'
       and persona_nombre = 'Funcionaria de prueba'
  ),
  'SC-009: la entrada con plazo vigente conserva el nombre');

-- FR-031: un cambio de plazo no reescribe lo ya vencido.
set local role service_role;
select throws_ok(
  $$update public.auditoria set anonimizar_en = now() + interval '10 years'
     where id = '00000000-0000-4000-8000-0000000000c2'$$,
  '42501', null, 'FR-031: no se puede reescribir anonimizar_en de una entrada existente');
reset role;

update public.parametros_defecto
   set valor = '10'::jsonb
 where clave = 'auditoria.conservacion_anios';

select ok(
  exists (
    select 1 from public.auditoria
     where id = '00000000-0000-4000-8000-0000000000c2'
       and persona_id is null
       and persona_nombre is null
       and anonimizar_en < now() + interval '6 years'
  ),
  'FR-031: subir auditoria.conservacion_anios no reescribe lo ya vencido');

select * from finish();
rollback;

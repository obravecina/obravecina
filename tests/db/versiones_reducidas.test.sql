-- 007 T006: versiones livianas de las fotos aprobadas (FR-018; D-95, D-96; principio III).
-- Solo `service_role` toca la tabla; `anon` y `authenticated` no tienen nada.
begin;
select plan(24);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000007101', 'Municipalidad reducidas');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000007102', '00000000-0000-4000-8000-000000007101',
   'RED-1', 'Obra reducidas', 'activa');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values
  ('00000000-0000-4000-8000-000000007103', '00000000-0000-4000-8000-000000007102',
   'RED2AAAA', 'Punto reducidas', -12.0, -77.0, 20, 90, 0, 'activo');

-- Una captura aprobada y otra en cuarentena (como superusuario: solo preparan datos).
insert into public.capturas
  (id, punto_id, capturada_en, modo_guia, id_anonimo_dia, estado, objeto) values
  ('00000000-0000-4000-8000-000000007111', '00000000-0000-4000-8000-000000007103',
   '2026-12-01 10:00:00-05', 'completa', repeat('a', 43), 'en_cuarentena', 'cuarentena/red-1'),
  ('00000000-0000-4000-8000-000000007112', '00000000-0000-4000-8000-000000007103',
   '2026-12-02 10:00:00-05', 'completa', repeat('b', 43), 'en_cuarentena', 'cuarentena/red-2');
update public.capturas set estado = 'aprobada', objeto = 'aprobadas/red-1.webp'
  where id = '00000000-0000-4000-8000-000000007111';

-- Estructura, RLS y grants.
select has_table('public', 'versiones_reducidas', 'existe versiones_reducidas');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.versiones_reducidas'::regclass),
  'versiones_reducidas tiene RLS');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'versiones_reducidas'
      and roles && array['anon', 'authenticated']::name[]),
  8, 'una política por operación y rol (anon y authenticated, 4 cada uno)');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'versiones_reducidas'
      and roles && array['anon', 'authenticated']::name[]
      and (coalesce(qual, '') !~ 'false' and coalesce(with_check, '') !~ 'false')),
  0, 'todas las políticas de anon y authenticated están prohibidas');
select ok(not has_table_privilege('anon', 'public.versiones_reducidas', 'select'),
  'anon no tiene select');
select ok(not has_table_privilege('authenticated', 'public.versiones_reducidas', 'select'),
  'authenticated no tiene select');
select ok(not has_table_privilege('anon', 'public.versiones_reducidas', 'insert'),
  'anon no tiene insert');
select ok(not has_table_privilege('authenticated', 'public.versiones_reducidas', 'insert,update,delete'),
  'authenticated no escribe');
select ok(has_table_privilege('service_role', 'public.versiones_reducidas', 'select,insert,delete'),
  'service_role lee, inserta y borra');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'validar_version_reducida' and p.prosecdef),
  0, 'validar_version_reducida no es SECURITY DEFINER');

-- service_role inserta; el disparador exige captura aprobada.
set local role service_role;
select lives_ok(
  $$insert into public.versiones_reducidas (captura_id, clave, anchos)
    values ('00000000-0000-4000-8000-000000007111', 'AAAAAAAAAAAAAAAAAAAAAA', '{480,1280}')$$,
  'service_role inserta una versión de una captura aprobada');
select throws_ok(
  $$insert into public.versiones_reducidas (captura_id, clave, anchos)
    values ('00000000-0000-4000-8000-000000007112', 'BBBBBBBBBBBBBBBBBBBBBB', '{480,1280}')$$,
  '23514', null, 'validar_version_reducida: la captura en cuarentena no se acepta');

-- La clave: 22 caracteres base64url.
select throws_ok(
  $$update public.versiones_reducidas set clave = 'corta' where clave = 'AAAAAAAAAAAAAAAAAAAAAA'$$,
  '42501', null, 'service_role no tiene update (solo select, insert y delete)');
reset role;
update public.capturas set estado = 'aprobada', objeto = 'aprobadas/red-2.webp'
  where id = '00000000-0000-4000-8000-000000007112';
set local role service_role;
select throws_ok(
  $$insert into public.versiones_reducidas (captura_id, clave, anchos)
    values ('00000000-0000-4000-8000-000000007112', 'corta', '{480,1280}')$$,
  '23514', null, 'la clave de menos de 22 caracteres se rechaza');
select throws_ok(
  $$insert into public.versiones_reducidas (captura_id, clave, anchos)
    values ('00000000-0000-4000-8000-000000007112', 'BBBBBBBBBBBBBBBBBBBBB/', '{480,1280}')$$,
  '23514', null, 'la clave con un carácter fuera de base64url se rechaza');
select throws_ok(
  $$insert into public.versiones_reducidas (captura_id, clave, anchos)
    values ('00000000-0000-4000-8000-000000007112', 'AAAAAAAAAAAAAAAAAAAAAA', '{480,1280}')$$,
  '23505', null, 'la clave repetida se rechaza');
select lives_ok(
  $$insert into public.versiones_reducidas (captura_id, clave, anchos)
    values ('00000000-0000-4000-8000-000000007112', 'B-_BBBBBBBBBBBBBBBBBBB', '{480,1280}')$$,
  'la clave con guion y guion bajo es válida');
select throws_ok(
  $$insert into public.versiones_reducidas (captura_id, clave, anchos)
    values ('00000000-0000-4000-8000-000000007111', 'CCCCCCCCCCCCCCCCCCCCCC', '{480}')$$,
  '23505', null, 'una captura tiene una sola fila (PK)');
select is(
  (select anchos from public.versiones_reducidas
    where captura_id = '00000000-0000-4000-8000-000000007111'),
  '{480,1280}'::smallint[], 'anchos guarda {480,1280}');
select isnt(
  (select creada_en from public.versiones_reducidas
    where captura_id = '00000000-0000-4000-8000-000000007111'),
  null::timestamptz, 'creada_en tiene valor por defecto');
reset role;

-- anon y authenticated: ni leen ni escriben.
set local role anon;
select throws_ok($$select * from public.versiones_reducidas$$, '42501', null,
  'anon no lee versiones_reducidas');
select throws_ok(
  $$insert into public.versiones_reducidas (captura_id, clave, anchos)
    values ('00000000-0000-4000-8000-000000007111', 'DDDDDDDDDDDDDDDDDDDDDD', '{480}')$$,
  '42501', null, 'anon no inserta');
reset role;
set local role authenticated;
select throws_ok($$select * from public.versiones_reducidas$$, '42501', null,
  'authenticated no lee versiones_reducidas');
reset role;

-- Al borrar la captura se borra su fila (cascada).
delete from public.capturas where id = '00000000-0000-4000-8000-000000007112';
select is(
  (select count(*)::int from public.versiones_reducidas
    where captura_id = '00000000-0000-4000-8000-000000007112'),
  0, 'se borra la fila al borrar su captura');

select * from finish();
rollback;

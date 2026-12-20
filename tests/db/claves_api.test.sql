-- 008 T012 (FR-008, FR-023, FR-025, SC-008; D-113 revisada): claves de cliente de la API. Donde la
-- spec dice `obravecina_api` se lee `anon` con el contexto de una clave (`obravecina.clave_hash` y
-- `obravecina.municipalidad_id`). Solo datos de demostración (claves `ovk_demo_…`).
begin;
select plan(45);

select has_table('public', 'claves_api', 'FR-023: existe claves_api');
select ok((select relrowsecurity from pg_class where oid = 'public.claves_api'::regclass),
  'claves_api tiene RLS');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000008101', 'Municipalidad claves A'),
  ('00000000-0000-4000-8000-000000008102', 'Municipalidad claves B');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('ca-admin', '00000000-0000-4000-8000-000000008101', 'administracion'),
  ('ca-moderacion', '00000000-0000-4000-8000-000000008101', 'moderacion'),
  ('ca-admin-b', '00000000-0000-4000-8000-000000008102', 'administracion');

-- Cuatro claves: A con obras, A solo webhooks, B con obras, y una de A ya revocada.
insert into public.claves_api
  (id, municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
values
  ('00000000-0000-4000-8000-000000008111', '00000000-0000-4000-8000-000000008101',
   'Sistema de obras A', 'ABCDEFGH', sha256(convert_to('ovk_demo_ABCDEFGH_a', 'UTF8')),
   array['obras:escribir'], 'ca-admin'),
  ('00000000-0000-4000-8000-000000008112', '00000000-0000-4000-8000-000000008101',
   'Solo avisos A', 'BCDEFGHJ', sha256(convert_to('ovk_demo_BCDEFGHJ_a', 'UTF8')),
   array['webhooks:suscribir'], 'ca-admin'),
  ('00000000-0000-4000-8000-000000008113', '00000000-0000-4000-8000-000000008102',
   'Sistema de obras B', 'CDEFGHJK', sha256(convert_to('ovk_demo_CDEFGHJK_b', 'UTF8')),
   array['obras:escribir', 'webhooks:suscribir'], 'ca-admin-b');
insert into public.claves_api
  (id, municipalidad_id, nombre, prefijo, hash, alcances, creada_por, estado, revocada_en)
values
  ('00000000-0000-4000-8000-000000008114', '00000000-0000-4000-8000-000000008101',
   'Clave vieja A', 'DEFGHJKL', sha256(convert_to('ovk_demo_DEFGHJKL_a', 'UTF8')),
   array['obras:escribir'], 'ca-admin', 'revocada', now());

-- Restricciones de data-model.md (como el rol que corre las pruebas).
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
  values ('00000000-0000-4000-8000-000000008101', '', 'EFGHJKLM', sha256('x1'), array['obras:escribir'], 'ca-admin')$$,
  '23514', null, 'FR-023: el nombre no puede estar vacío');
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
  values ('00000000-0000-4000-8000-000000008101', repeat('n', 81), 'EFGHJKLM', sha256('x2'), array['obras:escribir'], 'ca-admin')$$,
  '23514', null, 'FR-023: el nombre no pasa de 80 caracteres');
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
  values ('00000000-0000-4000-8000-000000008101', 'Corto', 'ABC', sha256('x3'), array['obras:escribir'], 'ca-admin')$$,
  '23514', null, 'FR-023: el prefijo son 8 caracteres base32');
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
  values ('00000000-0000-4000-8000-000000008101', 'Minúsculas', 'abcdefgh', sha256('x4'), array['obras:escribir'], 'ca-admin')$$,
  '23514', null, 'FR-023: el prefijo es base32 en mayúsculas');
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
  values ('00000000-0000-4000-8000-000000008101', 'Repetido', 'ABCDEFGH', sha256('x5'), array['obras:escribir'], 'ca-admin')$$,
  '23505', null, 'FR-023: el prefijo es único');
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
  values ('00000000-0000-4000-8000-000000008101', 'Hash corto', 'EFGHJKLM', '\x0102'::bytea, array['obras:escribir'], 'ca-admin')$$,
  '23514', null, 'FR-023: el hash son 32 bytes');
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
  values ('00000000-0000-4000-8000-000000008101', 'Hash repetido', 'EFGHJKLM', sha256(convert_to('ovk_demo_ABCDEFGH_a', 'UTF8')), array['obras:escribir'], 'ca-admin')$$,
  '23505', null, 'FR-023: el hash es único');
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
  values ('00000000-0000-4000-8000-000000008101', 'Sin alcance', 'EFGHJKLM', sha256('x6'), '{}', 'ca-admin')$$,
  '23514', null, 'FR-025: los alcances no pueden estar vacíos');
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
  values ('00000000-0000-4000-8000-000000008101', 'Alcance raro', 'EFGHJKLM', sha256('x7'), array['obras:borrar'], 'ca-admin')$$,
  '23514', null, 'FR-025: los alcances son un subconjunto de los dos conocidos');
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por, estado)
  values ('00000000-0000-4000-8000-000000008101', 'Estado raro', 'EFGHJKLM', sha256('x8'), array['obras:escribir'], 'ca-admin', 'pausada')$$,
  '23514', null, 'FR-023: el estado es activa o revocada');
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por, estado)
  values ('00000000-0000-4000-8000-000000008101', 'Revocada sin hora', 'EFGHJKLM', sha256('x9'), array['obras:escribir'], 'ca-admin', 'revocada')$$,
  '23514', null, 'FR-023: revocada exige revocada_en');
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por, revocada_en)
  values ('00000000-0000-4000-8000-000000008101', 'Activa con hora', 'EFGHJKLM', sha256('y1'), array['obras:escribir'], 'ca-admin', now())$$,
  '23514', null, 'FR-023: revocada_en solo aparece con una clave revocada');
select throws_ok($$update public.claves_api set estado = 'activa', revocada_en = null
  where id = '00000000-0000-4000-8000-000000008114'$$,
  '23514', null, 'FR-023: una clave revocada nunca vuelve a activa');

-- anon sin contexto: ninguna fila y ninguna columna privada (FR-008).
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select is((select count(*)::int from public.claves_api), 0,
  'FR-008: anon sin contexto de clave no ve ninguna clave');
select throws_ok($$select nombre from public.claves_api$$, '42501', null,
  'FR-008: anon no lee las columnas privadas de claves_api');
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
  values ('00000000-0000-4000-8000-000000008101', 'Intruso', 'EFGHJKLM', sha256('z1'), array['obras:escribir'], 'x')$$,
  '42501', null, 'FR-008: anon no crea claves');
select throws_ok($$update public.claves_api set estado = 'revocada'$$, '42501', null,
  'FR-008: anon no cambia claves');
select throws_ok($$delete from public.claves_api$$, '42501', null, 'FR-008: anon no borra claves');
select is(public.api_municipalidad(), null, 'FR-008: sin contexto, api_municipalidad() es null');

-- Con el contexto de una clave válida, anon ve solo esa fila y api_municipalidad() responde.
select set_config('obravecina.clave_hash',
  encode(sha256(convert_to('ovk_demo_ABCDEFGH_a', 'UTF8')), 'hex'), true);
select set_config('obravecina.municipalidad_id', '00000000-0000-4000-8000-000000008101', true);
select is((select count(*)::int from public.claves_api), 1,
  'D-113: con el contexto de una clave, anon ve solo la fila de esa clave');
select is(public.api_municipalidad(), '00000000-0000-4000-8000-000000008101'::uuid,
  'D-113: api_municipalidad() devuelve la municipalidad de una clave activa con obras:escribir');
-- Con un uid de Cognito la fila de la clave no se ve (aislamiento del tráfico de claves).
select set_config('request.jwt.claims', '{"sub":"ca-admin","role":"anon"}', true);
select is((select count(*)::int from public.claves_api), 0,
  'D-113: con auth.uid() presente anon no ve la clave');
select set_config('request.jwt.claims', '{"role":"anon"}', true);

-- Variantes que dejan a api_municipalidad() en null.
select set_config('obravecina.municipalidad_id', '00000000-0000-4000-8000-000000008102', true);
select is(public.api_municipalidad(), null,
  'D-113: con una municipalidad distinta de la de la clave devuelve null');
select set_config('obravecina.clave_hash',
  encode(sha256(convert_to('ovk_demo_DEFGHJKL_a', 'UTF8')), 'hex'), true);
select set_config('obravecina.municipalidad_id', '00000000-0000-4000-8000-000000008101', true);
select is(public.api_municipalidad(), null, 'FR-008: con una clave revocada devuelve null');
select set_config('obravecina.clave_hash',
  encode(sha256(convert_to('ovk_demo_BCDEFGHJ_a', 'UTF8')), 'hex'), true);
select is(public.api_municipalidad(), null,
  'FR-025: con una clave sin el alcance obras:escribir devuelve null');
select set_config('obravecina.clave_hash',
  encode(sha256(convert_to('ovk_demo_CDEFGHJK_b', 'UTF8')), 'hex'), true);
select set_config('obravecina.municipalidad_id', '00000000-0000-4000-8000-000000008102', true);
select is(public.api_municipalidad(), '00000000-0000-4000-8000-000000008102'::uuid,
  'D-113: la clave de B resuelve a B');
select set_config('obravecina.clave_hash', '', true);
select set_config('obravecina.municipalidad_id', '', true);
select is(public.api_municipalidad(), null, 'FR-008: el contexto vacío no resuelve nada');
reset role;

-- Las funciones de contexto son SECURITY INVOKER y solo las ejecutan anon y service_role.
select is((select prosecdef from pg_proc where oid = 'public.api_municipalidad()'::regprocedure),
  false, 'D-113: api_municipalidad() es SECURITY INVOKER');
select is((select provolatile from pg_proc where oid = 'public.api_municipalidad()'::regprocedure),
  's', 'D-113: api_municipalidad() es stable');
select is((select prosecdef from pg_proc where oid = 'public.api_clave_hash()'::regprocedure),
  false, 'D-113: api_clave_hash() es SECURITY INVOKER');
select is(has_function_privilege('authenticated', 'public.api_municipalidad()', 'execute'), false,
  'D-113: authenticated no ejecuta api_municipalidad()');

-- Administración de A: lee sin el hash, crea y revoca solo en la suya.
select set_config('request.jwt.claims', '{"sub":"ca-admin","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.claves_api), 3,
  'FR-023: administración ve las tres claves de su municipalidad y ninguna de otra');
select throws_ok($$select hash from public.claves_api$$, '42501', null,
  'FR-023: nadie lee la columna hash por la Data API');
select lives_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
  values ('00000000-0000-4000-8000-000000008101', 'Clave nueva', 'EFGHJKLM', sha256('n1'),
          array['obras:escribir', 'webhooks:suscribir'], 'ca-admin')$$,
  'FR-023: administración crea una clave de su municipalidad');
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
  values ('00000000-0000-4000-8000-000000008102', 'En B', 'FGHJKLMN', sha256('n2'),
          array['obras:escribir'], 'ca-admin')$$,
  '42501', null, 'FR-008: no crea claves en otra municipalidad');
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
  values ('00000000-0000-4000-8000-000000008101', 'A nombre de otra', 'GHJKLMNP', sha256('n3'),
          array['obras:escribir'], 'ca-admin-b')$$,
  '42501', null, 'FR-023: creada_por es quien la crea');
select lives_ok($$update public.claves_api set estado = 'revocada', revocada_en = now()
  where id = '00000000-0000-4000-8000-000000008111'$$,
  'FR-023: administración revoca una clave de su municipalidad');
with u as (update public.claves_api set estado = 'revocada', revocada_en = now()
  where id = '00000000-0000-4000-8000-000000008113' returning 1)
select is((select count(*)::int from u), 0, 'FR-008: no toca las claves de otra municipalidad');
select throws_ok($$update public.claves_api set nombre = 'Otro nombre'$$, '42501', null,
  'FR-023: solo cambian estado, revocada_en y reemplazada_por');
select throws_ok($$delete from public.claves_api$$, '42501', null,
  'FR-023: authenticated no borra claves');
reset role;

-- Moderación no administra claves.
select set_config('request.jwt.claims', '{"sub":"ca-moderacion","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.claves_api), 0,
  'FR-023: moderación no ve las claves');
select throws_ok($$insert into public.claves_api (municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
  values ('00000000-0000-4000-8000-000000008101', 'Intruso', 'HJKLMNPQ', sha256('n4'),
          array['obras:escribir'], 'ca-moderacion')$$,
  '42501', null, 'FR-023: moderación no crea claves');
reset role;

-- Solo service_role borra.
set local role service_role;
select lives_ok($$delete from public.claves_api where id = '00000000-0000-4000-8000-000000008114'$$,
  'FR-023: service_role sí puede borrar');
reset role;

select * from finish();
rollback;

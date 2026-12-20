-- 008 T017 (FR-016, FR-021; D-125): cargas de obras por CSV. Solo administración de la municipalidad.
begin;
select plan(18);

select has_table('public', 'cargas_csv', 'FR-016: existe cargas_csv');
select ok((select relrowsecurity from pg_class where oid = 'public.cargas_csv'::regclass),
  'cargas_csv tiene RLS');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000008601', 'Municipalidad CSV A'),
  ('00000000-0000-4000-8000-000000008602', 'Municipalidad CSV B');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('cs-admin', '00000000-0000-4000-8000-000000008601', 'administracion'),
  ('cs-moderacion', '00000000-0000-4000-8000-000000008601', 'moderacion'),
  ('cs-admin-b', '00000000-0000-4000-8000-000000008602', 'administracion');

-- Restricciones.
select throws_ok($$insert into public.cargas_csv (municipalidad_id, creada_por, nombre_archivo, contenido)
  values ('00000000-0000-4000-8000-000000008601', 'cs-admin', '', 'cui,nombre')$$,
  '23514', null, 'FR-016: el nombre del archivo no puede estar vacío');
select throws_ok($$insert into public.cargas_csv (municipalidad_id, creada_por, nombre_archivo, contenido)
  values ('00000000-0000-4000-8000-000000008601', 'cs-admin', repeat('a', 201), 'cui,nombre')$$,
  '23514', null, 'FR-016: el nombre del archivo no pasa de 200 caracteres');
select throws_ok($$insert into public.cargas_csv (municipalidad_id, creada_por, nombre_archivo, contenido, estado)
  values ('00000000-0000-4000-8000-000000008601', 'cs-admin', 'a.csv', 'x', 'perdida')$$,
  '23514', null, 'FR-016: el estado es procesando, terminada o fallida');
select throws_ok($$insert into public.cargas_csv (municipalidad_id, creada_por, nombre_archivo, contenido, rechazos)
  values ('00000000-0000-4000-8000-000000008601', 'cs-admin', 'a.csv', 'x', '{"fila":3}')$$,
  '23514', null, 'FR-016: los rechazos son un arreglo');
select throws_ok($$insert into public.cargas_csv (municipalidad_id, creada_por, nombre_archivo)
  values ('00000000-0000-4000-8000-000000008601', 'cs-admin', 'a.csv')$$,
  '23514', null, 'FR-016: mientras se procesa, el contenido está');
insert into public.cargas_csv (id, municipalidad_id, creada_por, nombre_archivo, contenido, filas_total)
  values ('00000000-0000-4000-8000-000000008611', '00000000-0000-4000-8000-000000008601', 'cs-admin',
          'obras.csv', 'cui,nombre', 2);
select lives_ok($$update public.cargas_csv set estado = 'terminada', contenido = null,
  filas_procesadas = 2, aceptadas = 2, terminada_en = now()
  where id = '00000000-0000-4000-8000-000000008611'$$,
  'D-125: el contenido puede quedar null al terminar');

-- RLS: administración de A ve y escribe lo suyo; moderación, otra municipalidad y anon, nada.
select set_config('request.jwt.claims', '{"sub":"cs-admin","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$insert into public.cargas_csv (id, municipalidad_id, creada_por, nombre_archivo, contenido, filas_total)
  values ('00000000-0000-4000-8000-000000008612', '00000000-0000-4000-8000-000000008601', 'cs-admin',
          'segunda.csv', 'cui,nombre', 5)$$, 'FR-016: administración crea una carga');
select throws_ok($$insert into public.cargas_csv (municipalidad_id, creada_por, nombre_archivo, contenido)
  values ('00000000-0000-4000-8000-000000008602', 'cs-admin', 'ajena.csv', 'x')$$,
  '42501', null, 'FR-008: no crea cargas en otra municipalidad');
select throws_ok($$insert into public.cargas_csv (municipalidad_id, creada_por, nombre_archivo, contenido)
  values ('00000000-0000-4000-8000-000000008601', 'cs-admin-b', 'suplantada.csv', 'x')$$,
  '42501', null, 'FR-016: creada_por es quien sube el archivo');
select lives_ok($$update public.cargas_csv set filas_procesadas = 3, aceptadas = 2, sin_cambios = 1,
  rechazos = '[{"fila":4,"codigo":"cui_invalido"}]'::jsonb
  where id = '00000000-0000-4000-8000-000000008612'$$, 'FR-016: administración avanza el tramo');
select is((select count(*)::int from public.cargas_csv), 2, 'FR-016: ve las cargas de su municipalidad');
select throws_ok($$delete from public.cargas_csv$$, '42501', null, 'FR-021: delete prohibido');
reset role;

select set_config('request.jwt.claims', '{"sub":"cs-admin-b","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.cargas_csv), 0, 'FR-008: otra municipalidad no las ve');
reset role;
select set_config('request.jwt.claims', '{"sub":"cs-moderacion","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.cargas_csv), 0, 'FR-016: moderación no las ve');
select throws_ok($$insert into public.cargas_csv (municipalidad_id, creada_por, nombre_archivo, contenido)
  values ('00000000-0000-4000-8000-000000008601', 'cs-moderacion', 'a.csv', 'x')$$,
  '42501', null, 'FR-016: moderación no sube archivos');
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$select count(*) from public.cargas_csv$$, '42501', null, 'FR-016: anon no lee cargas_csv');
reset role;

select * from finish();
rollback;

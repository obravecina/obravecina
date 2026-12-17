-- T012: detectores (002/data-model.md). Lectura pública, un vigente por nombre, RLS.
begin;
select plan(9);

select has_table('public', 'detectores', 'existe detectores');
select ok((select relrowsecurity from pg_class where oid = 'public.detectores'::regclass),
  'detectores tiene RLS');
select columns_are('public', 'detectores',
  ARRAY['nombre', 'version', 'sha256', 'estado', 'cobertura_medida', 'bajo_meta'],
  'detectores tiene las columnas de T012 y T042');
select table_privs_are('public', 'detectores', 'anon', ARRAY['SELECT'],
  'anon solo lee detectores');
select table_privs_are('public', 'detectores', 'authenticated', ARRAY['SELECT'],
  'authenticated solo lee detectores');

set local role anon;
select is((select count(*)::int from public.detectores where estado = 'vigente'), 2,
  'hay un detector vigente de caras y uno de placas');
select is((select sha256 from public.detectores where nombre = 'caras' and estado = 'vigente'),
  '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4',
  'la huella de caras coincide con el manifiesto');
select throws_ok(
  $$insert into public.detectores (nombre, version, sha256, estado)
    values ('placas', 'otra', repeat('a', 64), 'retirado')$$,
  '42501', null, 'anon no escribe detectores');

reset role;
set local role service_role;
select throws_ok(
  $$insert into public.detectores (nombre, version, sha256, estado)
    values ('caras', 'otra', repeat('b', 64), 'vigente')$$,
  '23505', null, 'no puede haber dos vigentes del mismo nombre');

select * from finish();
rollback;

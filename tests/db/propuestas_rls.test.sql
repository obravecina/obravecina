-- 005 T007: RLS de propuestas_punto, cupos_propuesta y valores_parametro (FR-006, FR-015, FR-026).
-- Debe fallar hasta T011 y T012. Solo datos de demostración.
begin;
select plan(16);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000000501', 'Municipalidad propuestas A'),
  ('00000000-0000-4000-8000-000000000502', 'Municipalidad propuestas B');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000000511', '00000000-0000-4000-8000-000000000501', 'PROP-A', 'Obra propuestas A', 'activa'),
  ('00000000-0000-4000-8000-000000000512', '00000000-0000-4000-8000-000000000502', 'PROP-B', 'Obra propuestas B', 'activa');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('pr-lectura', '00000000-0000-4000-8000-000000000501', 'lectura'),
  ('pr-moderacion', '00000000-0000-4000-8000-000000000501', 'moderacion'),
  ('pr-administracion', '00000000-0000-4000-8000-000000000501', 'administracion'),
  ('pr-otra', '00000000-0000-4000-8000-000000000502', 'administracion');

set local role service_role;
insert into public.propuestas_punto
  (id, obra_id, codigo_hash, estado, lat, lng, rumbo, rumbo_origen, capturada_en, foto_estado)
values
  ('00000000-0000-4000-8000-000000000521', '00000000-0000-4000-8000-000000000511', repeat('a', 43),
   'en_revision', -12.050000, -77.050000, 90, 'mapa', now(), 'revisada'),
  ('00000000-0000-4000-8000-000000000522', '00000000-0000-4000-8000-000000000511', repeat('b', 43),
   'en_revision', -12.051000, -77.051000, 90, 'mapa', now(), 'revisada'),
  ('00000000-0000-4000-8000-000000000523', '00000000-0000-4000-8000-000000000511', repeat('c', 43),
   'en_revision', -12.052000, -77.052000, 90, 'mapa', now(), 'revisada');
reset role;

select ok((select relrowsecurity from pg_class where oid = 'public.propuestas_punto'::regclass),
  'FR-015: propuestas_punto tiene RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.cupos_propuesta'::regclass),
  'FR-019: cupos_propuesta tiene RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.valores_parametro'::regclass),
  'FR-026: valores_parametro tiene RLS');
select ok(
  not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef),
  'FR-015: ninguna función de public es SECURITY DEFINER');

-- anon no lee ni escribe.
set local role anon;
-- 008 (D-113 revisada): anon ve `obra_id` y `estado` solo con el contexto de una clave (para marcar
-- `area_revisar`); sin él no ve filas, y nunca ve el resto de las columnas.
select is((select count(*)::int from public.propuestas_punto), 0,
  'FR-006: anon no lee propuestas_punto');
select throws_ok($$select codigo_hash from public.propuestas_punto$$, '42501', null,
  'FR-006: anon no lee las columnas privadas de propuestas_punto');
select throws_ok($$select count(*) from public.cupos_propuesta$$, '42501', null,
  'FR-006: anon no lee cupos_propuesta');
-- 009 D-138: anon lee el valor (lo necesita parametro_vigente), pero no quién ni cuándo lo cambió.
select throws_ok($$select cambiado_por from public.valores_parametro$$, '42501', null,
  'FR-026: anon no lee quién cambió valores_parametro (009 D-138)');
select throws_ok(
  $$insert into public.cupos_propuesta values (repeat('z', 43), '00000000-0000-4000-8000-000000000511', current_date)$$,
  '42501', null, 'FR-006: anon no escribe cupos_propuesta');
reset role;

-- Lectura solo hace SELECT.
select set_config('request.jwt.claims', '{"sub":"pr-lectura","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.propuestas_punto), 3,
  'FR-006: lectura ve las propuestas de su municipalidad');
update public.propuestas_punto set estado = 'rechazada', motivo_rechazo = 'otro',
  decidida_por = 'pr-lectura', decidida_en = now()
 where id = '00000000-0000-4000-8000-000000000521';
reset role;
select is((select estado from public.propuestas_punto where id = '00000000-0000-4000-8000-000000000521'),
  'en_revision', 'FR-006: lectura no decide');

-- Otra municipalidad no ve ni decide.
select set_config('request.jwt.claims', '{"sub":"pr-otra","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.propuestas_punto), 0,
  'FR-015: otra municipalidad no ve nada');
reset role;

-- Moderación decide desde en_revision, con su propio id.
select set_config('request.jwt.claims', '{"sub":"pr-moderacion","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$update public.propuestas_punto set estado = 'rechazada', motivo_rechazo = 'otro',
      decidida_por = 'pr-administracion', decidida_en = now()
    where id = '00000000-0000-4000-8000-000000000522'$$,
  '42501', null, 'FR-015: decidida_por debe ser quien decide');
select lives_ok(
  $$update public.propuestas_punto set estado = 'rechazada', motivo_rechazo = 'otro',
      decidida_por = 'pr-moderacion', decidida_en = now()
    where id = '00000000-0000-4000-8000-000000000522'$$,
  'FR-006: moderación rechaza una propuesta en revisión');
update public.propuestas_punto set estado = 'en_revision'
 where id = '00000000-0000-4000-8000-000000000522';
select is((select estado from public.propuestas_punto where id = '00000000-0000-4000-8000-000000000522'),
  'rechazada', 'FR-006: una decisión no se deshace');
reset role;

select set_config('request.jwt.claims', '{"sub":"pr-administracion","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$insert into public.propuestas_punto (obra_id, codigo_hash, rumbo_origen, capturada_en, lat, lng, rumbo)
     values ('00000000-0000-4000-8000-000000000511', repeat('q', 43), 'mapa', now(), -12.0, -77.0, 0)$$,
  '42501', null, 'FR-015: authenticated no inserta propuestas');
reset role;

select * from finish();
rollback;

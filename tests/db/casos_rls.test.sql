-- 006 T007: RLS de las tablas de casos (FR-028, FR-006, SC-009). Debe fallar hasta T026.
-- Solo datos de demostración.
begin;
select plan(23);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000000601', 'Municipalidad casos A'),
  ('00000000-0000-4000-8000-000000000602', 'Municipalidad casos B');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000000611', '00000000-0000-4000-8000-000000000601', 'CASO-A', 'Obra casos A', 'activa'),
  ('00000000-0000-4000-8000-000000000612', '00000000-0000-4000-8000-000000000602', 'CASO-B', 'Obra casos B', 'activa');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('cs-lectura', '00000000-0000-4000-8000-000000000601', 'lectura'),
  ('cs-moderacion', '00000000-0000-4000-8000-000000000601', 'moderacion'),
  ('cs-administracion', '00000000-0000-4000-8000-000000000601', 'administracion'),
  ('cs-otra', '00000000-0000-4000-8000-000000000602', 'administracion');

set local role service_role;
insert into public.casos (id, obra_id, codigo_hash, via, pregunta, idioma, marca, barrera, requiere_persona, estado) values
  ('00000000-0000-4000-8000-000000000621', '00000000-0000-4000-8000-000000000611', repeat('a', 43), 'consulta', '¿Cuándo termina?', 'es', null, null, false, 'abierto'),
  ('00000000-0000-4000-8000-000000000622', '00000000-0000-4000-8000-000000000611', repeat('b', 43), 'emergencia', 'Cable caído', 'es', 'peligro', 'boton', true, 'atencion_personal'),
  ('00000000-0000-4000-8000-000000000623', '00000000-0000-4000-8000-000000000611', repeat('c', 43), 'denuncia', 'Me pidieron coima', 'es', 'sensible', 'boton', true, 'atencion_personal'),
  ('00000000-0000-4000-8000-000000000624', '00000000-0000-4000-8000-000000000611', repeat('d', 43), 'consulta', 'Mi casa tiene grietas', 'es', 'sensible', 'lista', true, 'atencion_personal');
insert into public.respuestas_caso (id, caso_id, texto, idioma, origen, aprobada_por) values
  ('00000000-0000-4000-8000-000000000631', '00000000-0000-4000-8000-000000000621', 'Termina en marzo.', 'es', 'persona', 'cs-moderacion');
reset role;

-- Las 9 tablas tienen RLS.
select is(
  (select count(*)::int from pg_class
    where oid in ('public.casos'::regclass, 'public.respuestas_caso'::regclass,
      'public.borradores_caso'::regclass, 'public.preguntas_frecuentes'::regclass,
      'public.canales_oficiales'::regclass, 'public.palabras_clave'::regclass,
      'public.fichas_obra'::regclass, 'public.cupos_caso'::regclass,
      'public.consumo_ia'::regclass)
      and relrowsecurity),
  9, 'FR-028: las 9 tablas de 006 tienen RLS');
select ok(
  not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef),
  'FR-028: ninguna función de public es SECURITY DEFINER');

-- anon no lee ni escribe ninguna.
set local role anon;
select throws_ok($$select count(*) from public.casos$$, '42501', null, 'FR-006: anon no lee casos');
select throws_ok($$select count(*) from public.respuestas_caso$$, '42501', null, 'FR-006: anon no lee respuestas_caso');
select throws_ok($$select count(*) from public.borradores_caso$$, '42501', null, 'FR-006: anon no lee borradores_caso');
select throws_ok($$select count(*) from public.preguntas_frecuentes$$, '42501', null, 'FR-006: anon no lee preguntas_frecuentes');
select throws_ok($$select count(*) from public.canales_oficiales$$, '42501', null, 'FR-006: anon no lee canales_oficiales');
select throws_ok($$select count(*) from public.palabras_clave$$, '42501', null, 'FR-006: anon no lee palabras_clave');
-- 008 (D-113 revisada): la API de obras entra como anon con una clave; sin clave no ve ninguna fila.
select is((select count(*)::int from public.fichas_obra), 0, 'FR-006: anon sin clave no lee fichas_obra');
select throws_ok($$select count(*) from public.cupos_caso$$, '42501', null, 'FR-006: anon no lee cupos_caso');
select throws_ok($$select count(*) from public.consumo_ia$$, '42501', null, 'FR-006: anon no lee consumo_ia');
select throws_ok(
  $$insert into public.casos (obra_id, codigo_hash, via, pregunta, idioma) values
     ('00000000-0000-4000-8000-000000000611', repeat('z', 43), 'consulta', 'x', 'es')$$,
  '42501', null, 'FR-006: anon no escribe casos');
reset role;

-- Lectura solo hace SELECT y no ve sensibles ni sus respuestas.
select set_config('request.jwt.claims', '{"sub":"cs-lectura","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.casos), 1,
  'FR-028: lectura ve solo el caso que no es sensible');
select is((select count(*)::int from public.casos
            where via in ('emergencia', 'denuncia') or marca is not null), 0,
  'FR-028: lectura no ve emergencia, denuncia ni marcados');
select is((select count(*)::int from public.respuestas_caso), 1,
  'FR-028: lectura ve las respuestas de los casos que ve');
update public.casos set estado = 'archivado', motivo_archivo = 'spam'
 where id = '00000000-0000-4000-8000-000000000621';
reset role;
select is((select estado from public.casos where id = '00000000-0000-4000-8000-000000000621'),
  'abierto', 'FR-006: lectura no cambia el estado');

-- Moderación y administración ven todo lo de su municipalidad.
select set_config('request.jwt.claims', '{"sub":"cs-moderacion","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.casos), 4,
  'FR-028: moderación ve también los sensibles');
select lives_ok(
  $$insert into public.respuestas_caso (caso_id, texto, idioma, origen, aprobada_por)
     values ('00000000-0000-4000-8000-000000000621', 'Otra respuesta.', 'es', 'persona', 'cs-moderacion')$$,
  'FR-027: moderación inserta una respuesta');
reset role;

select set_config('request.jwt.claims', '{"sub":"cs-administracion","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.casos), 4, 'FR-028: administración ve todos los casos');
select lives_ok(
  $$insert into public.canales_oficiales (municipalidad_id, tipo, nombre_es, nombre_en, telefono, orden, activo)
     values ('00000000-0000-4000-8000-000000000601', 'general', 'Mesa de partes', 'Front desk', '1234567', 1, true)$$,
  'FR-028: administración inserta canales');
reset role;

-- Lectura no inserta respuestas.
select set_config('request.jwt.claims', '{"sub":"cs-lectura","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$insert into public.respuestas_caso (caso_id, texto, idioma, origen, aprobada_por)
     values ('00000000-0000-4000-8000-000000000621', 'x', 'es', 'persona', 'cs-lectura')$$,
  '42501', null, 'FR-027: lectura no inserta respuestas');
reset role;

-- Otra municipalidad no ve nada.
select set_config('request.jwt.claims', '{"sub":"cs-otra","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.casos), 0, 'SC-009: otra municipalidad no ve casos');
select is((select count(*)::int from public.respuestas_caso), 0, 'SC-009: otra municipalidad no ve respuestas');
reset role;

select * from finish();
rollback;

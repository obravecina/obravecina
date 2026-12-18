-- T043: respuestas «nos dijeron, hicimos» y cola de salida (004/data-model.md; FR-012, FR-016,
-- FR-021, FR-028, FR-036, SC-013; D-53). Debe fallar hasta que la migración
-- `*_panel_respuestas.sql` cree las tablas, las políticas y `publicar_respuesta`.
begin;
select plan(41);

select has_table('public', 'respuestas', 'FR-012: existe respuestas');
select has_table('public', 'eventos_salida', 'FR-036: existe eventos_salida');
select has_column('public', 'municipalidades', 'publicar_en_ingles',
  'FR-028: la municipalidad elige si publica también en inglés');

select ok(
  not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
  ),
  'FR-021: ninguna función de public es SECURITY DEFINER');

select has_function('public', 'publicar_respuesta',
  array['uuid', 'timestamp with time zone', 'text', 'uuid', 'text', 'jsonb'],
  'FR-036: existe publicar_respuesta, que publica y escribe el evento en una sola acción');

select ok(
  exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'respuestas'
       and cmd = 'UPDATE' and 'authenticated' = any(roles)
       and (coalesce(qual, '') || coalesce(with_check, '')) like '%roles_funcionario%'
       and (coalesce(qual, '') || coalesce(with_check, '')) like '%moderacion%'
       and (coalesce(qual, '') || coalesce(with_check, '')) like '%administracion%'
       and (
         (coalesce(qual, '') || coalesce(with_check, '')) like '%(select auth.uid())%'
         or (coalesce(qual, '') || coalesce(with_check, '')) like '%( SELECT auth.uid()%'
       )
  ),
  'FR-012: el UPDATE de respuestas exige moderacion o administracion con (select auth.uid())');

select ok(
  not has_function_privilege('anon', 'public.publicar_respuesta(uuid, timestamptz, text, uuid, text, jsonb)', 'EXECUTE'),
  'FR-021: anon no ejecuta publicar_respuesta');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000000e1', 'Municipalidad prueba respuestas A'),
  ('00000000-0000-4000-8000-0000000000e2', 'Municipalidad prueba respuestas B');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000e1',
   'RESP-001', 'Obra respuestas A', 'activa');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('resp-lectura', '00000000-0000-4000-8000-0000000000e1', 'lectura'),
  ('resp-moderacion', '00000000-0000-4000-8000-0000000000e1', 'moderacion'),
  ('resp-administracion', '00000000-0000-4000-8000-0000000000e1', 'administracion'),
  ('resp-otra-muni', '00000000-0000-4000-8000-0000000000e2', 'administracion');

-- Moderación guarda un borrador; lectura y otra municipalidad no (FR-012, FR-016, FR-018).
select set_config('request.jwt.claims', '{"sub":"resp-moderacion","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$insert into public.respuestas (id, obra_id, texto_es, creada_por) values
      ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000e3',
       'Nos dijeron que había polvo; ahora se riega.', 'resp-moderacion'),
      ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-0000000000e3',
       'Segundo borrador.', 'resp-moderacion')$$,
  'FR-012: moderación guarda un borrador');
select throws_ok(
  $$insert into public.respuestas (obra_id, texto_es, creada_por) values
      ('00000000-0000-4000-8000-0000000000e3', 'Suplantada', 'resp-administracion')$$,
  '42501', null, 'FR-012: no se guarda un borrador a nombre de otra persona');
select throws_ok(
  $$insert into public.respuestas (obra_id, texto_es, creada_por) values
      ('00000000-0000-4000-8000-0000000000e3', repeat('a', 1001), 'resp-moderacion')$$,
  '23514', null, 'FR-012: el texto no pasa de panel.respuesta_max_caracteres');
reset role;

select set_config('request.jwt.claims', '{"sub":"resp-lectura","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$insert into public.respuestas (obra_id, texto_es, creada_por) values
      ('00000000-0000-4000-8000-0000000000e3', 'No debería', 'resp-lectura')$$,
  '42501', null, 'FR-012 FR-018: lectura no guarda respuestas');
select is(
  (select count(*)::int from public.respuestas), 2,
  'FR-018: lectura ve las respuestas de su municipalidad (el servidor muestra solo las publicadas)');
reset role;

select set_config('request.jwt.claims', '{"sub":"resp-otra-muni","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$insert into public.respuestas (obra_id, texto_es, creada_por) values
      ('00000000-0000-4000-8000-0000000000e3', 'Ajena', 'resp-otra-muni')$$,
  '42501', null, 'FR-016: otra municipalidad no guarda respuestas en esta obra');
select is(
  (select count(*)::int from public.respuestas), 0,
  'FR-016: otra municipalidad no ve estas respuestas');
reset role;

set local role anon;
select is(
  (select count(*)::int from public.respuestas), 0,
  'FR-012: anon no ve un borrador');
reset role;

-- Publicar: una sola acción, un solo evento (FR-036, SC-013).
select set_config('request.jwt.claims', '{"sub":"resp-moderacion","role":"authenticated"}', true);
set local role authenticated;
select is(
  public.publicar_respuesta(
    '00000000-0000-4000-8000-0000000000f1', now(), null,
    '00000000-0000-4000-8000-0000000000e1', 'respuesta:00000000-0000-4000-8000-0000000000f1:publicada',
    '{"schema_version": 1, "texto_es": "Nos dijeron que había polvo; ahora se riega."}'::jsonb),
  true, 'FR-036: publicar un borrador devuelve verdadero');
select is(
  public.publicar_respuesta(
    '00000000-0000-4000-8000-0000000000f1', now(), null,
    '00000000-0000-4000-8000-0000000000e1', 'respuesta:00000000-0000-4000-8000-0000000000f1:publicada',
    '{"schema_version": 1}'::jsonb),
  false, 'FR-036: publicar otra vez no hace nada');
reset role;

select is(
  (select count(*)::int from public.eventos_salida where tipo = 'respuesta.publicada'
    and clave_idempotencia = 'respuesta:00000000-0000-4000-8000-0000000000f1:publicada'),
  1, 'SC-013: publicar escribe exactamente un respuesta.publicada');
select is(
  (select estado from public.respuestas where id = '00000000-0000-4000-8000-0000000000f1'),
  'publicada', 'FR-012: la respuesta quedó publicada');
select is(
  (select count(*)::int from public.eventos_salida), 1,
  'SC-013: el segundo intento no escribió otro evento');

select set_config('request.jwt.claims', '{"sub":"resp-lectura","role":"authenticated"}', true);
set local role authenticated;
select is(
  public.publicar_respuesta(
    '00000000-0000-4000-8000-0000000000f2', now(), null,
    '00000000-0000-4000-8000-0000000000e1', 'respuesta:00000000-0000-4000-8000-0000000000f2:publicada',
    '{"schema_version": 1}'::jsonb),
  false, 'FR-012 FR-018: lectura no publica');
reset role;
select is(
  (select count(*)::int from public.eventos_salida), 1,
  'SC-013: el intento de lectura no escribió ningún evento');

-- La página pública solo ve lo publicado y nunca quién lo escribió (FR-012).
set local role anon;
select is(
  (select count(*)::int from public.respuestas), 1,
  'FR-012: anon ve solo la respuesta publicada');
select throws_ok(
  $$select creada_por from public.respuestas$$,
  '42501', null, 'FR-012: anon no lee quién creó la respuesta');
select throws_ok(
  $$select * from public.eventos_salida$$,
  '42501', null, 'FR-036: anon no lee eventos_salida');
reset role;

-- eventos_salida no se escribe por fuera de la publicación (D-53).
select set_config('request.jwt.claims', '{"sub":"resp-moderacion","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$insert into public.eventos_salida (municipalidad_id, tipo, clave_idempotencia, cuerpo) values
      ('00000000-0000-4000-8000-0000000000e1', 'respuesta.publicada',
       'respuesta:00000000-0000-4000-8000-0000000000f2:publicada', '{"schema_version": 1}'::jsonb)$$,
  '42501', null, 'FR-036: no se escribe un evento de un borrador');
select throws_ok(
  $$update public.eventos_salida set cuerpo = '{"schema_version": 1}'::jsonb$$,
  '42501', null, 'FR-036: authenticated no actualiza eventos_salida');
select throws_ok(
  $$delete from public.eventos_salida$$,
  '42501', null, 'FR-036: authenticated no borra eventos_salida');

-- Transiciones (D-53): editar no mueve publicada_en; retirada no vuelve atrás.
select throws_ok(
  $$update public.respuestas set estado = 'borrador', publicada_en = null
     where id = '00000000-0000-4000-8000-0000000000f1'$$,
  '23514', null, 'FR-012: una publicada no vuelve a borrador');
select lives_ok(
  $$update public.respuestas set texto_es = 'Versión corregida', editada = true
     where id = '00000000-0000-4000-8000-0000000000f1'$$,
  'FR-013: se edita una publicada y queda marcada editada');
select throws_ok(
  $$update public.respuestas set publicada_en = now() + interval '1 day'
     where id = '00000000-0000-4000-8000-0000000000f1'$$,
  '23514', null, 'FR-013: editar no mueve publicada_en');
select throws_ok(
  $$update public.respuestas set estado = 'retirada', retirada_en = now()
     where id = '00000000-0000-4000-8000-0000000000f1'$$,
  '23514', null, 'FR-012: retirar exige un motivo');
select lives_ok(
  $$update public.respuestas
       set estado = 'retirada', retirada_en = now(), motivo_retiro = 'Dato incorrecto'
     where id = '00000000-0000-4000-8000-0000000000f1'$$,
  'FR-012: moderación retira con motivo');
select throws_ok(
  $$update public.respuestas set estado = 'publicada'
     where id = '00000000-0000-4000-8000-0000000000f1'$$,
  '23514', null, 'FR-012: retirada no vuelve atrás');
select throws_ok(
  $$update public.respuestas set texto_en = 'Draft', texto_en_estado = 'aprobada'
     where id = '00000000-0000-4000-8000-0000000000f2'$$,
  '23514', null, 'FR-029: el inglés aprobado dice quién lo aprobó');
reset role;

set local role service_role;
select throws_ok(
  $$insert into public.eventos_salida (municipalidad_id, tipo, clave_idempotencia, cuerpo) values
      ('00000000-0000-4000-8000-0000000000e1', 'respuesta.publicada',
       'respuesta:00000000-0000-4000-8000-0000000000f1:publicada', '{"schema_version": 1}'::jsonb)$$,
  '23505', null, 'SC-013: la clave de idempotencia es única por respuesta');
reset role;

-- FR-026: el reinicio de la demostración limpia sus respuestas y eventos, y solo los suyos.
set local role service_role;
insert into public.respuestas (id, obra_id, texto_es, creada_por) values
  ('00000000-0000-4000-8000-0000000000f9', 'd0000000-0000-4000-8000-000000000011',
   'Respuesta de demostración', 'demo-btn-test');
insert into public.eventos_salida (municipalidad_id, tipo, clave_idempotencia, cuerpo) values
  ('d0000000-0000-4000-8000-000000000001', 'respuesta.publicada',
   'respuesta:00000000-0000-4000-8000-0000000000f9:publicada', '{"schema_version": 1}'::jsonb);
update public.municipalidades set publicar_en_ingles = false
 where id = 'd0000000-0000-4000-8000-000000000001';
select lives_ok(
  $$select public.reiniciar_demostracion()$$,
  'FR-026: corre el reinicio de la demostración');
select is(
  (select count(*)::int from public.respuestas
    where obra_id = 'd0000000-0000-4000-8000-000000000011'),
  0, 'FR-026: el reinicio borra las respuestas de la demostración');
select is(
  (select count(*)::int from public.eventos_salida
    where municipalidad_id = 'd0000000-0000-4000-8000-000000000001'),
  0, 'FR-026: el reinicio borra los eventos de la demostración');
select is(
  (select count(*)::int from public.respuestas
    where obra_id = '00000000-0000-4000-8000-0000000000e3'),
  2, 'SC-008: el reinicio no toca las respuestas de otra municipalidad');
select is(
  (select publicar_en_ingles from public.municipalidades
    where id = 'd0000000-0000-4000-8000-000000000001'),
  true, 'FR-028: la demostración vuelve con la publicación en inglés activa');
reset role;

select * from finish();
rollback;

-- 009 T048: el borrado por plazo borra la fila de la captura (D-143; FR-019).
begin;
select * from no_plan();

insert into public.municipalidades (id, nombre) values ('00000000-0000-4000-8000-000000009401', 'Municipalidad borrado');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000009411', '00000000-0000-4000-8000-000000009401', 'BRR-0001', 'Obra borrado', 'activa');
insert into public.puntos_foto (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado, foto_referencia_id) values
  ('00000000-0000-4000-8000-000000009421', '00000000-0000-4000-8000-000000009411', 'BRR2345A', 'Punto A', -12.05, -77.04, 25, 90, 0, 'activo', null);
insert into public.capturas (id, punto_id, capturada_en, enviada_en, modo_guia, id_anonimo_dia, estado, objeto) values
  ('00000000-0000-4000-8000-000000009431', '00000000-0000-4000-8000-000000009421', now() - interval '1 day', now() - interval '1 day', 'completa', repeat('a', 43), 'aprobada', 'aprobadas/brr-1.webp'),
  ('00000000-0000-4000-8000-000000009432', '00000000-0000-4000-8000-000000009421', now() - interval '2 days', now() - interval '2 days', 'completa', repeat('b', 43), 'aprobada', 'aprobadas/brr-2.webp');
update public.puntos_foto set foto_referencia_id = '00000000-0000-4000-8000-000000009431'
 where id = '00000000-0000-4000-8000-000000009421';
insert into public.versiones_reducidas (captura_id, clave, anchos) values
  ('00000000-0000-4000-8000-000000009431', 'abcdefghijklmnopqrstuv', array[480, 1280]);
insert into public.respuestas (id, obra_id, texto_es, estado, publicada_en, creada_por, captura_id) values
  ('00000000-0000-4000-8000-000000009441', '00000000-0000-4000-8000-000000009411', 'Respuesta borrador', 'borrador', null, 'fun-x', '00000000-0000-4000-8000-000000009431'),
  ('00000000-0000-4000-8000-000000009442', '00000000-0000-4000-8000-000000009411', 'Respuesta publicada', 'publicada', now(), 'fun-x', '00000000-0000-4000-8000-000000009432');
update public.respuestas set estado = 'retirada', retirada_en = now(), motivo_retiro = 'por prueba'
 where id = '00000000-0000-4000-8000-000000009442';

-- Nadie más que el servidor borra capturas
set local role anon;
select throws_ok($$delete from public.capturas where id = '00000000-0000-4000-8000-000000009431'$$, '42501', null, 'anon no borra capturas');
reset role;
select set_config('request.jwt.claims', '{"sub":"x","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$delete from public.capturas where id = '00000000-0000-4000-8000-000000009431'$$, '42501', null, 'authenticated no borra capturas');
reset role;

set local role service_role;
select lives_ok($$delete from public.capturas where id = '00000000-0000-4000-8000-000000009431'$$, 'service_role borra la captura aprobada');
select lives_ok($$delete from public.capturas where id = '00000000-0000-4000-8000-000000009432'$$, 'y la que citaba una respuesta retirada');
reset role;

select is((select count(*)::int from public.versiones_reducidas where captura_id = '00000000-0000-4000-8000-000000009431'), 0,
  'sus versiones reducidas se borran en cascada');
select is((select foto_referencia_id from public.puntos_foto where id = '00000000-0000-4000-8000-000000009421'), null,
  'la foto de referencia del punto queda vacía');
select is((select captura_id from public.respuestas where id = '00000000-0000-4000-8000-000000009441'), null,
  'la respuesta en borrador queda sin foto citada');
select is((select captura_id from public.respuestas where id = '00000000-0000-4000-8000-000000009442'), null,
  'la respuesta retirada también');
select is((select texto_es from public.respuestas where id = '00000000-0000-4000-8000-000000009442'), 'Respuesta publicada',
  'y no cambia nada más');
select throws_ok($$update public.respuestas set texto_es = 'otro' where id = '00000000-0000-4000-8000-000000009442'$$,
  '23514', null, 'una respuesta retirada sigue sin cambiar');

select * from finish();
rollback;

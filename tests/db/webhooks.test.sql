-- 008 T014 (FR-009, FR-011, FR-015, FR-021; D-109, D-115, D-118): suscripciones, cola de envíos y
-- las funciones que expanden, toman y cierran envíos. Solo datos de demostración.
begin;
select plan(62);

select has_table('public', 'suscripciones_webhook', 'FR-015: existe suscripciones_webhook');
select has_table('public', 'envios_webhook', 'FR-011: existe envios_webhook');
select has_table('public', 'avisos_punto_sin_fotos', 'D-110: existe avisos_punto_sin_fotos');
select has_column('public', 'eventos_salida', 'expandido_en', 'D-109: eventos_salida.expandido_en');
select has_column('public', 'eventos_salida', 'obra_id', 'D-109: eventos_salida.obra_id');
select has_column('public', 'eventos_salida', 'punto_id', 'D-109: eventos_salida.punto_id');
select ok(
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.prosecdef),
  'FR-021: ninguna función de public es SECURITY DEFINER');
select ok(
  (select bool_and(relrowsecurity) from pg_class
    where oid in ('public.suscripciones_webhook'::regclass, 'public.envios_webhook'::regclass,
                  'public.avisos_punto_sin_fotos'::regclass)),
  'FR-021: las tres tablas nuevas tienen RLS');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000008301', 'Municipalidad webhooks A'),
  ('00000000-0000-4000-8000-000000008302', 'Municipalidad webhooks B');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('wa-admin', '00000000-0000-4000-8000-000000008301', 'administracion'),
  ('wa-lectura', '00000000-0000-4000-8000-000000008301', 'lectura'),
  ('wb-admin', '00000000-0000-4000-8000-000000008302', 'administracion');
insert into public.claves_api
  (id, municipalidad_id, nombre, prefijo, hash, alcances, creada_por)
values
  ('00000000-0000-4000-8000-000000008311', '00000000-0000-4000-8000-000000008301', 'Clave A',
   'ABCDEFGH', sha256(convert_to('ovk_demo_ABCDEFGH_a', 'UTF8')), array['webhooks:suscribir'], 'wa-admin'),
  ('00000000-0000-4000-8000-000000008312', '00000000-0000-4000-8000-000000008302', 'Clave B',
   'BCDEFGHJ', sha256(convert_to('ovk_demo_BCDEFGHJ_b', 'UTF8')), array['webhooks:suscribir'], 'wb-admin');

-- Restricciones de suscripciones_webhook.
select throws_ok($$insert into public.suscripciones_webhook (municipalidad_id, clave_id, url, tipos, secreto_cifrado)
  values ('00000000-0000-4000-8000-000000008301', '00000000-0000-4000-8000-000000008311',
          'http://receptor.example/hook', array['captura.aprobada'], '\x01')$$,
  '23514', null, 'FR-015: la URL es https://');
select throws_ok($$insert into public.suscripciones_webhook (municipalidad_id, clave_id, url, tipos, secreto_cifrado)
  values ('00000000-0000-4000-8000-000000008301', '00000000-0000-4000-8000-000000008311',
          'https://receptor.example/' || repeat('a', 2030), array['captura.aprobada'], '\x01')$$,
  '23514', null, 'FR-015: la URL no pasa de 2048 caracteres');
select throws_ok($$insert into public.suscripciones_webhook (municipalidad_id, clave_id, url, tipos, secreto_cifrado)
  values ('00000000-0000-4000-8000-000000008301', '00000000-0000-4000-8000-000000008311',
          'https://receptor.example/hook', '{}', '\x01')$$,
  '23514', null, 'FR-009: los tipos no pueden estar vacíos');
select throws_ok($$insert into public.suscripciones_webhook (municipalidad_id, clave_id, url, tipos, secreto_cifrado)
  values ('00000000-0000-4000-8000-000000008301', '00000000-0000-4000-8000-000000008311',
          'https://receptor.example/hook', array['obra.actualizada'], '\x01')$$,
  '23514', null, 'FR-009: solo los cinco tipos de evento');
select throws_ok($$insert into public.suscripciones_webhook (municipalidad_id, clave_id, url, tipos, secreto_cifrado, estado)
  values ('00000000-0000-4000-8000-000000008301', '00000000-0000-4000-8000-000000008311',
          'https://receptor.example/hook', array['captura.aprobada'], '\x01', 'pausada')$$,
  '23514', null, 'FR-015: el estado es activa o desactivada');
select throws_ok($$insert into public.suscripciones_webhook (municipalidad_id, clave_id, url, tipos, secreto_cifrado, secreto_anterior_hasta)
  values ('00000000-0000-4000-8000-000000008301', '00000000-0000-4000-8000-000000008311',
          'https://receptor.example/hook', array['captura.aprobada'], '\x01', now())$$,
  '23514', null, 'D-115: el plazo del secreto anterior exige el secreto anterior');
select throws_ok($$insert into public.suscripciones_webhook (municipalidad_id, clave_id, url, tipos, secreto_cifrado, secreto_anterior_cifrado)
  values ('00000000-0000-4000-8000-000000008301', '00000000-0000-4000-8000-000000008311',
          'https://receptor.example/hook', array['captura.aprobada'], '\x01', '\x02')$$,
  '23514', null, 'D-115: el secreto anterior exige su plazo');

-- Cuatro suscripciones de A (una desactivada) y una de B.
insert into public.suscripciones_webhook
  (id, municipalidad_id, clave_id, url, tipos, secreto_cifrado, estado)
values
  ('00000000-0000-4000-8000-000000008321', '00000000-0000-4000-8000-000000008301',
   '00000000-0000-4000-8000-000000008311', 'https://uno.receptor.example/hook',
   array['captura.aprobada', 'punto.actualizado'], '\x01', 'activa'),
  ('00000000-0000-4000-8000-000000008322', '00000000-0000-4000-8000-000000008301',
   '00000000-0000-4000-8000-000000008311', 'https://dos.receptor.example/hook',
   array['respuesta.publicada'], '\x01', 'activa'),
  ('00000000-0000-4000-8000-000000008323', '00000000-0000-4000-8000-000000008301',
   '00000000-0000-4000-8000-000000008311', 'https://tres.receptor.example/hook',
   array['captura.aprobada'], '\x01', 'desactivada'),
  ('00000000-0000-4000-8000-000000008324', '00000000-0000-4000-8000-000000008302',
   '00000000-0000-4000-8000-000000008312', 'https://cuatro.receptor.example/hook',
   array['captura.aprobada'], '\x01', 'activa');
insert into public.eventos_salida (id, municipalidad_id, tipo, clave_idempotencia, cuerpo) values
  ('00000000-0000-4000-8000-000000008331', '00000000-0000-4000-8000-000000008301',
   'captura.aprobada', 'captura:wh-1:aprobada', '{"schema_version":1}'),
  ('00000000-0000-4000-8000-000000008332', '00000000-0000-4000-8000-000000008301',
   'respuesta.publicada', 'respuesta:wh-2:publicada', '{"schema_version":1}'),
  ('00000000-0000-4000-8000-000000008333', '00000000-0000-4000-8000-000000008302',
   'captura.aprobada', 'captura:wh-3:aprobada', '{"schema_version":1}'),
  ('00000000-0000-4000-8000-000000008334', '00000000-0000-4000-8000-000000008301',
   'resumen.semanal', 'resumen:wh-4:2026-W51', '{"schema_version":1}');

-- Expansión: solo suscripciones activas de la misma municipalidad que eligieron el tipo.
select is(public.expandir_eventos(), 4, 'D-109: expandir_eventos marca los cuatro eventos');
select is((select count(*)::int from public.envios_webhook), 3,
  'D-109: crea tres envíos (el cuarto evento no tiene suscriptores)');
select is((select string_agg(e.evento_id::text || '>' || e.suscripcion_id::text, ',' order by e.evento_id)
             from public.envios_webhook e),
  '00000000-0000-4000-8000-000000008331>00000000-0000-4000-8000-000000008321,'
  || '00000000-0000-4000-8000-000000008332>00000000-0000-4000-8000-000000008322,'
  || '00000000-0000-4000-8000-000000008333>00000000-0000-4000-8000-000000008324',
  'D-109: cada envío va a la suscripción activa de la misma municipalidad con ese tipo');
select is((select count(*)::int from public.eventos_salida
            where expandido_en is null and id in (
              '00000000-0000-4000-8000-000000008331', '00000000-0000-4000-8000-000000008332',
              '00000000-0000-4000-8000-000000008333', '00000000-0000-4000-8000-000000008334')),
  0, 'D-109: todos quedan con expandido_en');
select is(public.expandir_eventos(), 0, 'D-109: una segunda corrida no expande nada');
select is((select count(*)::int from public.envios_webhook), 3, 'D-109: ni duplica envíos');

-- Restricciones de envios_webhook.
select throws_ok($$insert into public.envios_webhook (evento_id, suscripcion_id, municipalidad_id)
  values ('00000000-0000-4000-8000-000000008331', '00000000-0000-4000-8000-000000008321',
          '00000000-0000-4000-8000-000000008301')$$,
  '23505', null, 'FR-011: un solo envío por (evento, suscripción)');
select throws_ok($$update public.envios_webhook set intentos = -1
  where evento_id = '00000000-0000-4000-8000-000000008331'$$,
  '23514', null, 'FR-011: los intentos no son negativos');
select throws_ok($$update public.envios_webhook set ultimo_motivo = 'cuerpo del receptor'
  where evento_id = '00000000-0000-4000-8000-000000008331'$$,
  '23514', null, 'FR-021: el motivo es de la lista cerrada (nunca el cuerpo del receptor)');
select throws_ok($$update public.envios_webhook set estado = 'perdido'
  where evento_id = '00000000-0000-4000-8000-000000008331'$$,
  '23514', null, 'D-118: el estado es pendiente, entregado o fallido');
select lives_ok($$update public.envios_webhook set ultimo_motivo = 'http_503'
  where evento_id = '00000000-0000-4000-8000-000000008331'$$,
  'FR-011: http_<código> es un motivo válido');
select lives_ok($$update public.envios_webhook set ultimo_motivo = null
  where evento_id = '00000000-0000-4000-8000-000000008331'$$, 'FR-011: y se puede limpiar');

-- tomar_envios: arrienda; una segunda toma no recibe lo arrendado.
update public.envios_webhook set proximo_intento_en = now() + interval '1 hour'
  where evento_id = '00000000-0000-4000-8000-000000008333';
select is((select count(*)::int from public.tomar_envios(1, now() + interval '5 minutes')), 1,
  'D-109: tomar_envios respeta p_limite');
select is((select count(*)::int from public.tomar_envios(10, now() + interval '5 minutes')), 1,
  'D-109: la segunda toma recibe solo el envío que falta (el arrendado y el futuro no salen)');
select is((select count(*)::int from public.tomar_envios(10, now() + interval '5 minutes')), 0,
  'D-109: con todo arrendado o en el futuro, no hay nada que tomar');
select is((select count(*)::int from public.envios_webhook
            where bloqueado_hasta = now() + interval '5 minutes'), 2,
  'D-109: tomar_envios fija bloqueado_hasta');
select is(has_function_privilege('authenticated', 'public.tomar_envios(integer, timestamptz)', 'execute'),
  false, 'FR-021: authenticated no ejecuta tomar_envios');
select is(has_function_privilege('anon', 'public.expandir_eventos(integer)', 'execute'), false,
  'FR-021: anon no ejecuta expandir_eventos');
select is(has_function_privilege('service_role', 'public.cerrar_envio(uuid, boolean, smallint, text, timestamptz)', 'execute'),
  true, 'FR-021: service_role ejecuta cerrar_envio');

-- cerrar_envio y las transiciones de D-118.
select is(public.cerrar_envio((select id from public.envios_webhook
                                where evento_id = '00000000-0000-4000-8000-000000008331'),
                              false, 503::smallint, 'http_503', now() + interval '1 minute'),
  'pendiente', 'D-118: un fallo antes del plazo sigue pendiente');
select is((select intentos::text || '/' || ultimo_codigo::text || '/' || ultimo_motivo
             || '/' || (bloqueado_hasta is null)::text || '/' || (proximo_intento_en > now())::text
             from public.envios_webhook where evento_id = '00000000-0000-4000-8000-000000008331'),
  '1/503/http_503/true/true',
  'D-118: sube intentos, guarda código y motivo, suelta el arriendo y fija el próximo intento');
select is(public.cerrar_envio((select id from public.envios_webhook
                                where evento_id = '00000000-0000-4000-8000-000000008332'),
                              true, 200::smallint, null, null),
  'entregado', 'D-118: un 2xx deja el envío entregado');
select is((select (entregado_en is not null)::text || '/' || intentos::text || '/' || coalesce(ultimo_motivo, '-')
             from public.envios_webhook where evento_id = '00000000-0000-4000-8000-000000008332'),
  'true/1/-', 'D-118: entregado guarda la hora, cuenta el intento y no deja motivo');
select is(public.cerrar_envio((select id from public.envios_webhook
                                where evento_id = '00000000-0000-4000-8000-000000008332'),
                              false, 500::smallint, 'http_500', now()),
  null, 'D-118: un envío entregado ya no cambia');
update public.envios_webhook set creado_en = now() - interval '25 hours'
  where evento_id = '00000000-0000-4000-8000-000000008333';
select is(public.cerrar_envio((select id from public.envios_webhook
                                where evento_id = '00000000-0000-4000-8000-000000008333'),
                              false, null, 'tiempo', now()),
  'fallido', 'D-118: pasadas webhook.reintentos_max_horas el envío queda fallido');
select is((select ultimo_motivo from public.envios_webhook
            where evento_id = '00000000-0000-4000-8000-000000008333'),
  'plazo_vencido', 'D-118: con motivo plazo_vencido');
select throws_ok($$update public.envios_webhook set estado = 'entregado', entregado_en = now()
  where evento_id = '00000000-0000-4000-8000-000000008333'$$,
  '23514', null, 'D-118: un fallido no pasa a entregado');
select throws_ok($$update public.envios_webhook set estado = 'pendiente'
  where evento_id = '00000000-0000-4000-8000-000000008332'$$,
  '23514', null, 'D-118: un entregado es final');

-- Desactivar una suscripción pasa sus pendientes a fallido con suscripcion_desactivada.
update public.suscripciones_webhook set estado = 'desactivada'
  where id = '00000000-0000-4000-8000-000000008321';
select is((select estado || '/' || ultimo_motivo from public.envios_webhook
            where evento_id = '00000000-0000-4000-8000-000000008331'),
  'fallido/suscripcion_desactivada',
  'D-118: desactivar la suscripción deja sus pendientes fallidos con suscripcion_desactivada');
select is((select count(*)::int from public.envios_webhook), 3, 'D-118: no borra envíos');

-- RLS.
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$select count(*) from public.envios_webhook$$, '42501', null,
  'FR-021: anon no lee envios_webhook');
select throws_ok($$select count(*) from public.suscripciones_webhook$$, '42501', null,
  'FR-021: anon no lee suscripciones_webhook');
select throws_ok($$select count(*) from public.avisos_punto_sin_fotos$$, '42501', null,
  'FR-021: anon no lee avisos_punto_sin_fotos');
reset role;

select set_config('request.jwt.claims', '{"sub":"wa-lectura","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.envios_webhook), 0,
  'FR-021: lectura no ve envíos');
select is((select count(*)::int from public.suscripciones_webhook), 0,
  'FR-021: lectura no ve suscripciones');
reset role;

select set_config('request.jwt.claims', '{"sub":"wa-admin","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.envios_webhook), 2,
  'FR-011: administración ve los envíos de su municipalidad y no los de otra');
select is((select count(*)::int from public.suscripciones_webhook), 3,
  'FR-015: administración ve las suscripciones de su municipalidad');
select throws_ok($$select secreto_cifrado from public.suscripciones_webhook$$, '42501', null,
  'FR-015: nadie lee los secretos cifrados por la Data API');
select throws_ok($$select secreto_anterior_cifrado from public.suscripciones_webhook$$, '42501', null,
  'FR-015: ni el secreto anterior');
select throws_ok($$insert into public.suscripciones_webhook (municipalidad_id, clave_id, url, tipos, secreto_cifrado)
  values ('00000000-0000-4000-8000-000000008301', '00000000-0000-4000-8000-000000008311',
          'https://receptor.example/hook', array['captura.aprobada'], '\x01')$$,
  '42501', null, 'FR-015: las suscripciones se crean por el servidor, no por la Data API');
select throws_ok($$update public.suscripciones_webhook set url = 'https://otra.example/'$$, '42501', null,
  'FR-015: administración no cambia la URL');
-- Reintento manual: fallido → pendiente (D-118); lo demás, no.
select lives_ok($$update public.envios_webhook set estado = 'pendiente', proximo_intento_en = now()
  where evento_id = '00000000-0000-4000-8000-000000008331'$$,
  'FR-011: administración reintenta un envío fallido');
select throws_ok($$update public.envios_webhook set estado = 'entregado', entregado_en = now()
  where evento_id = '00000000-0000-4000-8000-000000008331'$$,
  '42501', null, 'FR-011: administración no marca un envío como entregado');
with u as (update public.envios_webhook set estado = 'fallido'
  where evento_id = '00000000-0000-4000-8000-000000008332' returning 1)
select is((select count(*)::int from u), 0, 'FR-011: ni toca un envío entregado');
with u as (update public.envios_webhook set estado = 'pendiente'
  where evento_id = '00000000-0000-4000-8000-000000008333' returning 1)
select is((select count(*)::int from u), 0, 'FR-008: ni los envíos de otra municipalidad');
-- Desactivar por el panel: los pendientes de esa suscripción pasan a fallido por la política.
select lives_ok($$update public.suscripciones_webhook set estado = 'desactivada'
  where id = '00000000-0000-4000-8000-000000008322'$$,
  'FR-015: administración desactiva una suscripción de su municipalidad');
select throws_ok($$delete from public.envios_webhook$$, '42501', null,
  'FR-021: authenticated no borra envíos');
reset role;

select * from finish();
rollback;

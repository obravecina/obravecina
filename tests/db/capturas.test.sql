-- T033: capturas (001/data-model.md `capturas`; FR-004, FR-017, FR-018). Sin columnas de
-- ubicación del vecino; una captura por teléfono, punto y día en Lima; las transiciones de estado
-- de data-model.md; anon y authenticated no leen ni escriben.
begin;
select plan(27);

select has_table('public', 'capturas', 'existe capturas');
select ok((select relrowsecurity from pg_class where oid = 'public.capturas'::regclass),
  'capturas tiene RLS');
select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name = 'capturas'
      and column_name ~* '(lat|lng|lon|ubicacion$|^ubicacion_(?!imprecisa)|geo|coord|posicion|precision|gps)'),
  0, 'FR-004: capturas no tiene ninguna columna de ubicación del vecino');
select columns_are('public', 'capturas', ARRAY[
  'id', 'punto_id', 'capturada_en', 'enviada_en', 'modo_guia', 'captura_manual',
  'ubicacion_imprecisa', 'enviada_desde_cola', 'id_anonimo_dia', 'estado', 'objeto',
  'zonas_auto', 'zonas_vecino', 'version_detectores_tel', 'placas_bajo_meta',
  'zonas_servidor', 'corregida_en_servidor', 'version_detectores_srv', 'revisada_en',
  'motivo_rechazo', 'nota_interna', 'moderada_por', 'moderada_en', 'origen', 'propuesta_id'],
  'FR-004: capturas tiene solo las columnas de data-model.md');
select table_privs_are('public', 'capturas', 'anon', ARRAY[]::text[],
  'anon no tiene privilegios en capturas');
select table_privs_are('public', 'capturas', 'authenticated', ARRAY['INSERT', 'SELECT']::text[],
  'authenticated solo tiene INSERT y SELECT a nivel tabla en capturas (UPDATE por columna + RLS)');
select fk_ok('public', 'puntos_foto', 'foto_referencia_id', 'public', 'capturas', 'id',
  'la foto de referencia de un punto es una captura');
select has_index('public', 'puntos_foto', 'puntos_foto_foto_referencia_idx',
  ARRAY['foto_referencia_id'], 'la foto de referencia tiene índice (local db lint)');

-- Una captura válida sobre el punto de demostración, con los valores dados.
create function pg_temp.captura(id_anonimo text, capturada timestamptz,
  objeto text default null, estado text default 'reservada', modo text default 'completa')
returns uuid language sql as $$
  insert into public.capturas
    (punto_id, capturada_en, modo_guia, id_anonimo_dia, estado, objeto)
  values ('d0000000-0000-4000-8000-000000000022', capturada, modo, id_anonimo, estado,
          coalesce(objeto, 'cuarentena/' || gen_random_uuid() || '.webp'))
  returning id
$$;

set local role service_role;
select lives_ok(
  $$select pg_temp.captura(repeat('a', 43), '2026-12-15 10:00:00-05')$$,
  'service_role reserva una captura');
select throws_ok(
  $$select pg_temp.captura(repeat('a', 43), '2026-12-15 23:30:00-05')$$,
  '23505', null, 'FR-017: la segunda del mismo teléfono, punto y día en Lima se rechaza');
select lives_ok(
  $$select pg_temp.captura(repeat('a', 43), '2026-12-16 00:30:00-05')$$,
  'FR-017: el día siguiente en Lima se acepta, aunque en UTC sea el mismo día');
select lives_ok(
  $$select pg_temp.captura(repeat('b', 43), '2026-12-15 10:00:00-05')$$,
  'FR-017: otro teléfono el mismo día se acepta');
select throws_ok(
  $$select pg_temp.captura('corto', '2026-12-15 10:00:00-05')$$,
  '23514', null, 'id_anonimo_dia es un HMAC en base64url de 43 caracteres');
select throws_ok(
  $$select pg_temp.captura(repeat('c', 43), '2026-12-15 10:00:00-05', 'fotos/x.webp')$$,
  '23514', null, 'el objeto está en un prefijo de D-08');
select throws_ok(
  $$select pg_temp.captura(repeat('c', 43), '2026-12-15 10:00:00-05', 'cuarentena/../x')$$,
  '23514', null, 'el objeto no tiene rutas relativas');
select throws_ok(
  $$select pg_temp.captura(repeat('c', 43), '2026-12-15 10:00:00-05', null, 'reservada', 'ar')$$,
  '23514', null, 'FR-016: el modo de guía es uno de los cuatro');
select is(
  (select enviada_desde_cola from public.capturas where id_anonimo_dia = repeat('b', 43)),
  false, 'por defecto la captura no viene de la cola');
select ok(
  (select enviada_en is not null from public.capturas where id_anonimo_dia = repeat('b', 43)),
  'la base anota cuándo llegó el pedido');

-- Transiciones de estado (data-model.md).
create temp table ids as
  select pg_temp.captura(repeat('d', 43), '2026-12-15 10:00:00-05') as reservada_1,
         pg_temp.captura(repeat('e', 43), '2026-12-15 10:00:00-05') as reservada_2;
select lives_ok(
  $$update public.capturas set estado = 'en_cuarentena' where id = (select reservada_1 from ids)$$,
  'reservada pasa a en_cuarentena');
select lives_ok(
  $$update public.capturas set estado = 'aprobada' where id = (select reservada_1 from ids)$$,
  'en_cuarentena pasa a aprobada');
select throws_ok(
  $$update public.capturas set estado = 'reservada' where id = (select reservada_1 from ids)$$,
  '23514', null, 'aprobada no vuelve a reservada');
select lives_ok(
  $$update public.capturas set estado = 'vencida' where id = (select reservada_2 from ids)$$,
  'reservada pasa a vencida');
select throws_ok(
  $$update public.capturas set estado = 'en_cuarentena' where id = (select reservada_2 from ids)$$,
  '23514', null, 'vencida no pasa a en_cuarentena');
select throws_ok(
  $$update public.capturas set id_anonimo_dia = repeat('z', 43) where id = (select reservada_2 from ids)$$,
  '42501', null, 'service_role solo cambia el estado y el objeto, no el id anónimo');
reset role;

set local role anon;
select throws_ok($$select id from public.capturas$$, '42501', null,
  'anon no puede leer capturas');
select throws_ok(
  $$insert into public.capturas (punto_id, capturada_en, modo_guia, id_anonimo_dia, objeto)
    values ('d0000000-0000-4000-8000-000000000022', now(), 'completa', repeat('f', 43),
            'cuarentena/anon.webp')$$,
  '42501', null, 'FR-004: anon no puede insertar capturas');
reset role;

set local role authenticated;
select is((select count(*)::int from public.capturas), 0,
  'authenticated sin rol municipal no ve capturas por RLS');
reset role;

select * from finish();
rollback;

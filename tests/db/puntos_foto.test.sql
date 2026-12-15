-- T021: puntos_foto y v_puntos_publicos (001/data-model.md; D-03, D-25; FR-003). anon solo lee
-- los puntos de obras visibles y no escribe. El radio de cada punto queda dentro del rango de
-- captura.radio_validacion_m del catálogo (principio XIII). Solo datos de demostración.
begin;
select plan(25);

select ok((select relrowsecurity from pg_class where oid = 'public.puntos_foto'::regclass),
  'puntos_foto tiene RLS');
select ok(
  (select 'security_invoker=true' = any(reloptions) from pg_class
    where oid = 'public.v_puntos_publicos'::regclass),
  'v_puntos_publicos respeta los permisos de quien la consulta (security_invoker)');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000000a1', 'Municipalidad de prueba de puntos');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1',
   'PRUEBA-P1', 'Obra visible de prueba', 'activa'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a1',
   'PRUEBA-P2', 'Obra inactiva de prueba', 'inactiva');

-- Inserta un punto con los valores dados sobre una base válida.
create function pg_temp.punto(codigo text, radio int default 25, lat numeric default -12.05,
  rumbo int default 90, inclinacion int default 0, nombre text default 'Esquina de prueba',
  estado text default 'activo', obra uuid default '00000000-0000-4000-8000-0000000000b1')
returns void language sql as $$
  insert into public.puntos_foto
    (obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
  values (obra, codigo, nombre, lat, -77.04, radio, rumbo, inclinacion, estado)
$$;

set local role service_role;
select lives_ok($$select pg_temp.punto('PRB2345A')$$, 'service_role crea un punto válido');
select lives_ok($$select pg_temp.punto('PRB2345B', estado => 'inactivo')$$,
  'service_role crea un punto inactivo');
select lives_ok(
  $$select pg_temp.punto('PRB2345C', obra => '00000000-0000-4000-8000-0000000000b2')$$,
  'service_role crea un punto en una obra inactiva');
select throws_ok($$select pg_temp.punto('PRB2345A')$$, '23505', null, 'el código es único');
select throws_ok($$select pg_temp.punto('prb2345d')$$, '23514', null,
  'el código usa solo mayúsculas del alfabeto sin ambigüedades');
select throws_ok($$select pg_temp.punto('PRB2345O')$$, '23514', null,
  'el código no usa letras ambiguas como la O');
select throws_ok($$select pg_temp.punto('PRB2345')$$, '23514', null,
  'el código tiene 8 caracteres');
select throws_ok($$select pg_temp.punto('PRB2345D', radio => 19)$$, '23514', null,
  'FR-003: el radio no baja del mínimo de captura.radio_validacion_m');
select throws_ok($$select pg_temp.punto('PRB2345D', radio => 31)$$, '23514', null,
  'FR-003: el radio no pasa del máximo de captura.radio_validacion_m');
select throws_ok($$select pg_temp.punto('PRB2345D', lat => 1000)$$, '22003', null,
  'la latitud cabe en numeric(9,6)');
select throws_ok($$select pg_temp.punto('PRB2345D', lat => -90.5)$$, '23514', null,
  'la latitud está entre -90 y 90');
select throws_ok($$select pg_temp.punto('PRB2345D', rumbo => 360)$$, '23514', null,
  'el rumbo de referencia va de 0 a 359');
select throws_ok($$select pg_temp.punto('PRB2345D', inclinacion => 91)$$, '23514', null,
  'la inclinación de referencia va de -90 a 90');
select throws_ok($$select pg_temp.punto('PRB2345D', nombre => repeat('x', 61))$$, '23514', null,
  'el nombre público tiene hasta 60 caracteres');
select throws_ok($$select pg_temp.punto('PRB2345U')$$, '23514', null,
  'D-25: el código no usa la U, igual que CodigoPunto del contrato');
select throws_ok($$select pg_temp.punto('PRB2345D', estado => 'borrador')$$, '23514', null,
  'el estado es activo o inactivo');
select throws_ok(
  $$update public.puntos_foto set radio_m = 40 where codigo = 'PRB2345A'$$, '23514', null,
  'FR-003: tampoco se puede cambiar el radio fuera del rango');
insert into public.capturas (id, punto_id, capturada_en, modo_guia, id_anonimo_dia, estado, objeto)
  select '00000000-0000-4000-8000-0000000000c1', id, now(), 'completa', repeat('p', 43),
         'reservada', 'cuarentena/prueba-c1.webp'
    from public.puntos_foto where codigo = 'PRB2345A';
update public.puntos_foto set foto_referencia_id = '00000000-0000-4000-8000-0000000000c1'
  where codigo = 'PRB2345A';
reset role;

set local role anon;
select is(
  (select count(*)::int from public.v_puntos_publicos where codigo like 'PRB%'), 2,
  'anon ve los puntos de obras visibles, activos o no');
select is(
  (select silueta_objeto from public.v_puntos_publicos where codigo = 'PRB2345A'),
  'reducidas/00000000-0000-4000-8000-0000000000c1-silueta.webp',
  'la silueta sale de la foto de referencia');
select is(
  (select silueta_objeto from public.v_puntos_publicos where codigo = 'PRB2345B'), null,
  'sin foto de referencia no hay silueta (FR-010)');
select throws_ok($$select pg_temp.punto('PRB2345E')$$, '42501', null,
  'anon no crea puntos');
select throws_ok($$update public.puntos_foto set nombre_publico = 'Otro'$$, '42501', null,
  'anon no cambia puntos');
select throws_ok($$delete from public.puntos_foto$$, '42501', null, 'anon no borra puntos');
reset role;

select * from finish();
rollback;

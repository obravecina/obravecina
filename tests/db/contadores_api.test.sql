-- 008 T016 (FR-007; D-121): contador de pedidos por sujeto y ventana, sin IP. Solo `service_role`.
begin;
select plan(14);

select has_table('public', 'contadores_api', 'FR-007: existe contadores_api');
select ok((select relrowsecurity from pg_class where oid = 'public.contadores_api'::regclass),
  'contadores_api tiene RLS');
select has_function('public', 'contar_pedido_api', array['bytea', 'timestamp with time zone'],
  'D-121: existe contar_pedido_api');
select is((select prosecdef from pg_proc
            where oid = 'public.contar_pedido_api(bytea, timestamptz)'::regprocedure), false,
  'D-121: contar_pedido_api es SECURITY INVOKER');

-- Suma de a uno por (sujeto, ventana); otro sujeto u otra ventana cuenta aparte.
set local role service_role;
select is(public.contar_pedido_api('\x0a0b'::bytea, timestamptz '2026-12-19 10:00:00+00'), 1,
  'FR-007: el primer pedido cuenta 1');
select is(public.contar_pedido_api('\x0a0b'::bytea, timestamptz '2026-12-19 10:00:00+00'), 2,
  'FR-007: el segundo cuenta 2');
select is(public.contar_pedido_api('\x0a0b'::bytea, timestamptz '2026-12-19 10:00:00+00'), 3,
  'FR-007: el tercero cuenta 3');
select is(public.contar_pedido_api('\x0a0b'::bytea, timestamptz '2026-12-19 10:01:00+00'), 1,
  'FR-007: otra ventana empieza en 1');
select is(public.contar_pedido_api('\x0c0d'::bytea, timestamptz '2026-12-19 10:00:00+00'), 1,
  'FR-007: otro sujeto empieza en 1');
select is((select count(*)::int from public.contadores_api), 3, 'FR-007: tres filas (sujeto, ventana)');
reset role;

-- Solo service_role accede a `sujeto`; ni anon ni authenticated.
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$select sujeto from public.contadores_api$$, '42501', null,
  'D-121: anon no lee contadores_api');
select throws_ok($$select public.contar_pedido_api('\x01'::bytea, now())$$, '42501', null,
  'D-121: anon no ejecuta contar_pedido_api');
reset role;
select set_config('request.jwt.claims', '{"sub":"x","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select sujeto from public.contadores_api$$, '42501', null,
  'D-121: authenticated no lee contadores_api');
reset role;

-- El ámbito de la clave rotativa diaria con la que se calcula el sujeto.
select lives_ok($$insert into public.claves_rotativas (ambito, periodo, clave, borrar_despues_de)
  values ('limite_api_dia', '2026-12-19', decode(repeat('ab', 32), 'hex'), now() + interval '2 days')$$,
  'D-121: claves_rotativas.ambito acepta limite_api_dia');

select * from finish();
rollback;

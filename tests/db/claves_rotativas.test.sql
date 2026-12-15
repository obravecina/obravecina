-- T012: claves_rotativas (001/data-model.md; D-07). Solo service_role la lee y la escribe: sin
-- la clave del periodo, los ids anónimos de periodos distintos no se pueden unir (FR-017).
begin;
select plan(14);

select has_table('public', 'claves_rotativas', 'existe claves_rotativas');
select ok((select relrowsecurity from pg_class where oid = 'public.claves_rotativas'::regclass),
  'claves_rotativas tiene RLS');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'claves_rotativas'),
  0, 'no tiene políticas: anon y authenticated no ven ninguna fila');

select table_privs_are('public', 'claves_rotativas', 'anon', ARRAY[]::text[],
  'anon no tiene privilegios en claves_rotativas');
select table_privs_are('public', 'claves_rotativas', 'authenticated', ARRAY[]::text[],
  'authenticated no tiene privilegios en claves_rotativas');

set local role service_role;
select lives_ok(
  $$insert into public.claves_rotativas (ambito, periodo, clave, borrar_despues_de)
    values ('captura_dia', '2026-12-15', decode(repeat('ab', 32), 'hex'), now() + interval '2 days'),
           ('opinion_semana', '2026-W51', decode(repeat('cd', 32), 'hex'), now() + interval '9 days')$$,
  'service_role guarda una clave por ámbito y periodo');
select throws_ok(
  $$insert into public.claves_rotativas (ambito, periodo, clave, borrar_despues_de)
    values ('captura_dia', '2026-12-15', decode(repeat('ef', 32), 'hex'), now())$$,
  '23505', null, 'solo hay una clave por ámbito y periodo');
select throws_ok(
  $$insert into public.claves_rotativas (ambito, periodo, clave, borrar_despues_de)
    values ('captura_dia', '2026-12-16', decode(repeat('ab', 16), 'hex'), now())$$,
  '23514', null, 'la clave tiene 32 bytes');
select throws_ok(
  $$insert into public.claves_rotativas (ambito, periodo, clave, borrar_despues_de)
    values ('otro', '2026-12-16', decode(repeat('ab', 32), 'hex'), now())$$,
  '23514', null, 'el ámbito es uno de los de D-07');
select throws_ok(
  $$insert into public.claves_rotativas (ambito, periodo, clave, borrar_despues_de)
    values ('captura_dia', '15/12/2026', decode(repeat('ab', 32), 'hex'), now())$$,
  '23514', null, 'el periodo es un día AAAA-MM-DD o una semana AAAA-Www');
select is((select count(*)::int from public.claves_rotativas), 2, 'service_role lee las claves');
reset role;

set local role anon;
select throws_ok($$select clave from public.claves_rotativas$$, '42501', null,
  'anon no puede leer claves_rotativas');
select throws_ok(
  $$insert into public.claves_rotativas (ambito, periodo, clave, borrar_despues_de)
    values ('captura_dia', '2026-12-17', decode(repeat('ab', 32), 'hex'), now())$$,
  '42501', null, 'anon no puede escribir claves_rotativas');
reset role;

set local role authenticated;
select throws_ok($$select clave from public.claves_rotativas$$, '42501', null,
  'authenticated no puede leer claves_rotativas');
reset role;

select * from finish();
rollback;

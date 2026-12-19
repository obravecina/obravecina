-- 006 T008: ninguna tabla de 006 guarda contacto, token, IP ni id anónimo (FR-011, SC-005, FR-014).
-- Debe fallar hasta T026 y T030.
begin;
select plan(8);

select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public'
      and table_name in ('casos', 'respuestas_caso', 'borradores_caso', 'preguntas_frecuentes',
        'canales_oficiales', 'palabras_clave', 'fichas_obra', 'consumo_ia')
      and column_name ~* '(telefono_vecino|correo|email|contacto|token|(^|_)ip(_|$)|id_anonimo|dispositivo|nombre_vecino)'
      and not (table_name = 'canales_oficiales' and column_name = 'telefono')),
  0, 'FR-011: ninguna tabla de 006 tiene columnas de contacto, token, IP ni id anónimo');
select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name = 'cupos_caso'
      and column_name ~* '(id_anonimo|token|(^|_)ip(_|$))'),
  1, 'FR-014: cupos_caso solo tiene id_anonimo_dia');
select has_column('public', 'cupos_caso', 'id_anonimo_dia', 'FR-014: cupos_caso guarda el id del día');
select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name = 'cupos_caso'
      and column_name ~* '(caso_id|hora|creado_en|hora_en)'),
  0, 'SC-005: cupos_caso no tiene vínculo con el caso ni hora');

set local role anon;
select throws_ok($$select count(*) from public.cupos_caso$$, '42501', null, 'FR-014: anon no lee cupos_caso');
select throws_ok($$select count(*) from public.consumo_ia$$, '42501', null, 'FR-014: anon no lee consumo_ia');
reset role;

select set_config('request.jwt.claims', '{"sub":"cs-x","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select count(*) from public.cupos_caso$$, '42501', null,
  'FR-014: authenticated no lee cupos_caso');
select throws_ok($$select count(*) from public.consumo_ia$$, '42501', null,
  'FR-014: authenticated no lee consumo_ia');
reset role;

select * from finish();
rollback;

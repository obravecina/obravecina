-- 005 T008: la propuesta y su cupo no se pueden unir (FR-014, FR-019, SC-008).
-- Debe fallar hasta T011.
begin;
select plan(10);

select columns_are('public', 'cupos_propuesta', array['id_anonimo_semana', 'obra_id', 'semana'],
  'FR-019: cupos_propuesta solo tiene id anónimo, obra y semana');
select ok(
  not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'cupos_propuesta'
       and (data_type like 'timestamp%' or column_name in ('propuesta_id', 'id', 'creada_en'))),
  'FR-019: cupos_propuesta no tiene hora ni referencia a la propuesta');
select ok(
  not exists (
    select 1 from pg_constraint c
     where c.contype = 'f' and c.conrelid = 'public.cupos_propuesta'::regclass
       and c.confrelid = 'public.propuestas_punto'::regclass),
  'FR-019: cupos_propuesta no apunta a propuestas_punto');
select ok(
  not exists (
    select 1 from pg_constraint c
     where c.contype = 'f' and c.conrelid = 'public.propuestas_punto'::regclass
       and c.confrelid = 'public.cupos_propuesta'::regclass),
  'FR-019: propuestas_punto no apunta a cupos_propuesta');
select ok(
  not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'propuestas_punto'
       and (column_name ~ '(^|_)(ip|token|huella|dispositivo|telefono)(_|$)' or column_name like 'id_anonimo%')),
  'FR-014: propuestas_punto no tiene identificador, token, IP ni huella');
select has_column('public', 'propuestas_punto', 'codigo_hash', 'FR-005: guarda solo el hash del código');
select hasnt_column('public', 'propuestas_punto', 'codigo', 'FR-005: no guarda el código');
select hasnt_column('public', 'cupos_propuesta', 'creada_en', 'SC-008: el cupo no tiene hora de alta');

select hasnt_column('public', 'propuestas_punto', 'id_anonimo_semana',
  'SC-008: ningún campo de propuestas_punto repite el id del cupo');
select ok(
  has_table_privilege('service_role', 'public.cupos_propuesta', 'insert')
  and not has_table_privilege('authenticated', 'public.cupos_propuesta', 'select')
  and not has_table_privilege('anon', 'public.cupos_propuesta', 'select'),
  'FR-019: solo service_role toca el cupo');

select * from finish();
rollback;

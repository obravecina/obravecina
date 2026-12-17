-- T030: revisión del servidor (002 FR-009). Una captura sin `revisada_en` no aparece
-- en la vista de la cola de moderación; `anon` no lee capturas en cuarentena.
begin;
select plan(10);

select has_column('public', 'capturas', 'revisada_en', 'capturas tiene revisada_en');
select has_view('public', 'cola_moderacion', 'existe la vista de la cola de moderación');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.capturas'::regclass),
  'capturas tiene RLS'
);

create function pg_temp.captura_cuarentena(id_anonimo text, revisada boolean)
returns uuid language plpgsql as $$
declare
  nuevo uuid;
begin
  insert into public.capturas
    (punto_id, capturada_en, modo_guia, id_anonimo_dia, estado, objeto)
  values (
    'd0000000-0000-4000-8000-000000000022',
    '2026-12-15 10:00:00-05',
    'completa',
    id_anonimo,
    'en_cuarentena',
    'cuarentena/' || gen_random_uuid()
  )
  returning id into nuevo;
  if revisada then
    update public.capturas
      set estado = 'revisada',
          revisada_en = '2026-12-15 10:01:00-05',
          version_detectores_srv = 'caras-2023mar+placas-2023mar',
          objeto = 'revisadas/' || nuevo || '.webp'
    where id = nuevo;
  end if;
  return nuevo;
end;
$$;

set local role service_role;
create temp table ids as
  select pg_temp.captura_cuarentena(repeat('q', 43), false) as sin_revisar,
         pg_temp.captura_cuarentena(repeat('r', 43), true) as revisada;

select is(
  (select count(*)::int from public.cola_moderacion
    where id = (select sin_revisar from ids)),
  0,
  'FR-009: una captura sin revisada_en no aparece en la cola de moderación'
);
select is(
  (select count(*)::int from public.cola_moderacion
    where id = (select revisada from ids)),
  1,
  'FR-009: una captura revisada sí aparece en la cola de moderación'
);
select is(
  (select count(*)::int from public.cola_moderacion where revisada_en is null),
  0,
  'FR-009: la cola no incluye ninguna captura sin revisar'
);
reset role;

set local role anon;
select throws_ok(
  $$select id from public.capturas where estado in ('en_cuarentena', 'revisada')$$,
  '42501',
  null,
  'FR-009: anon no lee capturas en cuarentena'
);
select throws_ok(
  $$select id from public.cola_moderacion$$,
  '42501',
  null,
  'FR-009: anon no lee la cola de moderación'
);
reset role;

set local role authenticated;
select throws_ok(
  $$select id from public.capturas where estado = 'en_cuarentena'$$,
  '42501',
  null,
  'FR-009: authenticated no lee capturas en cuarentena'
);
reset role;

select * from finish();
rollback;

-- 007 T011: instantánea de la página pública de cada obra (research.md D-93, D-94; data-model.md).
-- Aditiva. Sin SECURITY DEFINER. `anon` solo lee, y solo de obras activas o terminadas, sin las
-- columnas de control (`sucia`, `sucia_desde`); escribe solo `service_role`.

create table public.instantaneas_publicas (
  obra_id     uuid primary key references public.obras (id) on delete cascade,
  cui         text not null unique,
  -- Versión del formato de `datos` (empieza en 1).
  esquema     smallint not null default 1,
  -- Sube en cada regeneración: es el ETag y el control de carrera (update ... where version = $2).
  version     bigint not null default 1,
  datos       jsonb not null check (jsonb_typeof(datos) = 'object'),
  generada_en timestamptz not null,
  sucia       boolean not null default false,
  sucia_desde timestamptz,
  constraint instantaneas_publicas_sucia_coherente
    check ((sucia and sucia_desde is not null) or (not sucia and sucia_desde is null))
);

alter table public.instantaneas_publicas enable row level security;

create policy "instantaneas_publicas_select_anon" on public.instantaneas_publicas
  for select to anon
  using (
    exists (
      select 1 from public.obras o
       where o.id = instantaneas_publicas.obra_id and o.estado in ('activa', 'terminada')
    )
  );
create policy "instantaneas_publicas_insert_anon" on public.instantaneas_publicas
  for insert to anon with check ((select auth.uid()) is not null and false);
create policy "instantaneas_publicas_update_anon" on public.instantaneas_publicas
  for update to anon
  using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "instantaneas_publicas_delete_anon" on public.instantaneas_publicas
  for delete to anon using ((select auth.uid()) is not null and false);

create policy "instantaneas_publicas_select_authenticated" on public.instantaneas_publicas
  for select to authenticated using ((select auth.uid()) is not null and false);
create policy "instantaneas_publicas_insert_authenticated" on public.instantaneas_publicas
  for insert to authenticated with check ((select auth.uid()) is not null and false);
create policy "instantaneas_publicas_update_authenticated" on public.instantaneas_publicas
  for update to authenticated
  using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "instantaneas_publicas_delete_authenticated" on public.instantaneas_publicas
  for delete to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.instantaneas_publicas from public, anon, authenticated;
grant select (obra_id, cui, esquema, version, datos, generada_en)
  on public.instantaneas_publicas to anon;
grant select, insert, update, delete on public.instantaneas_publicas to service_role;

-- 006 T028: ficha oficial de la obra, de solo lectura para el panel (006/data-model.md; D-80).
-- Datos públicos que llenará la 008. Aditiva. Sin SECURITY DEFINER.

create table public.fichas_obra (
  obra_id          uuid primary key references public.obras (id),
  que_se_construye text not null check (char_length(que_se_construye) >= 1),
  ejecutor         text not null check (char_length(ejecutor) >= 1),
  monto            numeric(14, 2) not null check (monto >= 0),
  moneda           text not null default 'PEN' check (moneda ~ '^[A-Z]{3}$'),
  plazo_inicio     date not null,
  plazo_fin        date not null,
  avance_pct       numeric(5, 2) not null check (avance_pct between 0 and 100),
  fuente           text not null check (char_length(fuente) >= 1),
  datos_al         timestamptz not null,
  constraint fichas_obra_plazo check (plazo_fin >= plazo_inicio)
);

alter table public.fichas_obra enable row level security;

create policy "fichas_obra_select_anon" on public.fichas_obra for select to anon
  using ((select auth.uid()) is not null and false);
create policy "fichas_obra_insert_anon" on public.fichas_obra for insert to anon
  with check ((select auth.uid()) is not null and false);
create policy "fichas_obra_update_anon" on public.fichas_obra for update to anon
  using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "fichas_obra_delete_anon" on public.fichas_obra for delete to anon
  using ((select auth.uid()) is not null and false);

create policy "fichas_obra_select_authenticated" on public.fichas_obra for select to authenticated
  using (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = fichas_obra.obra_id
         and r.funcionario_id = (select auth.uid())
    )
  );
create policy "fichas_obra_insert_authenticated" on public.fichas_obra for insert to authenticated
  with check ((select auth.uid()) is not null and false);
create policy "fichas_obra_update_authenticated" on public.fichas_obra for update to authenticated
  using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "fichas_obra_delete_authenticated" on public.fichas_obra for delete to authenticated
  using ((select auth.uid()) is not null and false);

revoke all on public.fichas_obra from public, anon, authenticated;
grant select on public.fichas_obra to authenticated;
grant select, insert, update, delete on public.fichas_obra to service_role;

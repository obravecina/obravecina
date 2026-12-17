-- FR-022: solo resúmenes de los códigos completos del panel sobre identidad gestionada.
create table public.recuperacion_panel (
  resumen text primary key check (resumen ~ '^[a-f0-9]{64}$'),
  funcionario_id text not null references public.funcionarios(id)
);
create index recuperacion_panel_funcionario on public.recuperacion_panel(funcionario_id);
alter table public.recuperacion_panel enable row level security;
revoke all on public.recuperacion_panel from public, anon, authenticated;
grant select, insert, delete on public.recuperacion_panel to service_role;
create policy "recuperacion_panel_select_anon" on public.recuperacion_panel for select
  to anon using ((select auth.uid()) is not null and false);
create policy "recuperacion_panel_insert_anon" on public.recuperacion_panel for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "recuperacion_panel_update_anon" on public.recuperacion_panel for update
  to anon using ((select auth.uid()) is not null and false) with check ((select auth.uid()) is not null and false);
create policy "recuperacion_panel_delete_anon" on public.recuperacion_panel for delete
  to anon using ((select auth.uid()) is not null and false);
create policy "recuperacion_panel_select_authenticated" on public.recuperacion_panel for select
  to authenticated using ((select auth.uid()) is not null and false);
create policy "recuperacion_panel_insert_authenticated" on public.recuperacion_panel for insert
  to authenticated with check ((select auth.uid()) is not null and false);
create policy "recuperacion_panel_update_authenticated" on public.recuperacion_panel for update
  to authenticated using ((select auth.uid()) is not null and false) with check ((select auth.uid()) is not null and false);
create policy "recuperacion_panel_delete_authenticated" on public.recuperacion_panel for delete
  to authenticated using ((select auth.uid()) is not null and false);

-- T031: huellas de red y grupos sospechosos (003/data-model.md; D-43, D-44; FR-011, FR-012, FR-019).
-- El nombre `0011_huellas_y_grupos.sql` de tasks.md solo marca el orden (ADR 0004).
-- Compatible con el código anterior: tablas nuevas; el código desplegado todavía no las lee
-- (principio XI). Sin SECURITY DEFINER. anon no lee ni escribe.
-- Antes de las tablas, las vistas de resultados pasan a security_invoker: el lint de Amplify
-- reportó security_definer_view. anon no lee `opiniones`, así que se revoca su SELECT sobre
-- las vistas; el servidor las lee como service_role y nunca expone filas de opiniones.

alter view public.v_resultado_punto set (security_invoker = true);
alter view public.v_resultado_obra set (security_invoker = true);
alter view public.v_tendencia_semanal set (security_invoker = true);

revoke all on public.v_resultado_punto, public.v_resultado_obra, public.v_tendencia_semanal
  from anon, authenticated;
grant select on public.v_resultado_punto, public.v_resultado_obra, public.v_tendencia_semanal
  to service_role;

create table public.huellas_opinion (
  opinion_id         uuid primary key references public.opiniones (id),
  huella_red         text not null check (huella_red ~ '^[A-Za-z0-9_-]{8,128}$'),
  id_anonimo_semana  text not null check (id_anonimo_semana ~ '^[A-Za-z0-9_-]{8,128}$'),
  borrar_despues_de  timestamptz not null
);

create index huellas_opinion_vencimiento_idx on public.huellas_opinion (borrar_despues_de);

alter table public.huellas_opinion enable row level security;

revoke all on public.huellas_opinion from anon, authenticated;
grant select, insert, update, delete on public.huellas_opinion to service_role;

create table public.grupos_sospechosos (
  id            uuid primary key default gen_random_uuid(),
  punto_id      uuid not null references public.puntos_foto (id),
  dia           date not null,
  calificacion  smallint not null check (calificacion between 1 and 5),
  temas         uuid[] not null default '{}',
  cantidad      integer not null check (cantidad >= 0),
  redes         integer not null check (redes >= 0),
  telefonos     integer not null check (telefonos >= 0),
  estado        text not null default 'separado'
                  check (estado in ('separado', 'reintegrado', 'mantenido_fuera')),
  decidido_por  text,
  decidido_en   timestamptz
);

create index grupos_sospechosos_punto_dia_idx on public.grupos_sospechosos (punto_id, dia);

alter table public.grupos_sospechosos enable row level security;

create policy "grupos_select_anon" on public.grupos_sospechosos for select
  to anon using ((select auth.uid()) is not null and false);
create policy "grupos_insert_anon" on public.grupos_sospechosos for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "grupos_update_anon" on public.grupos_sospechosos for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "grupos_delete_anon" on public.grupos_sospechosos for delete
  to anon using ((select auth.uid()) is not null and false);

create policy "grupos_select_authenticated" on public.grupos_sospechosos for select
  to authenticated using (
    exists (
      select 1
        from public.puntos_foto p
        join public.obras o on o.id = p.obra_id
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where p.id = grupos_sospechosos.punto_id
         and r.funcionario_id = (select auth.uid())
    )
  );
create policy "grupos_insert_authenticated" on public.grupos_sospechosos for insert
  to authenticated with check ((select auth.uid()) is not null and false);
create policy "grupos_update_authenticated" on public.grupos_sospechosos for update
  to authenticated using (
    exists (
      select 1
        from public.puntos_foto p
        join public.obras o on o.id = p.obra_id
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where p.id = grupos_sospechosos.punto_id
         and r.funcionario_id = (select auth.uid())
    )
  )
  with check (
    estado in ('reintegrado', 'mantenido_fuera')
    and decidido_por = (select auth.uid())
    and exists (
      select 1
        from public.puntos_foto p
        join public.obras o on o.id = p.obra_id
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where p.id = grupos_sospechosos.punto_id
         and r.funcionario_id = (select auth.uid())
    )
  );
create policy "grupos_delete_authenticated" on public.grupos_sospechosos for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.grupos_sospechosos from anon, authenticated;
grant select, update on public.grupos_sospechosos to authenticated;
grant select, insert, update, delete on public.grupos_sospechosos to service_role;

-- La detección marca opiniones; el funcionario no reescribe calificación ni comentario.
grant update on public.opiniones to service_role;
grant update (estado, grupo_id) on public.opiniones to authenticated;

create policy "opiniones_update_grupo_authenticated" on public.opiniones for update
  to authenticated using (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = opiniones.obra_id
         and r.funcionario_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = opiniones.obra_id
         and r.funcionario_id = (select auth.uid())
    )
  );

alter table public.opiniones
  add constraint opiniones_grupo_fk
  foreign key (grupo_id) references public.grupos_sospechosos (id);

create function public.aplicar_decision_grupo() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if new.estado is not distinct from old.estado then
    return new;
  end if;
  if new.estado = 'reintegrado' then
    update public.opiniones
       set estado = 'valida'
     where grupo_id = new.id;
  elsif new.estado in ('mantenido_fuera', 'separado') then
    update public.opiniones
       set estado = 'separada'
     where grupo_id = new.id;
  end if;
  return new;
end;
$$;

create trigger grupos_aplicar_decision
  after update of estado on public.grupos_sospechosos
  for each row execute function public.aplicar_decision_grupo();

-- Limpieza de huellas y de la clave del día (FR-019). El cron pasa el reloj; la prueba lo adelanta.
create function public.limpiar_huellas_vencidas(ahora timestamptz) returns integer
  language plpgsql
  set search_path = ''
as $$
declare
  huellas integer;
  claves integer;
begin
  delete from public.huellas_opinion where borrar_despues_de <= ahora;
  get diagnostics huellas = row_count;
  delete from public.claves_rotativas
   where ambito = 'huella_red_dia'
     and borrar_despues_de <= ahora;
  get diagnostics claves = row_count;
  return huellas + claves;
end;
$$;

revoke all on function public.limpiar_huellas_vencidas(timestamptz) from public, anon, authenticated;
grant execute on function public.limpiar_huellas_vencidas(timestamptz) to service_role;
grant execute on function public.aplicar_decision_grupo() to authenticated, service_role;

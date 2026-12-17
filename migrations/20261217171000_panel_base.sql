-- T005: base del panel municipal (004/data-model.md; D-55 y D-56).
-- El nombre `0012_panel_base.sql` de tasks.md solo marca el orden (ADR 0004).
-- Compatible con el código anterior: tablas y columnas nuevas, que ese código no lee
-- (principio XI). No se edita migrations/20261217161000_huellas_y_grupos.sql.
-- RLS, una política por operación y rol, (select auth.uid()). Sin SECURITY DEFINER.
-- La credencial no trae el rol: las políticas lo leen de roles_funcionario.

create table public.funcionarios (
  id                     text primary key check (char_length(id) between 1 and 128),
  municipalidad_id       uuid not null references public.municipalidades (id),
  correo                 text not null check (char_length(correo) between 3 and 254),
  nombre                 text not null check (char_length(nombre) between 1 and 120),
  estado                 text not null check (estado in ('invitado', 'activo', 'de_baja')),
  es_cuenta_demostracion boolean not null default false,
  es_funcionario_prueba  boolean not null default false,
  creado_en              timestamptz not null default now(),
  unique (municipalidad_id, correo)
);

-- Una sola cuenta del botón por municipalidad (FR-024).
create unique index funcionarios_cuenta_demostracion_idx
  on public.funcionarios (municipalidad_id)
  where es_cuenta_demostracion;

create index funcionarios_municipalidad_idx on public.funcionarios (municipalidad_id);

alter table public.funcionarios enable row level security;

create policy "funcionarios_select_anon" on public.funcionarios for select
  to anon using ((select auth.uid()) is not null and false);
create policy "funcionarios_insert_anon" on public.funcionarios for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "funcionarios_update_anon" on public.funcionarios for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "funcionarios_delete_anon" on public.funcionarios for delete
  to anon using ((select auth.uid()) is not null and false);

-- El propio funcionario, o administración de su municipalidad. Invitar y dar de baja
-- los hace el servidor después de comprobar el rol; authenticated no escribe.
create policy "funcionarios_select_authenticated" on public.funcionarios for select
  to authenticated using (
    id = (select auth.uid())
    or exists (
      select 1
        from public.roles_funcionario r
       where r.municipalidad_id = funcionarios.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "funcionarios_insert_authenticated" on public.funcionarios for insert
  to authenticated with check ((select auth.uid()) is not null and false);
create policy "funcionarios_update_authenticated" on public.funcionarios for update
  to authenticated using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "funcionarios_delete_authenticated" on public.funcionarios for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.funcionarios from anon, authenticated;
grant select on public.funcionarios to authenticated;
grant select, insert, update, delete on public.funcionarios to service_role;

-- Columnas nuevas, nulas: el código anterior sigue insertando solo rol.
alter table public.roles_funcionario
  add column asignado_por text,
  add column asignado_en timestamptz;

alter table public.roles_funcionario
  add constraint roles_funcionario_asignado_por_largo
  check (asignado_por is null or char_length(asignado_por) between 1 and 128);

create table public.actividad_panel (
  funcionario_id text primary key check (char_length(funcionario_id) between 1 and 128),
  inicio         timestamptz not null,
  ultimo_uso     timestamptz not null
);

alter table public.actividad_panel enable row level security;

create policy "actividad_panel_select_anon" on public.actividad_panel for select
  to anon using ((select auth.uid()) is not null and false);
create policy "actividad_panel_insert_anon" on public.actividad_panel for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "actividad_panel_update_anon" on public.actividad_panel for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "actividad_panel_delete_anon" on public.actividad_panel for delete
  to anon using ((select auth.uid()) is not null and false);

create policy "actividad_panel_select_authenticated" on public.actividad_panel for select
  to authenticated using (funcionario_id = (select auth.uid()));
create policy "actividad_panel_insert_authenticated" on public.actividad_panel for insert
  to authenticated with check (funcionario_id = (select auth.uid()));
create policy "actividad_panel_update_authenticated" on public.actividad_panel for update
  to authenticated using (funcionario_id = (select auth.uid()))
  with check (funcionario_id = (select auth.uid()));
create policy "actividad_panel_delete_authenticated" on public.actividad_panel for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.actividad_panel from anon, authenticated;
grant select, insert, update on public.actividad_panel to authenticated;
grant select, insert, update, delete on public.actividad_panel to service_role;

create table public.auditoria (
  id               uuid primary key default gen_random_uuid(),
  municipalidad_id uuid not null references public.municipalidades (id),
  persona_id       text check (persona_id is null or char_length(persona_id) between 1 and 128),
  persona_nombre   text check (persona_nombre is null or char_length(persona_nombre) between 1 and 120),
  accion           text not null check (char_length(accion) between 1 and 80),
  elemento_tipo    text not null check (
    elemento_tipo in ('foto', 'comentario', 'grupo', 'respuesta', 'rol', 'funcionario', 'configuracion')
  ),
  elemento_id      text,
  motivo           text,
  nota_interna     text,
  detalle          jsonb not null default '{}'::jsonb,
  creada_en        timestamptz not null default now(),
  anonimizar_en    timestamptz not null
);

create index auditoria_municipalidad_idx on public.auditoria (municipalidad_id, creada_en);

alter table public.auditoria enable row level security;

create policy "auditoria_select_anon" on public.auditoria for select
  to anon using ((select auth.uid()) is not null and false);
create policy "auditoria_insert_anon" on public.auditoria for insert
  to anon with check ((select auth.uid()) is not null and false);

-- Administración de la municipalidad, o la cuenta del botón de demostración (D-56).
create policy "auditoria_select_authenticated" on public.auditoria for select
  to authenticated using (
    exists (
      select 1
        from public.roles_funcionario r
       where r.municipalidad_id = auditoria.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
    or exists (
      select 1
        from public.funcionarios f
       where f.id = (select auth.uid())
         and f.municipalidad_id = auditoria.municipalidad_id
         and f.es_cuenta_demostracion
    )
  );
create policy "auditoria_insert_authenticated" on public.auditoria for insert
  to authenticated with check ((select auth.uid()) is not null and false);

revoke all on public.auditoria from anon, authenticated;
grant select on public.auditoria to authenticated;
grant select, insert, update, delete on public.auditoria to service_role;

-- Solo-agregar. El cron anula persona_id y persona_nombre al vencer. El reinicio de
-- demostración borra filas solo de la municipalidad marcada. Sin SECURITY DEFINER.
create function public.proteger_auditoria() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if exists (
      select 1
        from public.municipalidades m
       where m.id = old.municipalidad_id
         and m.es_demostracion
    ) then
      return old;
    end if;
    raise exception 'la auditoría solo se agrega' using errcode = '42501';
  end if;

  if new.id is not distinct from old.id
     and new.municipalidad_id is not distinct from old.municipalidad_id
     and new.accion is not distinct from old.accion
     and new.elemento_tipo is not distinct from old.elemento_tipo
     and new.elemento_id is not distinct from old.elemento_id
     and new.motivo is not distinct from old.motivo
     and new.nota_interna is not distinct from old.nota_interna
     and new.detalle is not distinct from old.detalle
     and new.creada_en is not distinct from old.creada_en
     and new.anonimizar_en is not distinct from old.anonimizar_en
     and new.persona_id is null
     and new.persona_nombre is null then
    return new;
  end if;

  raise exception 'la auditoría solo se agrega' using errcode = '42501';
end;
$$;

create trigger auditoria_solo_agregar
  before update or delete on public.auditoria
  for each row execute function public.proteger_auditoria();

-- D-55: lectura sigue viendo el grupo y no lo decide. El GRANT UPDATE de authenticated
-- se queda: la política, no el grant, separa los roles.
drop policy if exists "grupos_update_authenticated" on public.grupos_sospechosos;
create policy "grupos_update_authenticated" on public.grupos_sospechosos for update
  to authenticated using (
    exists (
      select 1
        from public.puntos_foto p
        join public.obras o on o.id = p.obra_id
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where p.id = grupos_sospechosos.punto_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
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
         and r.rol in ('moderacion', 'administracion')
    )
  );

drop policy if exists "opiniones_update_grupo_authenticated" on public.opiniones;
create policy "opiniones_update_grupo_authenticated" on public.opiniones for update
  to authenticated using (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = opiniones.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  )
  with check (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = opiniones.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  );

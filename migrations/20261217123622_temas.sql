-- T003: temas configurables por municipalidad (003/data-model.md `temas`; D-47; FR-005, FR-013).
-- El nombre `0008_temas.sql` de tasks.md solo marca el orden (ADR 0004).
-- Compatible con el código anterior: tabla nueva; el código desplegado todavía no la lee
-- (principio XI). Lectura pública de los activos. Escritura de administración contra
-- `roles_funcionario`, con (select auth.uid()). anon no escribe. Sin SECURITY DEFINER.
-- La tabla de roles es mínima: la 004 la completa. El máximo de activos sale del catálogo.

create table public.roles_funcionario (
  funcionario_id   text not null check (char_length(funcionario_id) between 1 and 128),
  municipalidad_id uuid not null references public.municipalidades (id),
  rol              text not null check (rol in ('administracion', 'moderacion', 'lectura')),
  primary key (funcionario_id, municipalidad_id)
);

create index roles_funcionario_municipalidad_idx
  on public.roles_funcionario (municipalidad_id);

alter table public.roles_funcionario enable row level security;

-- Cada funcionario lee solo su propia fila. La credencial no lleva el rol (004, FR-017).
create policy "roles_funcionario_select_propio" on public.roles_funcionario for select
  to authenticated using (funcionario_id = (select auth.uid()));

grant select on public.roles_funcionario to authenticated;
grant select, insert, update, delete on public.roles_funcionario to service_role;

create table public.temas (
  id               uuid primary key default gen_random_uuid(),
  municipalidad_id uuid not null references public.municipalidades (id),
  texto_es         text not null check (char_length(texto_es) between 2 and 40),
  texto_en         text not null check (char_length(texto_en) between 2 and 40),
  orden            smallint not null,
  estado           text not null default 'activo' check (estado in ('activo', 'retirado'))
);

create index temas_municipalidad_idx on public.temas (municipalidad_id);

-- Máximo de temas activos por municipalidad (FR-005). El tope sale de
-- opinion.temas_max_activos, no de un literal (principio XIII). Sin SECURITY DEFINER.
create function public.validar_temas_activos() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  maximo integer;
  activos integer;
begin
  if new.estado is distinct from 'activo' then
    return new;
  end if;
  maximo := (public.parametro_vigente('opinion.temas_max_activos', new.municipalidad_id) #>> '{}')::integer;
  if maximo is null then
    raise exception 'opinion.temas_max_activos no tiene valor'
      using errcode = 'check_violation';
  end if;
  select count(*)::integer into activos
    from public.temas t
   where t.municipalidad_id = new.municipalidad_id
     and t.estado = 'activo'
     and t.id is distinct from new.id;
  if activos >= maximo then
    raise exception 'más temas activos que opinion.temas_max_activos'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger temas_max_activos
  before insert or update of estado, municipalidad_id on public.temas
  for each row execute function public.validar_temas_activos();

alter table public.temas enable row level security;

create policy "temas_select_anon" on public.temas for select
  to anon using (estado = 'activo');

-- Quien tiene un rol en la municipalidad ve también los retirados, para administrarlos.
create policy "temas_select_authenticated" on public.temas for select
  to authenticated using (
    estado = 'activo'
    or exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = temas.municipalidad_id
         and r.funcionario_id = (select auth.uid())
    )
  );

create policy "temas_insert_administracion" on public.temas for insert
  to authenticated with check (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = temas.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );

create policy "temas_update_administracion" on public.temas for update
  to authenticated
  using (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = temas.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  )
  with check (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = temas.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );

create policy "temas_delete_administracion" on public.temas for delete
  to authenticated using (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = temas.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );

grant select on public.temas to anon, authenticated;
grant insert, update, delete on public.temas to authenticated;
grant select, insert, update, delete on public.temas to service_role;

-- Lista base de demostración (spec, Assumptions; D-47). Solo datos inventados (principio X).
insert into public.temas (id, municipalidad_id, texto_es, texto_en, orden, estado) values
  ('d0000000-0000-4000-8000-000000000041', 'd0000000-0000-4000-8000-000000000001',
   'Polvo', 'Dust', 1, 'activo'),
  ('d0000000-0000-4000-8000-000000000042', 'd0000000-0000-4000-8000-000000000001',
   'Ruido', 'Noise', 2, 'activo'),
  ('d0000000-0000-4000-8000-000000000043', 'd0000000-0000-4000-8000-000000000001',
   'Tránsito', 'Traffic', 3, 'activo'),
  ('d0000000-0000-4000-8000-000000000044', 'd0000000-0000-4000-8000-000000000001',
   'Seguridad', 'Safety', 4, 'activo'),
  ('d0000000-0000-4000-8000-000000000045', 'd0000000-0000-4000-8000-000000000001',
   'Limpieza', 'Cleanliness', 5, 'activo'),
  ('d0000000-0000-4000-8000-000000000046', 'd0000000-0000-4000-8000-000000000001',
   'Horario de trabajo', 'Working hours', 6, 'activo'),
  ('d0000000-0000-4000-8000-000000000047', 'd0000000-0000-4000-8000-000000000001',
   'Avance', 'Progress', 7, 'activo'),
  ('d0000000-0000-4000-8000-000000000048', 'd0000000-0000-4000-8000-000000000001',
   'Accesibilidad', 'Accessibility', 8, 'activo');

-- 006 T027: canales oficiales y palabras clave agregadas (006/data-model.md; D-75, D-81).
-- Aditiva. RLS, una política por operación y rol. Sin SECURITY DEFINER.

create table public.canales_oficiales (
  id               uuid primary key default gen_random_uuid(),
  municipalidad_id uuid not null references public.municipalidades (id),
  tipo             text not null check (tipo in ('emergencia', 'denuncia', 'tema_sensible', 'general')),
  tema             text check (tema is null or tema in (
    'corrupcion', 'acoso_violencia', 'legal', 'salud', 'danos_propiedad'
  )),
  nombre_es        text not null check (char_length(nombre_es) between 1 and 120),
  nombre_en        text not null check (char_length(nombre_en) between 1 and 120),
  telefono         text check (telefono is null or telefono ~ '^[0-9+ ]{3,20}$'),
  enlace           text check (enlace is null or (enlace ~ '^https://' and char_length(enlace) <= 500)),
  orden            smallint not null default 0,
  activo           boolean not null default true,
  constraint canales_telefono_o_enlace check (telefono is not null or enlace is not null),
  constraint canales_tema_solo_sensible check ((tipo = 'tema_sensible') = (tema is not null))
);

create index canales_oficiales_municipalidad_idx
  on public.canales_oficiales (municipalidad_id, tipo, orden);

create table public.palabras_clave (
  id               uuid primary key default gen_random_uuid(),
  municipalidad_id uuid not null references public.municipalidades (id),
  termino          text not null check (char_length(termino) between 2 and 60),
  idioma           text not null check (idioma in ('es', 'en')),
  tipo             text not null check (tipo in ('sensible', 'peligro')),
  creado_por       text not null check (char_length(creado_por) between 1 and 128),
  creado_en        timestamptz not null default now(),
  retirado_en      timestamptz
);

create index palabras_clave_municipalidad_idx on public.palabras_clave (municipalidad_id)
  where retirado_en is null;

alter table public.canales_oficiales enable row level security;
alter table public.palabras_clave enable row level security;

create policy "canales_select_anon" on public.canales_oficiales for select to anon
  using ((select auth.uid()) is not null and false);
create policy "canales_insert_anon" on public.canales_oficiales for insert to anon
  with check ((select auth.uid()) is not null and false);
create policy "canales_update_anon" on public.canales_oficiales for update to anon
  using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "canales_delete_anon" on public.canales_oficiales for delete to anon
  using ((select auth.uid()) is not null and false);
create policy "palabras_clave_select_anon" on public.palabras_clave for select to anon
  using ((select auth.uid()) is not null and false);
create policy "palabras_clave_insert_anon" on public.palabras_clave for insert to anon
  with check ((select auth.uid()) is not null and false);
create policy "palabras_clave_update_anon" on public.palabras_clave for update to anon
  using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "palabras_clave_delete_anon" on public.palabras_clave for delete to anon
  using ((select auth.uid()) is not null and false);

create policy "canales_select_authenticated" on public.canales_oficiales for select to authenticated
  using (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = canales_oficiales.municipalidad_id
         and r.funcionario_id = (select auth.uid())
    )
  );
create policy "canales_insert_authenticated" on public.canales_oficiales for insert to authenticated
  with check (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = canales_oficiales.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "canales_update_authenticated" on public.canales_oficiales for update to authenticated
  using (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = canales_oficiales.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  )
  with check (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = canales_oficiales.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "canales_delete_authenticated" on public.canales_oficiales for delete to authenticated
  using ((select auth.uid()) is not null and false);

create policy "palabras_clave_select_authenticated" on public.palabras_clave for select to authenticated
  using (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = palabras_clave.municipalidad_id
         and r.funcionario_id = (select auth.uid())
    )
  );
create policy "palabras_clave_insert_authenticated" on public.palabras_clave for insert to authenticated
  with check (
    creado_por = (select auth.uid())
    and exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = palabras_clave.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "palabras_clave_update_authenticated" on public.palabras_clave for update to authenticated
  using (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = palabras_clave.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  )
  with check (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = palabras_clave.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "palabras_clave_delete_authenticated" on public.palabras_clave for delete to authenticated
  using ((select auth.uid()) is not null and false);

revoke all on public.canales_oficiales, public.palabras_clave from public, anon, authenticated;
grant select, insert on public.canales_oficiales, public.palabras_clave to authenticated;
grant update (tipo, tema, nombre_es, nombre_en, telefono, enlace, orden, activo)
  on public.canales_oficiales to authenticated;
grant update (retirado_en) on public.palabras_clave to authenticated;
grant select, insert, update, delete on public.canales_oficiales, public.palabras_clave
  to service_role;

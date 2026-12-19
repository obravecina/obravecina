-- 008 T024 (migración 8 de 9; research.md D-125): cargas de obras por CSV, procesadas por tramos
-- que dirige el panel. El archivo se guarda en `contenido` mientras se procesa y se borra al
-- terminar. Solo administración de la municipalidad; `delete` prohibido. Todas las funciones son SECURITY INVOKER.

create table public.cargas_csv (
  id                uuid primary key default gen_random_uuid(),
  municipalidad_id  uuid not null references public.municipalidades (id),
  creada_por        text not null check (char_length(creada_por) between 1 and 128),
  nombre_archivo    text not null check (char_length(nombre_archivo) between 1 and 200),
  contenido         text,
  filas_total       integer not null default 0 check (filas_total >= 0),
  filas_procesadas  integer not null default 0 check (filas_procesadas >= 0),
  aceptadas         integer not null default 0 check (aceptadas >= 0),
  sin_cambios       integer not null default 0 check (sin_cambios >= 0),
  -- Arreglo de problemas RFC 9457, cada uno con su `fila` (D-124).
  rechazos          jsonb not null default '[]'::jsonb check (jsonb_typeof(rechazos) = 'array'),
  estado            text not null default 'procesando'
    check (estado in ('procesando', 'terminada', 'fallida')),
  creada_en         timestamptz not null default now(),
  terminada_en      timestamptz,
  constraint cargas_csv_avance check (filas_procesadas <= filas_total),
  -- Mientras se procesa, el archivo está; al terminar o fallar puede borrarse.
  constraint cargas_csv_contenido_mientras_procesa check (estado <> 'procesando' or contenido is not null),
  constraint cargas_csv_terminada_coherente check ((estado = 'procesando') = (terminada_en is null))
);

create index cargas_csv_municipalidad_idx on public.cargas_csv (municipalidad_id, creada_en);

alter table public.cargas_csv enable row level security;

create policy "cargas_csv_select_anon" on public.cargas_csv for select
  to anon using ((select auth.uid()) is not null and false);
create policy "cargas_csv_insert_anon" on public.cargas_csv for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "cargas_csv_update_anon" on public.cargas_csv for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "cargas_csv_delete_anon" on public.cargas_csv for delete
  to anon using ((select auth.uid()) is not null and false);

create policy "cargas_csv_select_authenticated" on public.cargas_csv for select
  to authenticated using (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = cargas_csv.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "cargas_csv_insert_authenticated" on public.cargas_csv for insert
  to authenticated with check (
    creada_por = (select auth.uid())
    and estado = 'procesando'
    and exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = cargas_csv.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "cargas_csv_update_authenticated" on public.cargas_csv for update
  to authenticated using (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = cargas_csv.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  )
  with check (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = cargas_csv.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "cargas_csv_delete_authenticated" on public.cargas_csv for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.cargas_csv from public, anon, authenticated;
grant select on public.cargas_csv to authenticated;
grant insert (id, municipalidad_id, creada_por, nombre_archivo, contenido, filas_total, estado)
  on public.cargas_csv to authenticated;
grant update (
  contenido, filas_total, filas_procesadas, aceptadas, sin_cambios, rechazos, estado, terminada_en
) on public.cargas_csv to authenticated;
grant select, insert, update, delete on public.cargas_csv to service_role;

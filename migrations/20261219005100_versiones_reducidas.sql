-- 007 T010: versiones livianas de las fotos aprobadas (research.md D-95, D-96; data-model.md).
-- Aditiva. Sin SECURITY DEFINER. Solo `service_role` toca la tabla: la clave llega al público
-- únicamente dentro de la instantánea.

create table public.versiones_reducidas (
  captura_id uuid primary key references public.capturas (id) on delete cascade,
  -- 128 bits en base64url (22 caracteres), sin relación con el id de la captura.
  clave      text not null unique check (clave ~ '^[A-Za-z0-9_-]{22}$'),
  anchos     smallint[] not null check (cardinality(anchos) >= 1),
  creada_en  timestamptz not null default now()
);

-- La captura debe estar aprobada al insertar (FR-018: nunca se publica una foto sin aprobar).
create function public.validar_version_reducida() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.capturas c where c.id = new.captura_id and c.estado = 'aprobada'
  ) then
    raise exception 'La captura % no está aprobada', new.captura_id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger versiones_reducidas_validar
  before insert on public.versiones_reducidas
  for each row execute function public.validar_version_reducida();

alter table public.versiones_reducidas enable row level security;

create policy "versiones_reducidas_select_anon" on public.versiones_reducidas for select to anon
  using ((select auth.uid()) is not null and false);
create policy "versiones_reducidas_insert_anon" on public.versiones_reducidas for insert to anon
  with check ((select auth.uid()) is not null and false);
create policy "versiones_reducidas_update_anon" on public.versiones_reducidas for update to anon
  using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "versiones_reducidas_delete_anon" on public.versiones_reducidas for delete to anon
  using ((select auth.uid()) is not null and false);

create policy "versiones_reducidas_select_authenticated" on public.versiones_reducidas
  for select to authenticated using ((select auth.uid()) is not null and false);
create policy "versiones_reducidas_insert_authenticated" on public.versiones_reducidas
  for insert to authenticated with check ((select auth.uid()) is not null and false);
create policy "versiones_reducidas_update_authenticated" on public.versiones_reducidas
  for update to authenticated
  using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "versiones_reducidas_delete_authenticated" on public.versiones_reducidas
  for delete to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.versiones_reducidas from public, anon, authenticated;
grant select, insert, delete on public.versiones_reducidas to service_role;

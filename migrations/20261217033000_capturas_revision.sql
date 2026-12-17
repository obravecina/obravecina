-- T033: columnas y estado `revisada` de 002/data-model.md `capturas` (FR-009, FR-010, FR-016).
-- El nombre `0007_capturas_revision.sql` de tasks.md solo marca el orden (ADR 0004).
-- Compatible con el código anterior: las columnas nuevas tienen valor por defecto y se
-- conservan las transiciones `en_cuarentena → aprobada|rechazada`. Sin SECURITY DEFINER.

alter table public.capturas
  add column if not exists zonas_servidor smallint not null default 0
    check (zonas_servidor >= 0),
  add column if not exists corregida_en_servidor boolean not null default false,
  add column if not exists version_detectores_srv text
    check (
      version_detectores_srv is null
      or char_length(version_detectores_srv) between 1 and 80
    ),
  add column if not exists revisada_en timestamptz;

alter table public.capturas drop constraint if exists capturas_estado_check;
alter table public.capturas
  add constraint capturas_estado_check
  check (estado in (
    'reservada', 'en_cuarentena', 'revisada', 'aprobada', 'rechazada', 'vencida'
  ));

create or replace function public.validar_transicion_captura() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if new.estado is distinct from old.estado and not (
       (old.estado = 'reservada' and new.estado in ('en_cuarentena', 'vencida'))
    or (old.estado = 'en_cuarentena' and new.estado in ('revisada', 'aprobada', 'rechazada'))
    or (old.estado = 'revisada' and new.estado in ('aprobada', 'rechazada'))
  ) then
    raise exception 'Transición de captura no permitida: % a %', old.estado, new.estado
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create index if not exists capturas_pendientes_revision_idx
  on public.capturas (enviada_en)
  where estado = 'en_cuarentena' and revisada_en is null;

-- Una política por operación y rol. `(select auth.uid())` (principios III y XI).
-- anon y authenticated siguen sin privilegios sobre `capturas`: la API usa service_role.
-- La moderación (004) abrirá la lectura a funcionarios.
create policy "capturas_select_anon" on public.capturas for select
  to anon using ((select auth.uid()) is not null and false);
create policy "capturas_insert_anon" on public.capturas for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "capturas_update_anon" on public.capturas for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "capturas_delete_anon" on public.capturas for delete
  to anon using ((select auth.uid()) is not null and false);

create policy "capturas_select_authenticated" on public.capturas for select
  to authenticated using ((select auth.uid()) is not null and false);
create policy "capturas_insert_authenticated" on public.capturas for insert
  to authenticated with check ((select auth.uid()) is not null and false);
create policy "capturas_update_authenticated" on public.capturas for update
  to authenticated using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "capturas_delete_authenticated" on public.capturas for delete
  to authenticated using ((select auth.uid()) is not null and false);

grant update (
  estado,
  objeto,
  zonas_servidor,
  corregida_en_servidor,
  version_detectores_srv,
  revisada_en,
  placas_bajo_meta
) on public.capturas to service_role;

-- FR-009: una captura sin `revisada_en` nunca entra a la cola de moderación.
create view public.cola_moderacion
  with (security_invoker = true)
as
select
  id,
  punto_id,
  capturada_en,
  enviada_en,
  modo_guia,
  captura_manual,
  ubicacion_imprecisa,
  enviada_desde_cola,
  estado,
  objeto,
  zonas_auto,
  zonas_vecino,
  zonas_servidor,
  corregida_en_servidor,
  version_detectores_tel,
  version_detectores_srv,
  revisada_en,
  placas_bajo_meta
from public.capturas
where estado = 'revisada'
  and revisada_en is not null;

revoke all on public.cola_moderacion from anon, authenticated;
grant select on public.cola_moderacion to service_role;

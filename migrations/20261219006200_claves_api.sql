-- 008 T019 (migración 3 de 9; research.md D-113 revisada tras V-1, data-model.md `claves_api`):
-- claves de cliente de la API de obras y las dos funciones que leen su contexto. Donde la spec dice
-- `obravecina_api` se lee `anon` (`rolbypassrls = false`): la API entra por la Data API como `anon`
-- y llama a funciones `SECURITY INVOKER` que fijan el contexto de la clave con `set_config(..., true)`.
-- Solo se guarda el `sha256` de la clave; ninguna política deja leer `hash` a un funcionario.
-- RLS, una política por operación y rol, `(select auth.uid())`. Todas las funciones son SECURITY INVOKER.

create table public.claves_api (
  id               uuid primary key default gen_random_uuid(),
  municipalidad_id uuid not null references public.municipalidades (id),
  nombre           text not null check (char_length(nombre) between 1 and 80),
  -- 8 caracteres base32 (A-Z y 2-7), visibles en el panel para reconocer la clave.
  prefijo          text not null unique check (prefijo ~ '^[A-Z2-7]{8}$'),
  hash             bytea not null unique check (octet_length(hash) = 32),
  alcances         text[] not null check (
    cardinality(alcances) >= 1
    and alcances <@ array['obras:escribir', 'webhooks:suscribir']::text[]
  ),
  estado           text not null default 'activa' check (estado in ('activa', 'revocada')),
  creada_por       text not null check (char_length(creada_por) between 1 and 128),
  creada_en        timestamptz not null default now(),
  revocada_en      timestamptz,
  reemplazada_por  uuid references public.claves_api (id),
  ultimo_uso_en    timestamptz,
  constraint claves_api_revocada_coherente check ((estado = 'revocada') = (revocada_en is not null)),
  constraint claves_api_no_se_reemplaza_a_si_misma check (reemplazada_por is distinct from id)
);

create index claves_api_municipalidad_idx on public.claves_api (municipalidad_id);
create index claves_api_reemplazada_por_idx on public.claves_api (reemplazada_por)
  where reemplazada_por is not null;

-- `activa → revocada` y nada más: una clave revocada nunca vuelve a activarse.
create function public.validar_transicion_clave_api() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if old.estado = 'revocada' and new.estado is distinct from old.estado then
    raise exception 'una clave revocada no vuelve a activarse' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger claves_api_transicion
  before update of estado on public.claves_api
  for each row execute function public.validar_transicion_clave_api();

-- Contexto de la clave de la transacción actual (D-113). `guardar_obra_api` fija los dos valores
-- con `set_config(..., true)`; nadie más los puede dejar puestos entre transacciones.
create function public.api_clave_hash() returns bytea
  language sql
  stable
  security invoker
  parallel safe
  set search_path = ''
as $$
  select decode(nullif(current_setting('obravecina.clave_hash', true), ''), 'hex')
$$;

-- La municipalidad de la clave, o `null` si la clave no existe, está revocada, no tiene el alcance
-- `obras:escribir` o la municipalidad fijada no es la suya. Las políticas de `anon` en `obras` y
-- `fichas_obra` no dejan pasar nada con `null`. Lee `claves_api` con la RLS de quien llama.
create function public.api_municipalidad() returns uuid
  language sql
  stable
  security invoker
  parallel safe
  set search_path = ''
as $$
  select c.municipalidad_id
    from public.claves_api c
   where c.hash = public.api_clave_hash()
     and c.estado = 'activa'
     and 'obras:escribir' = any (c.alcances)
     and c.municipalidad_id = nullif(current_setting('obravecina.municipalidad_id', true), '')::uuid
$$;

revoke all on function public.api_clave_hash() from public, authenticated;
revoke all on function public.api_municipalidad() from public, authenticated;
grant execute on function public.api_clave_hash() to anon, service_role;
grant execute on function public.api_municipalidad() to anon, service_role;

alter table public.claves_api enable row level security;

-- `anon` solo ve la fila cuyo hash es el del contexto (la clave que llama), sin nada más.
create policy "claves_api_select_anon" on public.claves_api for select
  to anon using (
    (select auth.uid()) is null
    and hash = (select public.api_clave_hash())
  );
create policy "claves_api_insert_anon" on public.claves_api for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "claves_api_update_anon" on public.claves_api for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "claves_api_delete_anon" on public.claves_api for delete
  to anon using ((select auth.uid()) is not null and false);

-- Administración de la municipalidad ve (sin `hash`), crea y revoca las claves de la suya.
create policy "claves_api_select_authenticated" on public.claves_api for select
  to authenticated using (
    exists (
      select 1
        from public.roles_funcionario r
       where r.municipalidad_id = claves_api.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "claves_api_insert_authenticated" on public.claves_api for insert
  to authenticated with check (
    estado = 'activa'
    and creada_por = (select auth.uid())
    and exists (
      select 1
        from public.roles_funcionario r
       where r.municipalidad_id = claves_api.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "claves_api_update_authenticated" on public.claves_api for update
  to authenticated using (
    exists (
      select 1
        from public.roles_funcionario r
       where r.municipalidad_id = claves_api.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  )
  with check (
    exists (
      select 1
        from public.roles_funcionario r
       where r.municipalidad_id = claves_api.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "claves_api_delete_authenticated" on public.claves_api for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.claves_api from public, anon, authenticated;
grant select (id, municipalidad_id, alcances, estado, hash) on public.claves_api to anon;
grant select (
  id, municipalidad_id, nombre, prefijo, alcances, estado, creada_por, creada_en, revocada_en,
  reemplazada_por, ultimo_uso_en
) on public.claves_api to authenticated;
grant insert (id, municipalidad_id, nombre, prefijo, hash, alcances, estado, creada_por)
  on public.claves_api to authenticated;
grant update (estado, revocada_en, reemplazada_por) on public.claves_api to authenticated;
grant select, insert, update, delete on public.claves_api to service_role;

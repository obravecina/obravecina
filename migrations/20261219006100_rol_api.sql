-- 008 T009 (migración 2 de 9; research.md D-113, revisada tras V-1): la API de obras no usa un rol
-- propio. Amplify no deja crear roles ni asumir otro desde `amplify_admin`, así que el tráfico de
-- la API entra por la Data API como `anon` (`rolbypassrls = false`) y llama a funciones
-- `SECURITY INVOKER` que fijan el contexto de la clave con `set_config(..., true)`; las políticas
-- de `anon` en `obras` y `fichas_obra` (20261219006300) exigen ese contexto. Sin `CREATE ROLE`,
-- sin `SET ROLE` y sin `SECURITY DEFINER`. `api_clave_hash()` y `api_municipalidad()` se crean en
-- 20261219006200_claves_api.sql, después de la tabla `claves_api`.

-- Verificación idempotente: si `anon` saltara la RLS, todo el modelo dejaría de proteger.
do $$
begin
  if not exists (select from pg_roles where rolname = 'anon') then
    raise exception 'El rol anon no existe: la API de obras lo necesita (D-113)';
  end if;
  if exists (select from pg_roles where rolname = 'anon' and (rolbypassrls or rolsuper)) then
    raise exception 'El rol anon salta la RLS: la API de obras no puede usarlo (D-113)';
  end if;
end
$$;

grant usage on schema public to anon;

-- Prueba de contexto de V-1 (research.md D-113): recibe la clave en claro, fija el hash con el
-- mismo nombre que leerá `api_clave_hash()` y devuelve lo que ve la transacción. No lee tablas.
create or replace function public.verificar_contexto_api(p_clave text) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_hash text := encode(sha256(convert_to(p_clave, 'UTF8')), 'hex');
begin
  perform set_config('obravecina.clave_hash', v_hash, true);
  return jsonb_build_object(
    'rol', current_user::text,
    'salta_rls', (select rolbypassrls from pg_roles where rolname = current_user),
    'hash_fijado', current_setting('obravecina.clave_hash', true) = v_hash
  );
end
$$;

revoke all on function public.verificar_contexto_api(text) from public;
grant execute on function public.verificar_contexto_api(text) to anon, service_role;

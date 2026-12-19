-- 008 T009 (migración 2 de 9; research.md D-113, V-1): rol limitado de la API de obras.
-- La separación por municipalidad la hace la RLS, no el servidor: la API abre una transacción con
-- `set local role obravecina_api` y fija el hash de la clave con `set_config('obravecina.clave_hash',
-- …, true)`. Sin `SECURITY DEFINER`. Las funciones `api_clave_hash()` y `api_municipalidad()` se
-- crean en 20261219006200_claves_api.sql, después de la tabla `claves_api`.

do $$
begin
  if not exists (select from pg_roles where rolname = 'obravecina_api') then
    create role obravecina_api nologin noinherit nobypassrls;
  end if;

  -- Concesiones solo si el rol existe en esta instalación (stack de Amplify; PostgREST local).
  if exists (select from pg_roles where rolname = 'amplify_admin') then
    grant obravecina_api to amplify_admin with set true, inherit false;
  end if;
  if exists (select from pg_roles where rolname = 'authenticator') then
    grant obravecina_api to authenticator with set true, inherit false;
  end if;
end
$$;

grant usage on schema public to obravecina_api;

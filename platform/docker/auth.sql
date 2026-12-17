-- Esquema `auth` y roles de la plataforma, fuera de Amplify (001/research.md D-14 y D-18).
-- En Amplify estos objetos son de la plataforma: este archivo no va en migrations/.
-- auth.uid() lee el `sub` del JWT que PostgREST deja en request.jwt.claims, y devuelve `text`,
-- igual que en Amplify.

do $$
begin
  if not exists (select from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end
$$;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;

create or replace function auth.uid() returns text
  language sql
  stable
as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')
$$;

grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
-- PostgREST se conecta como postgres en el stack local y cambia al rol del JWT (D-18).
grant anon, authenticated, service_role to postgres;

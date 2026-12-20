-- 008 T023 (migración 7 de 9; research.md D-121): contador de pedidos por sujeto y minuto para los
-- límites de uso de la API. `sujeto` es un HMAC con una clave rotativa diaria o el id de la clave:
-- nunca una IP (middleware `sin-ip-en-registros`). Solo `service_role`. Todas las funciones son SECURITY INVOKER.

create table public.contadores_api (
  sujeto  bytea not null check (octet_length(sujeto) between 1 and 64),
  ventana timestamptz not null,
  cuenta  integer not null default 0 check (cuenta >= 0),
  primary key (sujeto, ventana)
);

create index contadores_api_ventana_idx on public.contadores_api (ventana);

alter table public.contadores_api enable row level security;

create policy "contadores_api_select_anon" on public.contadores_api for select
  to anon using ((select auth.uid()) is not null and false);
create policy "contadores_api_insert_anon" on public.contadores_api for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "contadores_api_update_anon" on public.contadores_api for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "contadores_api_delete_anon" on public.contadores_api for delete
  to anon using ((select auth.uid()) is not null and false);
create policy "contadores_api_select_authenticated" on public.contadores_api for select
  to authenticated using ((select auth.uid()) is not null and false);
create policy "contadores_api_insert_authenticated" on public.contadores_api for insert
  to authenticated with check ((select auth.uid()) is not null and false);
create policy "contadores_api_update_authenticated" on public.contadores_api for update
  to authenticated using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "contadores_api_delete_authenticated" on public.contadores_api for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.contadores_api from public, anon, authenticated;
grant select, insert, update, delete on public.contadores_api to service_role;

-- Suma un pedido a `(sujeto, ventana)` de forma atómica (también con llamadas concurrentes) y
-- devuelve la cuenta nueva. El servidor compara con `api.limite_*_por_min`.
create function public.contar_pedido_api(p_sujeto bytea, p_ventana timestamptz) returns integer
  language sql
  security invoker
  set search_path = ''
as $$
  insert into public.contadores_api as c (sujeto, ventana, cuenta)
  values (p_sujeto, p_ventana, 1)
  on conflict (sujeto, ventana) do update set cuenta = c.cuenta + 1
  returning c.cuenta
$$;

revoke all on function public.contar_pedido_api(bytea, timestamptz) from public, anon, authenticated;
grant execute on function public.contar_pedido_api(bytea, timestamptz) to service_role;

-- Ámbito nuevo de la clave rotativa diaria con la que se calcula `sujeto` (mismo patrón que
-- `20261219004500_casos_cupos_auditoria.sql`).
alter table public.claves_rotativas drop constraint if exists claves_rotativas_ambito_check;
alter table public.claves_rotativas
  add constraint claves_rotativas_ambito_check
  check (ambito in (
    'captura_dia', 'opinion_semana', 'propuesta_semana', 'huella_red_dia', 'caso_dia',
    'limite_api_dia'
  ));

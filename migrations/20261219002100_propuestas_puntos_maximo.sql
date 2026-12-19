-- 005 T012: máximo de puntos activos por obra y su valor por obra (005/data-model.md; D-64, D-65,
-- D-66; FR-012, FR-022, FR-026, SC-006). Aditiva; `parametro_vigente` conserva su firma.
-- Sin SECURITY DEFINER.

-- Forma de la tabla de valores por nivel de la 009, limitada a la clave de esta especificación.
create table public.valores_parametro (
  id               uuid primary key default gen_random_uuid(),
  nivel            text not null check (nivel = 'obra'),
  municipalidad_id uuid not null references public.municipalidades (id),
  obra_id          uuid references public.obras (id),
  punto_id         uuid references public.puntos_foto (id),
  clave            text not null check (clave = 'obra.puntos_max_activos'),
  valor            jsonb not null,
  cambiado_por     text not null check (char_length(cambiado_por) between 1 and 128),
  cambiado_en      timestamptz not null default now(),
  constraint valores_parametro_obra_con_nivel check (obra_id is not null),
  constraint valores_parametro_sin_punto check (punto_id is null),
  unique (nivel, obra_id, clave)
);

-- El valor está dentro del rango del catálogo y no es menor que los puntos activos (FR-026).
create function public.validar_valor_parametro() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  rango record;
  numero numeric;
  activos integer;
begin
  select d.minimo, d.maximo into rango
    from public.parametros_defecto d where d.clave = new.clave;
  if jsonb_typeof(new.valor) <> 'number' then
    raise exception 'valor no numérico para %', new.clave using errcode = 'check_violation';
  end if;
  numero := (new.valor #>> '{}')::numeric;
  if numero <> trunc(numero) or numero < rango.minimo or numero > rango.maximo then
    raise exception 'valor fuera del rango de %', new.clave using errcode = 'check_violation';
  end if;
  select count(*) into activos
    from public.puntos_foto p where p.obra_id = new.obra_id and p.estado = 'activo';
  if numero < activos then
    raise exception 'el máximo no puede ser menor que los puntos activos (%)', activos
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger valores_parametro_validar
  before insert or update of valor on public.valores_parametro
  for each row execute function public.validar_valor_parametro();

alter table public.valores_parametro enable row level security;

-- anon necesita el permiso de tabla porque `parametro_vigente` la consulta con sus permisos, pero
-- no ve ninguna fila.
create policy "valores_parametro_select_anon" on public.valores_parametro for select
  to anon using ((select auth.uid()) is not null and false);
create policy "valores_parametro_insert_anon" on public.valores_parametro for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "valores_parametro_update_anon" on public.valores_parametro for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "valores_parametro_delete_anon" on public.valores_parametro for delete
  to anon using ((select auth.uid()) is not null and false);

create policy "valores_parametro_select_authenticated" on public.valores_parametro for select
  to authenticated using (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = valores_parametro.municipalidad_id
         and r.funcionario_id = (select auth.uid())
    )
  );
create policy "valores_parametro_insert_authenticated" on public.valores_parametro for insert
  to authenticated with check (
    cambiado_por = (select auth.uid())
    and exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = valores_parametro.obra_id
         and o.municipalidad_id = valores_parametro.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "valores_parametro_update_authenticated" on public.valores_parametro for update
  to authenticated using (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = valores_parametro.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  )
  with check (
    cambiado_por = (select auth.uid())
    and exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = valores_parametro.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "valores_parametro_delete_authenticated" on public.valores_parametro for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.valores_parametro from public, anon, authenticated;
grant select on public.valores_parametro to anon;
grant select, insert on public.valores_parametro to authenticated;
grant update (valor, cambiado_por, cambiado_en) on public.valores_parametro to authenticated;
grant select, insert, update, delete on public.valores_parametro to service_role;

-- El valor por obra va antes que el defecto (D-66). La 009 sumará los demás niveles sin cambiar
-- la firma. De solo lectura y sin SECURITY DEFINER.
create or replace function public.parametro_vigente(
  p_clave text,
  p_municipalidad uuid default null,
  p_obra uuid default null,
  p_punto uuid default null
) returns jsonb
  language sql
  stable
  set search_path = ''
as $$
  select coalesce(
    (select v.valor from public.valores_parametro v
      where v.nivel = 'obra' and v.obra_id = p_obra and v.clave = p_clave),
    (select d.valor from public.parametros_defecto d where d.clave = p_clave)
  )
$$;

grant execute on function public.parametro_vigente(text, uuid, uuid, uuid)
  to anon, authenticated, service_role;

-- Moderación y administración dan de alta y activan o desactivan puntos (D-64, D-65).
create policy "puntos_foto_insert_authenticated" on public.puntos_foto for insert
  to authenticated with check (
    estado = 'activo'
    and exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = puntos_foto.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  );
create policy "puntos_foto_update_authenticated" on public.puntos_foto for update
  to authenticated using (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = puntos_foto.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  )
  with check (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = puntos_foto.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  );

grant insert on public.puntos_foto to authenticated;
grant update (estado) on public.puntos_foto to authenticated;
grant select on public.roles_funcionario to service_role;

-- SC-006: ninguna alta como `activo`, ni paso a `activo`, supera el máximo de la obra. Un cerrojo
-- de transacción por obra serializa a quienes aprueban a la vez (el cerrojo `for update` sobre
-- `obras` exigiría permiso de UPDATE, que quien decide no tiene).
create function public.validar_maximo_puntos() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  municipalidad uuid;
  maximo integer;
  activos integer;
begin
  if new.estado <> 'activo' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.estado = 'activo' then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('puntos_foto_maximo:' || new.obra_id::text, 0));

  select o.municipalidad_id into municipalidad from public.obras o where o.id = new.obra_id;
  maximo := (public.parametro_vigente('obra.puntos_max_activos', municipalidad, new.obra_id) #>> '{}')::integer;
  select count(*) into activos
    from public.puntos_foto p
   where p.obra_id = new.obra_id and p.estado = 'activo' and p.id <> new.id;
  if maximo is null or activos + 1 > maximo then
    raise exception 'La obra ya tiene el máximo de puntos activos (%)', maximo
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger puntos_foto_maximo
  before insert or update of estado on public.puntos_foto
  for each row execute function public.validar_maximo_puntos();

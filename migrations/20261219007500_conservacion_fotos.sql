-- 009 T028 (migración 6 de 7; data-model.md «Conservación de fotos»; research.md D-143; FR-019,
-- FR-020, SC-007). Aditiva. Sin privilegios de dueño y sin creación de roles; `execute` solo para
-- `service_role`.

-- ---------------------------------------------------------------------------------------------
-- obras.terminada_en: cuándo se terminó la obra (activa → terminada → activa suspende el plazo)

alter table public.obras add column terminada_en timestamptz;

create function public.obras_marcar_terminada() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.estado = 'terminada' and new.terminada_en is null then
      new.terminada_en := now();
    end if;
  elsif new.estado = 'terminada' and old.estado <> 'terminada' then
    new.terminada_en := now();
  elsif new.estado <> 'terminada' and old.estado = 'terminada' then
    new.terminada_en := null;
  end if;
  return new;
end;
$$;

create trigger obras_marcar_terminada
  before insert or update of estado on public.obras
  for each row execute function public.obras_marcar_terminada();

-- Las obras que ya estaban terminadas empiezan a contar desde esta migración.
update public.obras set terminada_en = now() where estado = 'terminada' and terminada_en is null;

-- ---------------------------------------------------------------------------------------------
-- Borrados por plazo: un conteo sin datos personales, para el aviso del time-lapse (US7-2)

create table public.borrados_por_plazo (
  id          uuid primary key default gen_random_uuid(),
  obra_id     uuid not null references public.obras (id),
  plazo       text not null check (plazo in ('cuarentena', 'tras_cierre')),
  cantidad    integer not null check (cantidad > 0),
  ejecutado_en timestamptz not null default now()
);

create index borrados_por_plazo_obra_idx on public.borrados_por_plazo (obra_id);

alter table public.borrados_por_plazo enable row level security;

create policy "borrados_por_plazo_select_anon" on public.borrados_por_plazo for select
  to anon using (
    exists (select 1 from public.obras o
             where o.id = borrados_por_plazo.obra_id and o.estado in ('activa', 'terminada'))
  );
create policy "borrados_por_plazo_select_authenticated" on public.borrados_por_plazo for select
  to authenticated using (
    exists (select 1 from public.obras o
             where o.id = borrados_por_plazo.obra_id and o.estado in ('activa', 'terminada'))
  );
create policy "borrados_por_plazo_insert_anon" on public.borrados_por_plazo for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "borrados_por_plazo_insert_authenticated" on public.borrados_por_plazo for insert
  to authenticated with check ((select auth.uid()) is not null and false);
create policy "borrados_por_plazo_update_anon" on public.borrados_por_plazo for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "borrados_por_plazo_update_authenticated" on public.borrados_por_plazo for update
  to authenticated using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "borrados_por_plazo_delete_anon" on public.borrados_por_plazo for delete
  to anon using ((select auth.uid()) is not null and false);
create policy "borrados_por_plazo_delete_authenticated" on public.borrados_por_plazo for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.borrados_por_plazo from public, anon, authenticated;
grant select on public.borrados_por_plazo to anon, authenticated;
grant select, insert on public.borrados_por_plazo to service_role;

-- ---------------------------------------------------------------------------------------------
-- Capturas vencidas por plazo (la tarea `fotos_conservacion` del cron las borra)
--
-- Sin moderar: `en_cuarentena` y `revisada` (las que están en la cola), desde `enviada_en`, con
-- `fotos.cuarentena_max_dias` de su municipalidad. Aprobadas: de obras terminadas, desde
-- `terminada_en`, con `fotos.aprobadas_tras_cierre_dias`. Ninguna de obras activas ni reabiertas.

create function public.capturas_vencidas_por_plazo(p_ahora timestamptz, p_limite integer)
  returns table (captura_id uuid, obra_id uuid, municipalidad_id uuid, plazo text, objeto text)
  language sql
  stable
  set search_path = ''
as $$
  select v.captura_id, v.obra_id, v.municipalidad_id, v.plazo, v.objeto
    from (
      select c.id as captura_id, o.id as obra_id, o.municipalidad_id, 'cuarentena'::text as plazo, c.objeto,
             c.enviada_en as desde
        from public.capturas c
        join public.puntos_foto p on p.id = c.punto_id
        join public.obras o on o.id = p.obra_id
       where c.estado in ('en_cuarentena', 'revisada')
         and c.enviada_en + make_interval(days =>
               (public.parametro_vigente('fotos.cuarentena_max_dias', o.municipalidad_id, o.id, p.id)
                 #>> '{}')::integer) <= p_ahora
      union all
      select c.id, o.id, o.municipalidad_id, 'tras_cierre'::text, c.objeto, o.terminada_en
        from public.capturas c
        join public.puntos_foto p on p.id = c.punto_id
        join public.obras o on o.id = p.obra_id
       where c.estado = 'aprobada'
         and o.estado = 'terminada'
         and o.terminada_en is not null
         and o.terminada_en + make_interval(days =>
               (public.parametro_vigente('fotos.aprobadas_tras_cierre_dias', o.municipalidad_id, o.id, p.id)
                 #>> '{}')::integer) <= p_ahora
    ) v
   order by v.desde, v.captura_id
   limit greatest(p_limite, 0)
$$;

create function public.registrar_borrado_por_plazo(
  p_obra uuid,
  p_plazo text,
  p_cantidad integer,
  p_ahora timestamptz default now()
) returns uuid
  language sql
  set search_path = ''
as $$
  insert into public.borrados_por_plazo (obra_id, plazo, cantidad, ejecutado_en)
  values (p_obra, p_plazo, p_cantidad, p_ahora)
  returning id
$$;

revoke all on function public.capturas_vencidas_por_plazo(timestamptz, integer)
  from public, anon, authenticated;
revoke all on function public.registrar_borrado_por_plazo(uuid, text, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.capturas_vencidas_por_plazo(timestamptz, integer) to service_role;
grant execute on function public.registrar_borrado_por_plazo(uuid, text, integer, timestamptz)
  to service_role;

-- ---------------------------------------------------------------------------------------------
-- "Por vencer": dos columnas al final, para que `create or replace view` siga compatible (US7-4)

create or replace view public.v_panel_cola_fotos with (security_invoker = true) as
select cm.id,
       p.obra_id,
       o.municipalidad_id,
       cm.punto_id,
       p.nombre_publico as punto_nombre,
       cm.capturada_en,
       cm.captura_manual,
       cm.ubicacion_imprecisa,
       cm.corregida_en_servidor,
       cm.objeto,
       (public.parametro_vigente('fotos.cuarentena_max_dias', o.municipalidad_id) #>> '{}')::integer as cuarentena_max_dias,
       (public.parametro_vigente('fotos.aviso_por_vencer_dias', o.municipalidad_id) #>> '{}')::integer as aviso_por_vencer_dias,
       cm.enviada_en + make_interval(days =>
         (public.parametro_vigente('fotos.cuarentena_max_dias', o.municipalidad_id) #>> '{}')::integer) as vence_en,
       now() >= cm.enviada_en + make_interval(days =>
         (public.parametro_vigente('fotos.cuarentena_max_dias', o.municipalidad_id) #>> '{}')::integer
         - (public.parametro_vigente('fotos.aviso_por_vencer_dias', o.municipalidad_id) #>> '{}')::integer) as por_vencer
  from public.cola_moderacion cm
  join public.puntos_foto p on p.id = cm.punto_id
  join public.obras o on o.id = p.obra_id;

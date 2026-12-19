-- 005 T011: propuestas de puntos de foto y su cupo semanal (005/data-model.md; D-61 a D-64, D-68, D-69).
-- Nombre `AAAAMMDDHHMMSS_propuestas_base.sql` en UTC (ADR 0004). Aditiva: no cambia tablas previas.
-- RLS, una política por operación y rol, `(select auth.uid())`. Sin SECURITY DEFINER.
-- Sin identificador del teléfono, token, IP ni huella (FR-014, FR-019).

create table public.propuestas_punto (
  id                     uuid primary key default gen_random_uuid(),
  obra_id                uuid not null references public.obras (id),
  codigo_hash            text not null unique check (codigo_hash ~ '^[A-Za-z0-9_-]{43}$'),
  secreto_subida_hash    text check (secreto_subida_hash is null or secreto_subida_hash ~ '^[A-Za-z0-9_-]{43}$'),
  estado                 text not null default 'reservada' check (estado in (
    'reservada', 'en_revision', 'aprobada', 'ajustada', 'fusionada', 'rechazada', 'vencida'
  )),
  lat                    numeric(9, 6) check (lat is null or lat between -90 and 90),
  lng                    numeric(9, 6) check (lng is null or lng between -180 and 180),
  rumbo                  smallint check (rumbo is null or rumbo between 0 and 359),
  rumbo_origen           text not null check (rumbo_origen in ('brujula', 'mapa')),
  inclinacion            smallint check (inclinacion is null or inclinacion between -90 and 90),
  motivo_vecino          text check (motivo_vecino is null or char_length(motivo_vecino) >= 1),
  capturada_en           timestamptz not null,
  objeto                 text check (
    objeto is null
    or (objeto ~ '^(cuarentena|revisadas)/[A-Za-z0-9][A-Za-z0-9._-]{0,127}$' and objeto !~ '\.\.')
  ),
  foto_estado            text not null default 'reservada' check (foto_estado in (
    'reservada', 'en_cuarentena', 'revisada', 'borrada', 'vencida', 'convertida'
  )),
  duplicado_punto_id     uuid references public.puntos_foto (id),
  duplicado_propuesta_id uuid references public.propuestas_punto (id),
  area_revisar           boolean not null default false,
  area_no_cumple         text check (area_no_cumple is null or area_no_cumple in ('dentro', 'lejos')),
  motivo_rechazo         text check (motivo_rechazo is null or motivo_rechazo in (
    'no_muestra_la_obra', 'ya_existe_punto', 'lugar_no_seguro', 'lugar_privado', 'otro'
  )),
  nota_interna           text,
  punto_id               uuid references public.puntos_foto (id),
  ajustada               boolean not null default false,
  decidida_por           text check (decidida_por is null or char_length(decidida_por) between 1 and 128),
  decidida_en            timestamptz,
  archivada_en           timestamptz,
  creada_en              timestamptz not null default now(),
  constraint propuestas_no_duplica_a_si_misma check (duplicado_propuesta_id is distinct from id),
  -- Ubicación y rumbo son obligatorios hasta que el cron archiva (D-69).
  constraint propuestas_ubicacion_hasta_archivar check (
    archivada_en is not null or (lat is not null and lng is not null and rumbo is not null)
  ),
  constraint propuestas_rechazo_con_motivo check (estado <> 'rechazada' or motivo_rechazo is not null),
  constraint propuestas_aprobada_con_punto check (
    estado not in ('aprobada', 'ajustada', 'fusionada') or punto_id is not null
  ),
  constraint propuestas_decision_con_autor check (
    estado not in ('aprobada', 'ajustada', 'fusionada', 'rechazada')
    or (decidida_por is not null and decidida_en is not null)
  )
);

create index propuestas_obra_estado_idx on public.propuestas_punto (obra_id, estado);
create index propuestas_estado_decidida_idx on public.propuestas_punto (estado, decidida_en);

-- Transiciones de data-model.md. Ningún estado final vuelve atrás. Valida también los largos que
-- salen del catálogo (principio XIII): un CHECK no puede leer otra tabla.
create function public.validar_transicion_propuesta() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  municipalidad uuid;
  maximo integer;
begin
  if tg_op = 'UPDATE' and new.estado is distinct from old.estado and not (
       (old.estado = 'reservada' and new.estado in ('en_revision', 'vencida'))
    or (old.estado = 'en_revision' and new.estado in ('aprobada', 'ajustada', 'fusionada', 'rechazada'))
  ) then
    raise exception 'Transición de propuesta no permitida: % a %', old.estado, new.estado
      using errcode = 'check_violation';
  end if;

  select o.municipalidad_id into municipalidad from public.obras o where o.id = new.obra_id;

  if new.motivo_vecino is not null
     and (tg_op = 'INSERT' or new.motivo_vecino is distinct from old.motivo_vecino) then
    maximo := (public.parametro_vigente('propuesta.motivo_max_caracteres', municipalidad, new.obra_id) #>> '{}')::integer;
    if maximo is null or char_length(new.motivo_vecino) > maximo then
      raise exception 'motivo_vecino más largo que propuesta.motivo_max_caracteres'
        using errcode = 'check_violation';
    end if;
  end if;

  if new.nota_interna is not null
     and (tg_op = 'INSERT' or new.nota_interna is distinct from old.nota_interna) then
    maximo := (public.parametro_vigente('panel.nota_rechazo_max_caracteres', municipalidad) #>> '{}')::integer;
    if maximo is null or char_length(new.nota_interna) > maximo then
      raise exception 'nota_interna más larga que panel.nota_rechazo_max_caracteres'
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

create trigger propuestas_transicion
  before insert or update of estado, motivo_vecino, nota_interna on public.propuestas_punto
  for each row execute function public.validar_transicion_propuesta();

alter table public.propuestas_punto enable row level security;

-- anon no tiene acceso: la consulta por código pasa por el servidor (D-62).
create policy "propuestas_select_anon" on public.propuestas_punto for select
  to anon using ((select auth.uid()) is not null and false);
create policy "propuestas_insert_anon" on public.propuestas_punto for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "propuestas_update_anon" on public.propuestas_punto for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "propuestas_delete_anon" on public.propuestas_punto for delete
  to anon using ((select auth.uid()) is not null and false);

-- Los tres roles de la municipalidad de la obra leen.
create policy "propuestas_select_authenticated" on public.propuestas_punto for select
  to authenticated using (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = propuestas_punto.obra_id
         and r.funcionario_id = (select auth.uid())
    )
  );

-- Solo moderación y administración deciden, desde `en_revision` hacia un estado final (D-64).
create policy "propuestas_update_authenticated" on public.propuestas_punto for update
  to authenticated using (
    estado = 'en_revision'
    and exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = propuestas_punto.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  )
  with check (
    estado in ('aprobada', 'ajustada', 'fusionada', 'rechazada')
    and decidida_por = (select auth.uid())
    and decidida_en is not null
    and exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = propuestas_punto.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  );

-- INSERT y DELETE de authenticated cerrados: el cron y el reinicio usan service_role.
create policy "propuestas_insert_authenticated" on public.propuestas_punto for insert
  to authenticated with check ((select auth.uid()) is not null and false);
create policy "propuestas_delete_authenticated" on public.propuestas_punto for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.propuestas_punto from public, anon, authenticated;
grant select on public.propuestas_punto to authenticated;
grant update (
  estado, lat, lng, rumbo, motivo_rechazo, nota_interna, punto_id, ajustada, decidida_por,
  decidida_en
) on public.propuestas_punto to authenticated;
grant select, insert, update, delete on public.propuestas_punto to service_role;
-- Los disparadores leen estos datos con los permisos de quien escribe.
grant select on public.obras, public.parametros_defecto to service_role;

-- Cupo semanal por teléfono y obra (D-61). Sin hora, sin correlativo y sin referencia a la
-- propuesta: nada une el cupo con la propuesta (FR-019). Solo service_role.
create table public.cupos_propuesta (
  id_anonimo_semana text primary key check (id_anonimo_semana ~ '^[A-Za-z0-9_-]{43}$'),
  obra_id           uuid not null references public.obras (id),
  semana            date not null
);

create index cupos_propuesta_semana_idx on public.cupos_propuesta (semana);

alter table public.cupos_propuesta enable row level security;
revoke all on public.cupos_propuesta from public, anon, authenticated;
grant select, insert, delete on public.cupos_propuesta to service_role;

-- Vista de solo lectura para el servidor. Sin el hash del código ni el del secreto de subida.
create view public.v_panel_propuestas with (security_invoker = true) as
select pr.id,
       pr.obra_id,
       o.municipalidad_id,
       pr.estado,
       pr.lat,
       pr.lng,
       pr.rumbo,
       pr.rumbo_origen,
       pr.inclinacion,
       pr.motivo_vecino,
       pr.capturada_en,
       pr.objeto,
       pr.foto_estado,
       pr.duplicado_punto_id,
       dp.nombre_publico as duplicado_punto_nombre,
       pr.duplicado_propuesta_id,
       pr.area_revisar,
       pr.area_no_cumple,
       pr.motivo_rechazo,
       pr.punto_id,
       pr.ajustada,
       pr.decidida_por,
       pr.decidida_en,
       pr.archivada_en,
       pr.creada_en,
       (public.parametro_vigente('propuesta.atrasada_dias', o.municipalidad_id, o.id) #>> '{}')::integer as atrasada_dias,
       (public.parametro_vigente('panel.nota_rechazo_max_caracteres', o.municipalidad_id) #>> '{}')::integer as nota_rechazo_max
  from public.propuestas_punto pr
  join public.obras o on o.id = pr.obra_id
  left join public.puntos_foto dp on dp.id = pr.duplicado_punto_id;

revoke all on public.v_panel_propuestas from public, anon, authenticated;
grant select on public.v_panel_propuestas to service_role;
grant select on public.puntos_foto to service_role;

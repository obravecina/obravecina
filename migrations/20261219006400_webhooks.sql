-- 008 T021 (migración 5 de 9; research.md D-109, D-115, D-118): suscripciones a eventos, cola de
-- envíos por receptor y avisos de punto sin fotos, más las columnas nuevas de `eventos_salida` y
-- las funciones que expanden, toman y cierran envíos. Ningún disparador emite eventos (D-110).
-- Donde la spec dice `obravecina_api` se lee `anon`: no tiene nada aquí. RLS, una política por
-- operación y rol, `(select auth.uid())`. Todas las funciones son SECURITY INVOKER: las funciones de envío son solo
-- para `service_role`, que salta la RLS por diseño de la plataforma.

-- ---------------------------------------------------------------------------------------------
-- eventos_salida: de qué obra y punto habla el evento, y cuándo se expandió a envíos.
-- ---------------------------------------------------------------------------------------------

alter table public.eventos_salida
  add column obra_id uuid references public.obras (id),
  add column punto_id uuid references public.puntos_foto (id),
  add column expandido_en timestamptz;

create index eventos_salida_sin_expandir_idx on public.eventos_salida (creado_en)
  where expandido_en is null;
create index eventos_salida_obra_idx on public.eventos_salida (obra_id) where obra_id is not null;
create index eventos_salida_punto_idx on public.eventos_salida (punto_id) where punto_id is not null;

-- Quien aprueba una captura o guarda un punto escribe también de qué obra y punto habla el evento.
grant insert (obra_id, punto_id) on public.eventos_salida to authenticated;

-- ---------------------------------------------------------------------------------------------
-- suscripciones_webhook
-- ---------------------------------------------------------------------------------------------

create table public.suscripciones_webhook (
  id                       uuid primary key default gen_random_uuid(),
  municipalidad_id         uuid not null references public.municipalidades (id),
  clave_id                 uuid not null references public.claves_api (id),
  url                      text not null check (url ~ '^https://' and char_length(url) <= 2048),
  tipos                    text[] not null check (
    cardinality(tipos) >= 1
    and tipos <@ array[
      'captura.aprobada', 'punto.actualizado', 'resumen.semanal', 'respuesta.publicada',
      'punto.sin_fotos'
    ]::text[]
  ),
  -- AES-256-GCM (nonce ‖ texto ‖ etiqueta), dato asociado = id (D-115). Nunca el secreto en claro.
  secreto_cifrado          bytea not null,
  secreto_anterior_cifrado bytea,
  secreto_anterior_hasta   timestamptz,
  estado                   text not null default 'activa' check (estado in ('activa', 'desactivada')),
  creada_en                timestamptz not null default now(),
  actualizada_en           timestamptz not null default now(),
  -- El secreto anterior y su plazo van juntos (rotación con doble firma, D-115).
  constraint suscripciones_webhook_rotacion_coherente check (
    (secreto_anterior_cifrado is null) = (secreto_anterior_hasta is null)
  )
);

create index suscripciones_webhook_municipalidad_idx
  on public.suscripciones_webhook (municipalidad_id, estado);
create index suscripciones_webhook_clave_idx on public.suscripciones_webhook (clave_id);

-- ---------------------------------------------------------------------------------------------
-- envios_webhook
-- ---------------------------------------------------------------------------------------------

create table public.envios_webhook (
  id                 uuid primary key default gen_random_uuid(),
  evento_id          uuid not null references public.eventos_salida (id) on delete cascade,
  suscripcion_id     uuid not null references public.suscripciones_webhook (id) on delete cascade,
  -- Copia de la municipalidad del evento, para filtrar por RLS y borrar la demostración.
  municipalidad_id   uuid not null references public.municipalidades (id),
  estado             text not null default 'pendiente'
    check (estado in ('pendiente', 'entregado', 'fallido')),
  intentos           smallint not null default 0 check (intentos >= 0),
  proximo_intento_en timestamptz not null default now(),
  -- Arriendo de `tomar_envios`: nadie más toma el envío hasta esta hora.
  bloqueado_hasta    timestamptz,
  ultimo_codigo      smallint check (ultimo_codigo is null or ultimo_codigo between 100 and 599),
  -- Nunca el cuerpo de la respuesta del receptor ni la IP resuelta.
  ultimo_motivo      text check (
    ultimo_motivo is null
    or ultimo_motivo in (
      'tiempo', 'destino_no_permitido', 'redireccion', 'red', 'suscripcion_desactivada',
      'plazo_vencido'
    )
    or ultimo_motivo ~ '^http_[0-9]{3}$'
  ),
  creado_en          timestamptz not null default now(),
  entregado_en       timestamptz,
  constraint envios_webhook_unico unique (evento_id, suscripcion_id),
  constraint envios_webhook_entregado_coherente check ((estado = 'entregado') = (entregado_en is not null))
);

create index envios_webhook_pendientes_idx on public.envios_webhook (proximo_intento_en)
  where estado = 'pendiente';
create index envios_webhook_municipalidad_idx on public.envios_webhook (municipalidad_id, estado);
create index envios_webhook_suscripcion_idx on public.envios_webhook (suscripcion_id);

-- D-118: `pendiente → entregado | pendiente | fallido`; `fallido → pendiente` (reintento manual).
-- `entregado` es final.
create function public.validar_transicion_envio() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if new.estado is distinct from old.estado and not (
       (old.estado = 'pendiente' and new.estado in ('entregado', 'fallido'))
    or (old.estado = 'fallido' and new.estado = 'pendiente')
  ) then
    raise exception 'Transición de envío no permitida: % a %', old.estado, new.estado
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger envios_webhook_transicion
  before update of estado on public.envios_webhook
  for each row execute function public.validar_transicion_envio();

-- Una suscripción desactivada no recibe envíos nuevos y sus pendientes pasan a `fallido`
-- (D-118). Corre con los permisos de quien desactiva: la política de `envios_webhook` lo admite.
create function public.suscripcion_actualizada() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  new.actualizada_en := now();
  return new;
end;
$$;

create trigger suscripciones_webhook_actualizada
  before update on public.suscripciones_webhook
  for each row execute function public.suscripcion_actualizada();

create function public.suscripcion_desactivada() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  update public.envios_webhook
     set estado = 'fallido',
         ultimo_motivo = 'suscripcion_desactivada',
         bloqueado_hasta = null
   where suscripcion_id = new.id
     and estado = 'pendiente';
  return new;
end;
$$;

create trigger suscripciones_webhook_desactivada
  after update of estado on public.suscripciones_webhook
  for each row when (old.estado = 'activa' and new.estado = 'desactivada')
  execute function public.suscripcion_desactivada();

-- ---------------------------------------------------------------------------------------------
-- avisos_punto_sin_fotos
-- ---------------------------------------------------------------------------------------------

create table public.avisos_punto_sin_fotos (
  punto_id   uuid primary key references public.puntos_foto (id) on delete cascade,
  n_aviso    integer not null check (n_aviso >= 1),
  avisado_en timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------
-- RLS por operación y rol
-- ---------------------------------------------------------------------------------------------

alter table public.suscripciones_webhook enable row level security;
alter table public.envios_webhook enable row level security;
alter table public.avisos_punto_sin_fotos enable row level security;

-- suscripciones_webhook: `anon` nada; administración lee (sin columnas de secreto) y desactiva.
create policy "suscripciones_webhook_select_anon" on public.suscripciones_webhook for select
  to anon using ((select auth.uid()) is not null and false);
create policy "suscripciones_webhook_insert_anon" on public.suscripciones_webhook for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "suscripciones_webhook_update_anon" on public.suscripciones_webhook for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "suscripciones_webhook_delete_anon" on public.suscripciones_webhook for delete
  to anon using ((select auth.uid()) is not null and false);

create policy "suscripciones_webhook_select_authenticated" on public.suscripciones_webhook
  for select to authenticated using (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = suscripciones_webhook.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "suscripciones_webhook_insert_authenticated" on public.suscripciones_webhook
  for insert to authenticated with check ((select auth.uid()) is not null and false);
create policy "suscripciones_webhook_update_authenticated" on public.suscripciones_webhook
  for update to authenticated using (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = suscripciones_webhook.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  )
  with check (
    estado = 'desactivada'
    and exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = suscripciones_webhook.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "suscripciones_webhook_delete_authenticated" on public.suscripciones_webhook
  for delete to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.suscripciones_webhook from public, anon, authenticated;
grant select (
  id, municipalidad_id, clave_id, url, tipos, estado, creada_en, actualizada_en,
  secreto_anterior_hasta
) on public.suscripciones_webhook to authenticated;
grant update (estado) on public.suscripciones_webhook to authenticated;
grant select, insert, update, delete on public.suscripciones_webhook to service_role;

-- envios_webhook: `anon` nada; administración ve los de su municipalidad y solo puede (a) pasar un
-- `fallido` a `pendiente` o (b) dejar `fallido` un pendiente de una suscripción que desactivó.
create policy "envios_webhook_select_anon" on public.envios_webhook for select
  to anon using ((select auth.uid()) is not null and false);
create policy "envios_webhook_insert_anon" on public.envios_webhook for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "envios_webhook_update_anon" on public.envios_webhook for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "envios_webhook_delete_anon" on public.envios_webhook for delete
  to anon using ((select auth.uid()) is not null and false);

create policy "envios_webhook_select_authenticated" on public.envios_webhook for select
  to authenticated using (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = envios_webhook.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "envios_webhook_insert_authenticated" on public.envios_webhook for insert
  to authenticated with check ((select auth.uid()) is not null and false);
create policy "envios_webhook_update_authenticated" on public.envios_webhook for update
  to authenticated using (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = envios_webhook.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
    and (
      estado = 'fallido'
      or (
        estado = 'pendiente'
        and exists (
          select 1 from public.suscripciones_webhook s
           where s.id = envios_webhook.suscripcion_id and s.estado = 'desactivada'
        )
      )
    )
  )
  with check (
    exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = envios_webhook.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
    and (
      estado = 'pendiente'
      or (estado = 'fallido' and ultimo_motivo = 'suscripcion_desactivada')
    )
  );
create policy "envios_webhook_delete_authenticated" on public.envios_webhook for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.envios_webhook from public, anon, authenticated;
grant select on public.envios_webhook to authenticated;
grant update (estado, proximo_intento_en, bloqueado_hasta, ultimo_motivo)
  on public.envios_webhook to authenticated;
grant select, insert, update, delete on public.envios_webhook to service_role;

-- avisos_punto_sin_fotos: `anon` nada. Moderación y administración leen y borran el aviso de un
-- punto de su municipalidad (`aprobar_captura_con_evento` lo borra al aprobar una foto).
create policy "avisos_punto_sin_fotos_select_anon" on public.avisos_punto_sin_fotos for select
  to anon using ((select auth.uid()) is not null and false);
create policy "avisos_punto_sin_fotos_insert_anon" on public.avisos_punto_sin_fotos for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "avisos_punto_sin_fotos_update_anon" on public.avisos_punto_sin_fotos for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "avisos_punto_sin_fotos_delete_anon" on public.avisos_punto_sin_fotos for delete
  to anon using ((select auth.uid()) is not null and false);

create policy "avisos_punto_sin_fotos_select_authenticated" on public.avisos_punto_sin_fotos
  for select to authenticated using (
    exists (
      select 1
        from public.puntos_foto p
        join public.obras o on o.id = p.obra_id
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where p.id = avisos_punto_sin_fotos.punto_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  );
create policy "avisos_punto_sin_fotos_insert_authenticated" on public.avisos_punto_sin_fotos
  for insert to authenticated with check ((select auth.uid()) is not null and false);
create policy "avisos_punto_sin_fotos_update_authenticated" on public.avisos_punto_sin_fotos
  for update to authenticated using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "avisos_punto_sin_fotos_delete_authenticated" on public.avisos_punto_sin_fotos
  for delete to authenticated using (
    exists (
      select 1
        from public.puntos_foto p
        join public.obras o on o.id = p.obra_id
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where p.id = avisos_punto_sin_fotos.punto_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  );

revoke all on public.avisos_punto_sin_fotos from public, anon, authenticated;
grant select, delete on public.avisos_punto_sin_fotos to authenticated;
grant select, insert, update, delete on public.avisos_punto_sin_fotos to service_role;

-- ---------------------------------------------------------------------------------------------
-- Funciones de envío (solo service_role)
-- ---------------------------------------------------------------------------------------------

-- Crea un envío por cada suscripción activa de la misma municipalidad que eligió el tipo, y marca
-- el evento como expandido. Idempotente: una segunda corrida no duplica. Devuelve los eventos
-- expandidos. `skip locked` evita que dos corridas simultáneas tomen los mismos eventos.
create function public.expandir_eventos(p_limite integer default 100) returns integer
  language plpgsql
  security invoker
  set search_path = ''
as $$
declare
  v_eventos integer;
begin
  with pendientes as (
    select e.id, e.municipalidad_id, e.tipo
      from public.eventos_salida e
     where e.expandido_en is null
     order by e.creado_en
     limit p_limite
       for update skip locked
  ),
  creados as (
    insert into public.envios_webhook (evento_id, suscripcion_id, municipalidad_id)
    select p.id, s.id, p.municipalidad_id
      from pendientes p
      join public.suscripciones_webhook s
        on s.municipalidad_id = p.municipalidad_id
       and s.estado = 'activa'
       and p.tipo = any (s.tipos)
    on conflict (evento_id, suscripcion_id) do nothing
    returning 1
  ),
  marcados as (
    update public.eventos_salida e
       set expandido_en = now()
      from pendientes p
     where e.id = p.id
    returning e.id
  )
  select count(*) into v_eventos from marcados;
  return v_eventos;
end;
$$;

-- Entrega hasta `p_limite` envíos vencidos y los arrienda hasta `p_hasta`: dos transacciones
-- concurrentes nunca reciben el mismo envío (`for update skip locked` + `bloqueado_hasta`).
create function public.tomar_envios(p_limite integer, p_hasta timestamptz)
  returns setof public.envios_webhook
  language plpgsql
  security invoker
  set search_path = ''
as $$
begin
  return query
  update public.envios_webhook e
     set bloqueado_hasta = p_hasta
    from (
      select x.id
        from public.envios_webhook x
       where x.estado = 'pendiente'
         and x.proximo_intento_en <= now()
         and (x.bloqueado_hasta is null or x.bloqueado_hasta <= now())
       order by x.proximo_intento_en
       limit p_limite
         for update skip locked
    ) t
   where e.id = t.id
  returning e.*;
end;
$$;

-- Registra el resultado de un intento (D-118) y devuelve el estado nuevo del envío:
--   · 2xx (`p_entregado`)                       → entregado;
--   · fallo con la suscripción desactivada       → fallido (suscripcion_desactivada);
--   · fallo pasadas `webhook.reintentos_max_horas` desde `creado_en` → fallido (plazo_vencido);
--   · otro fallo                                  → pendiente, con `proximo_intento_en` del servidor.
-- Devuelve `null` si el envío no existe o ya no está pendiente.
create function public.cerrar_envio(
  p_id uuid,
  p_entregado boolean,
  p_codigo smallint,
  p_motivo text,
  p_proximo timestamptz
) returns text
  language plpgsql
  security invoker
  set search_path = ''
as $$
declare
  v_envio public.envios_webhook%rowtype;
  v_horas integer;
  v_activa boolean;
  v_estado text;
begin
  select * into v_envio from public.envios_webhook where id = p_id for update;
  if not found or v_envio.estado <> 'pendiente' then
    return null;
  end if;

  if p_entregado then
    update public.envios_webhook
       set estado = 'entregado', entregado_en = now(), intentos = intentos + 1,
           ultimo_codigo = p_codigo, ultimo_motivo = null, bloqueado_hasta = null
     where id = p_id;
    return 'entregado';
  end if;

  v_horas := (public.parametro_vigente(
    'webhook.reintentos_max_horas', v_envio.municipalidad_id) #>> '{}')::integer;
  select (s.estado = 'activa') into v_activa
    from public.suscripciones_webhook s where s.id = v_envio.suscripcion_id;

  if not coalesce(v_activa, false) then
    v_estado := 'fallido';
    p_motivo := 'suscripcion_desactivada';
  elsif now() >= v_envio.creado_en + make_interval(hours => v_horas) then
    v_estado := 'fallido';
    p_motivo := 'plazo_vencido';
  else
    v_estado := 'pendiente';
  end if;

  update public.envios_webhook
     set estado = v_estado,
         intentos = intentos + 1,
         ultimo_codigo = p_codigo,
         ultimo_motivo = p_motivo,
         bloqueado_hasta = null,
         proximo_intento_en = case when v_estado = 'pendiente'
           then greatest(coalesce(p_proximo, now()), now()) else proximo_intento_en end
   where id = p_id;
  return v_estado;
end;
$$;

revoke all on function public.expandir_eventos(integer) from public, anon, authenticated;
revoke all on function public.tomar_envios(integer, timestamptz) from public, anon, authenticated;
revoke all on function public.cerrar_envio(uuid, boolean, smallint, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.expandir_eventos(integer) to service_role;
grant execute on function public.tomar_envios(integer, timestamptz) to service_role;
grant execute on function public.cerrar_envio(uuid, boolean, smallint, text, timestamptz)
  to service_role;

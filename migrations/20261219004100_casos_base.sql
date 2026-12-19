-- 006 T026: casos, respuestas y borradores (006/data-model.md; D-72, D-83, D-84, D-86).
-- Aditiva. RLS, una política por operación y rol, `(select auth.uid())`. Sin SECURITY DEFINER.
-- Sin contacto, token, IP ni id anónimo (FR-011, SC-005).

create table public.casos (
  id                      uuid primary key default gen_random_uuid(),
  obra_id                 uuid not null references public.obras (id),
  codigo_hash             text not null unique check (codigo_hash ~ '^[A-Za-z0-9_-]{43}$'),
  via                     text not null check (via in ('emergencia', 'denuncia', 'consulta')),
  pregunta                text not null check (char_length(pregunta) >= 1),
  idioma                  text not null check (idioma in ('es', 'en', 'otro')),
  marca                   text check (marca is null or marca in ('sensible', 'peligro')),
  barrera                 text check (barrera is null or barrera in ('boton', 'lista', 'indeterminado')),
  requiere_persona        boolean not null default false,
  estado                  text not null default 'abierto' check (estado in (
    'abierto', 'en_revision', 'respondido', 'atencion_personal', 'cerrado', 'archivado'
  )),
  motivo_archivo          text check (motivo_archivo is null or motivo_archivo in (
    'abusiva', 'spam', 'fuera_de_tema', 'otro'
  )),
  nota_interna            text,
  caso_anterior_id        uuid references public.casos (id) on delete set null,
  creado_en               timestamptz not null default now(),
  ultima_actualizacion_en timestamptz not null default now(),
  ultima_respuesta_en     timestamptz,
  cerrado_en              timestamptz,
  borrar_en               timestamptz,
  constraint casos_archivado_con_motivo check (estado <> 'archivado' or motivo_archivo is not null),
  constraint casos_barrera_obligatoria check (
    (marca is null and via = 'consulta') or barrera is not null
  ),
  constraint casos_requiere_persona_coherente check (
    not (marca is not null or via <> 'consulta') or requiere_persona
  ),
  constraint casos_no_es_su_anterior check (caso_anterior_id is distinct from id)
);

create index casos_obra_estado_idx on public.casos (obra_id, estado);
create index casos_borrar_en_idx on public.casos (borrar_en) where borrar_en is not null;
create index casos_respondido_idx on public.casos (ultima_respuesta_en) where estado = 'respondido';

create table public.borradores_caso (
  id             uuid primary key default gen_random_uuid(),
  caso_id        uuid not null references public.casos (id) on delete cascade,
  texto          text not null check (char_length(texto) >= 1),
  idioma         text not null check (idioma in ('es', 'en')),
  fuera_de_tema  boolean not null default false,
  modelo         text not null check (char_length(modelo) >= 1),
  prompt_version text not null check (char_length(prompt_version) >= 1),
  fuentes        jsonb not null default '[]'::jsonb,
  creado_en      timestamptz not null default now()
);

create index borradores_caso_caso_idx on public.borradores_caso (caso_id, creado_en);

create table public.respuestas_caso (
  id           uuid primary key default gen_random_uuid(),
  caso_id      uuid not null references public.casos (id) on delete cascade,
  texto        text not null check (char_length(texto) >= 1),
  idioma       text not null check (idioma in ('es', 'en')),
  origen       text not null check (origen in ('borrador', 'persona')),
  borrador_id  uuid references public.borradores_caso (id) on delete set null,
  aprobada_por text not null check (char_length(aprobada_por) between 1 and 128),
  aprobada_en  timestamptz not null default now(),
  reaccion     text check (reaccion is null or reaccion in ('me_sirvio', 'no_me_sirvio')),
  -- El borrador solo se enlaza si la respuesta salió de un borrador.
  constraint respuestas_caso_borrador_con_origen check (borrador_id is null or origen = 'borrador')
);

create index respuestas_caso_caso_idx on public.respuestas_caso (caso_id, aprobada_en);

-- Transiciones de data-model.md, retención (D-84) y largos del catálogo (principio XIII).
create function public.validar_transicion_caso() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  municipalidad uuid;
  maximo integer;
  retencion integer;
begin
  select o.municipalidad_id into municipalidad from public.obras o where o.id = new.obra_id;

  if tg_op = 'UPDATE' then
    if old.requiere_persona and not new.requiere_persona then
      raise exception 'requiere_persona nunca vuelve a false'
        using errcode = 'check_violation';
    end if;
    if new.estado is distinct from old.estado then
      if not (
           (old.estado = 'abierto' and new.estado in ('en_revision', 'respondido', 'archivado'))
        or (old.estado = 'en_revision' and new.estado in ('respondido', 'archivado'))
        or (old.estado = 'atencion_personal' and new.estado in ('respondido', 'archivado'))
        or (old.estado = 'respondido' and new.estado in ('atencion_personal', 'cerrado'))
      ) then
        raise exception 'Transición de caso no permitida: % a %', old.estado, new.estado
          using errcode = 'check_violation';
      end if;
      new.ultima_actualizacion_en := now();
      if new.estado = 'respondido' then
        new.ultima_respuesta_en := now();
      end if;
      if new.estado = 'atencion_personal' then
        new.requiere_persona := true;
      end if;
    end if;
  end if;

  -- Al cerrar o archivar: fecha de cierre y de borrado con la retención vigente (D-84).
  if new.estado in ('cerrado', 'archivado') and new.cerrado_en is null then
    retencion := (public.parametro_vigente('caso.retencion_dias', municipalidad, new.obra_id) #>> '{}')::integer;
    new.cerrado_en := now();
    new.borrar_en := new.cerrado_en + (retencion * interval '1 day');
  end if;

  if tg_op = 'INSERT' or new.pregunta is distinct from old.pregunta then
    maximo := (public.parametro_vigente('caso.pregunta_max_caracteres', municipalidad, new.obra_id) #>> '{}')::integer;
    if maximo is null or char_length(new.pregunta) > maximo then
      raise exception 'pregunta más larga que caso.pregunta_max_caracteres'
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

create trigger casos_transicion
  before insert or update on public.casos
  for each row execute function public.validar_transicion_caso();

-- Largo de la respuesta aprobada (FR-027).
create function public.validar_respuesta_caso() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  municipalidad uuid;
  maximo integer;
begin
  select o.municipalidad_id into municipalidad
    from public.casos c join public.obras o on o.id = c.obra_id
   where c.id = new.caso_id;
  maximo := (public.parametro_vigente('panel.respuesta_max_caracteres', municipalidad) #>> '{}')::integer;
  if maximo is null or char_length(new.texto) > maximo then
    raise exception 'texto más largo que panel.respuesta_max_caracteres'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger respuestas_caso_largo
  before insert or update of texto on public.respuestas_caso
  for each row execute function public.validar_respuesta_caso();

-- Nunca hay borrador para un caso sensible, de otra vía o que requiere persona (FR-010, FR-019,
-- FR-020). Rige también para service_role.
create function public.validar_borrador_caso() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if exists (
    select 1 from public.casos c
     where c.id = new.caso_id
       and (c.requiere_persona or c.marca is not null or c.via <> 'consulta')
  ) then
    raise exception 'No se genera borrador para este caso'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger borradores_caso_permitido
  before insert on public.borradores_caso
  for each row execute function public.validar_borrador_caso();

alter table public.casos enable row level security;
alter table public.respuestas_caso enable row level security;
alter table public.borradores_caso enable row level security;

-- anon: nada. Todo pasa por el servidor.
create policy "casos_select_anon" on public.casos for select to anon
  using ((select auth.uid()) is not null and false);
create policy "casos_insert_anon" on public.casos for insert to anon
  with check ((select auth.uid()) is not null and false);
create policy "casos_update_anon" on public.casos for update to anon
  using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "casos_delete_anon" on public.casos for delete to anon
  using ((select auth.uid()) is not null and false);

create policy "respuestas_caso_select_anon" on public.respuestas_caso for select to anon
  using ((select auth.uid()) is not null and false);
create policy "respuestas_caso_insert_anon" on public.respuestas_caso for insert to anon
  with check ((select auth.uid()) is not null and false);
create policy "respuestas_caso_update_anon" on public.respuestas_caso for update to anon
  using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "respuestas_caso_delete_anon" on public.respuestas_caso for delete to anon
  using ((select auth.uid()) is not null and false);

create policy "borradores_caso_select_anon" on public.borradores_caso for select to anon
  using ((select auth.uid()) is not null and false);
create policy "borradores_caso_insert_anon" on public.borradores_caso for insert to anon
  with check ((select auth.uid()) is not null and false);
create policy "borradores_caso_update_anon" on public.borradores_caso for update to anon
  using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "borradores_caso_delete_anon" on public.borradores_caso for delete to anon
  using ((select auth.uid()) is not null and false);

-- FR-028 (D-86): los tres roles leen los casos sin marca de su municipalidad; solo moderación y
-- administración leen emergencia, denuncia y los marcados.
create policy "casos_select_authenticated" on public.casos for select to authenticated
  using (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = casos.obra_id
         and r.funcionario_id = (select auth.uid())
         and (
           r.rol in ('moderacion', 'administracion')
           or not (casos.via in ('emergencia', 'denuncia') or casos.marca is not null)
         )
    )
  );

-- Moderación y administración cambian estado, motivo y nota. Lectura no escribe.
create policy "casos_update_authenticated" on public.casos for update to authenticated
  using (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = casos.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  )
  with check (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = casos.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  );
create policy "casos_insert_authenticated" on public.casos for insert to authenticated
  with check ((select auth.uid()) is not null and false);
create policy "casos_delete_authenticated" on public.casos for delete to authenticated
  using ((select auth.uid()) is not null and false);

-- Respuestas y borradores: se ven si se ve el caso (la RLS de `casos` aplica dentro).
create policy "respuestas_caso_select_authenticated" on public.respuestas_caso for select
  to authenticated using (
    exists (select 1 from public.casos c where c.id = respuestas_caso.caso_id)
  );
create policy "respuestas_caso_insert_authenticated" on public.respuestas_caso for insert
  to authenticated with check (
    aprobada_por = (select auth.uid())
    and exists (
      select 1
        from public.casos c
        join public.obras o on o.id = c.obra_id
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where c.id = respuestas_caso.caso_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  );
create policy "respuestas_caso_update_authenticated" on public.respuestas_caso for update
  to authenticated using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "respuestas_caso_delete_authenticated" on public.respuestas_caso for delete
  to authenticated using ((select auth.uid()) is not null and false);

create policy "borradores_caso_select_authenticated" on public.borradores_caso for select
  to authenticated using (
    exists (select 1 from public.casos c where c.id = borradores_caso.caso_id)
  );
create policy "borradores_caso_insert_authenticated" on public.borradores_caso for insert
  to authenticated with check ((select auth.uid()) is not null and false);
create policy "borradores_caso_update_authenticated" on public.borradores_caso for update
  to authenticated using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "borradores_caso_delete_authenticated" on public.borradores_caso for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.casos, public.respuestas_caso, public.borradores_caso
  from public, anon, authenticated;
grant select on public.casos, public.respuestas_caso, public.borradores_caso to authenticated;
grant update (estado, motivo_archivo, nota_interna) on public.casos to authenticated;
grant insert on public.respuestas_caso to authenticated;
grant select, insert, update, delete on public.casos, public.respuestas_caso, public.borradores_caso
  to service_role;
-- Los disparadores leen estos datos con los permisos de quien escribe.
grant select on public.obras, public.parametros_defecto to service_role;

-- Responder y reaccionar en una sola transacción, con los permisos de quien llama (sin
-- SECURITY DEFINER). `responder_caso` corre con la credencial del funcionario: la RLS de `casos`
-- y de `respuestas_caso` vuelve a comprobar el rol (D-86).
create function public.responder_caso(
  p_caso uuid, p_texto text, p_idioma text, p_origen text, p_borrador uuid
) returns text
  language plpgsql
  set search_path = ''
as $$
declare
  c public.casos%rowtype;
begin
  select * into c from public.casos where id = p_caso for update;
  if not found then
    return 'no_encontrado';
  end if;
  if c.estado not in ('abierto', 'en_revision', 'atencion_personal') then
    return 'estado_invalido';
  end if;
  if (p_origen = 'borrador' and (c.requiere_persona or p_borrador is null))
     or (p_origen = 'persona' and p_borrador is not null) then
    return 'no_permitido';
  end if;
  insert into public.respuestas_caso (caso_id, texto, idioma, origen, borrador_id, aprobada_por)
    values (p_caso, p_texto, p_idioma, p_origen, p_borrador, (select auth.uid()));
  update public.casos set estado = 'respondido' where id = p_caso;
  return 'ok';
end;
$$;

-- "Me sirvió" cierra el caso; "No me sirvió" lo pasa a atención personal (FR-012). Una reacción
-- por respuesta, solo sobre la última. Lo llama el servidor como servicio.
create function public.reaccionar_caso(p_hash text, p_respuesta uuid, p_reaccion text) returns text
  language plpgsql
  set search_path = ''
as $$
declare
  c public.casos%rowtype;
  r public.respuestas_caso%rowtype;
begin
  select * into c from public.casos where codigo_hash = p_hash for update;
  if not found or c.estado <> 'respondido' then
    return 'no_encontrado';
  end if;
  select * into r from public.respuestas_caso
   where caso_id = c.id order by aprobada_en desc, id desc limit 1;
  if not found or r.id <> p_respuesta then
    return 'no_encontrado';
  end if;
  if r.reaccion is not null then
    return 'ya_reaccionada';
  end if;
  update public.respuestas_caso set reaccion = p_reaccion where id = r.id;
  if p_reaccion = 'me_sirvio' then
    update public.casos set estado = 'cerrado' where id = c.id;
  else
    update public.casos set estado = 'atencion_personal', requiere_persona = true where id = c.id;
  end if;
  return 'ok';
end;
$$;

revoke all on function public.responder_caso(uuid, text, text, text, uuid) from public, anon;
revoke all on function public.reaccionar_caso(text, uuid, text) from public, anon, authenticated;
grant execute on function public.responder_caso(uuid, text, text, text, uuid)
  to authenticated, service_role;
grant execute on function public.reaccionar_caso(text, uuid, text) to service_role;

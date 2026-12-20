-- 009 T025 (migración 3 de 7; data-model.md «Operador de la instalación», «Aviso de alta de
-- operador», «Entrada de auditoría de la instalación»; research.md D-130 a D-135; FR-001, FR-002,
-- FR-005, FR-023, FR-024). Aditiva. Sin privilegios de dueño y sin creación de roles: el operador entra a la
-- base como `authenticated`, con su propia credencial, y la función `es_operador()` lee su fila
-- con los permisos de quien llama. Escribe `service_role`, solo el servidor, después de comprobar
-- la sesión.

-- ---------------------------------------------------------------------------------------------
-- Operadores

create table public.operadores (
  id                   text primary key check (char_length(id) between 1 and 128),
  correo               text not null check (char_length(correo) between 3 and 254),
  nombre               text not null check (char_length(nombre) between 1 and 120),
  estado               text not null check (estado in ('invitado', 'activo', 'de_baja')),
  -- Lo escribe el servidor tras verificar TOTP y guardar los códigos de recuperación (D-133). El
  -- reinicio de factor lo vuelve a null.
  factor_confirmado_en timestamptz,
  -- null solo para el operador que crea el comando de instalación (D-134).
  invitado_por         text references public.operadores (id),
  creado_en            timestamptz not null default now(),
  baja_en              timestamptz,
  constraint operadores_no_se_invita_solo check (invitado_por is null or invitado_por <> id),
  constraint operadores_invitado_sin_factor check (estado <> 'invitado' or factor_confirmado_en is null)
);

create unique index operadores_correo_uq on public.operadores (lower(correo));
create index operadores_invitado_por_idx on public.operadores (invitado_por);

alter table public.operadores enable row level security;

create policy "operadores_select_anon" on public.operadores for select
  to anon using ((select auth.uid()) is not null and false);
create policy "operadores_insert_anon" on public.operadores for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "operadores_update_anon" on public.operadores for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "operadores_delete_anon" on public.operadores for delete
  to anon using ((select auth.uid()) is not null and false);

-- Solo la fila propia, sin llamar a `es_operador()`: así la función no recursa (D-131).
create policy "operadores_select_authenticated" on public.operadores for select
  to authenticated using (id = (select auth.uid()));
create policy "operadores_insert_authenticated" on public.operadores for insert
  to authenticated with check ((select auth.uid()) is not null and false);
create policy "operadores_update_authenticated" on public.operadores for update
  to authenticated using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "operadores_delete_authenticated" on public.operadores for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.operadores from public, anon, authenticated;
grant select on public.operadores to authenticated;
grant select, insert, update, delete on public.operadores to service_role;

-- Un operador activo con el factor confirmado (D-131). `stable` y `security invoker`.
create function public.es_operador() returns boolean
  language sql
  stable
  set search_path = ''
as $$
  select exists (
    select 1
      from public.operadores o
     where o.id = (select auth.uid())
       and o.estado = 'activo'
       and o.factor_confirmado_en is not null
  )
$$;

revoke all on function public.es_operador() from public, anon;
grant execute on function public.es_operador() to authenticated, service_role;

-- Nunca queda la instalación sin un operador activo (FR-024, SC-008). Los disparadores no se
-- saltan: vale también para `service_role` (D-135).
create function public.operadores_ultimo_activo() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  deja_de_estar_activo boolean;
begin
  if tg_op = 'DELETE' then
    deja_de_estar_activo := old.estado = 'activo';
  else
    deja_de_estar_activo := old.estado = 'activo' and new.estado <> 'activo';
  end if;

  if deja_de_estar_activo
     and not exists (
       select 1 from public.operadores o where o.estado = 'activo' and o.id <> old.id
     ) then
    raise exception 'ultimo_operador: no se puede dar de baja al último operador activo'
      using errcode = 'check_violation';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger operadores_ultimo_activo
  before update of estado on public.operadores
  for each row execute function public.operadores_ultimo_activo();

create trigger operadores_ultimo_activo_borrado
  before delete on public.operadores
  for each row execute function public.operadores_ultimo_activo();

-- Un operador no puede ser también funcionaria, ni al revés: heredaría las políticas de funcionaria
-- y leería contenido de vecinos (D-132).
create function public.operadores_disjuntos() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if exists (select 1 from public.funcionarios f where f.id = new.id)
     or exists (select 1 from public.roles_funcionario r where r.funcionario_id = new.id) then
    raise exception 'operador_disjunto: la cuenta % ya es de una funcionaria', new.id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger operadores_disjuntos
  before insert or update of id on public.operadores
  for each row execute function public.operadores_disjuntos();

create function public.funcionarios_no_operador() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if exists (select 1 from public.operadores o where o.id = new.id) then
    raise exception 'operador_disjunto: la cuenta % ya es de un operador', new.id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger funcionarios_no_operador
  before insert or update of id on public.funcionarios
  for each row execute function public.funcionarios_no_operador();

create function public.roles_funcionario_no_operador() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if exists (select 1 from public.operadores o where o.id = new.funcionario_id) then
    raise exception 'operador_disjunto: la cuenta % ya es de un operador', new.funcionario_id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger roles_funcionario_no_operador
  before insert or update of funcionario_id on public.roles_funcionario
  for each row execute function public.roles_funcionario_no_operador();

-- ---------------------------------------------------------------------------------------------
-- Avisos de alta de operador (FR-023)

create table public.avisos_operador (
  id                uuid primary key default gen_random_uuid(),
  destinatario_id   text not null references public.operadores (id),
  operador_nuevo_id text not null references public.operadores (id),
  creado_en         timestamptz not null default now(),
  visto_en          timestamptz,
  constraint avisos_operador_otro check (destinatario_id <> operador_nuevo_id)
);

create index avisos_operador_destinatario_idx on public.avisos_operador (destinatario_id);
create index avisos_operador_nuevo_idx on public.avisos_operador (operador_nuevo_id);

-- El destinatario solo marca visto, y solo de null a una fecha.
create function public.avisos_operador_solo_visto() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if old.visto_en is not null or new.visto_en is null
     or new.id is distinct from old.id
     or new.destinatario_id is distinct from old.destinatario_id
     or new.operador_nuevo_id is distinct from old.operador_nuevo_id
     or new.creado_en is distinct from old.creado_en then
    raise exception 'el aviso solo se marca como visto, una vez' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger avisos_operador_solo_visto
  before update on public.avisos_operador
  for each row execute function public.avisos_operador_solo_visto();

alter table public.avisos_operador enable row level security;

create policy "avisos_operador_select_anon" on public.avisos_operador for select
  to anon using ((select auth.uid()) is not null and false);
create policy "avisos_operador_insert_anon" on public.avisos_operador for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "avisos_operador_update_anon" on public.avisos_operador for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "avisos_operador_delete_anon" on public.avisos_operador for delete
  to anon using ((select auth.uid()) is not null and false);

create policy "avisos_operador_select_authenticated" on public.avisos_operador for select
  to authenticated using (
    destinatario_id = (select auth.uid()) and (select public.es_operador())
  );
create policy "avisos_operador_insert_authenticated" on public.avisos_operador for insert
  to authenticated with check ((select auth.uid()) is not null and false);
create policy "avisos_operador_update_authenticated" on public.avisos_operador for update
  to authenticated using (
    destinatario_id = (select auth.uid()) and (select public.es_operador())
  )
  with check (
    destinatario_id = (select auth.uid()) and (select public.es_operador())
  );
create policy "avisos_operador_delete_authenticated" on public.avisos_operador for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.avisos_operador from public, anon, authenticated;
grant select on public.avisos_operador to authenticated;
grant update (visto_en) on public.avisos_operador to authenticated;
grant select, insert, update, delete on public.avisos_operador to service_role;

-- ---------------------------------------------------------------------------------------------
-- Auditoría de la instalación (FR-006): solo se agrega

create table public.auditoria_instalacion (
  id                 uuid primary key default gen_random_uuid(),
  -- null tras anonimizar, o en una acción del comando sin operador.
  operador_id        text check (operador_id is null or char_length(operador_id) between 1 and 128),
  operador_nombre    text check (operador_nombre is null or char_length(operador_nombre) between 1 and 120),
  accion             text not null check (char_length(accion) between 1 and 80),
  municipalidad_id   uuid references public.municipalidades (id),
  objetivo_tipo      text check (objetivo_tipo is null or char_length(objetivo_tipo) between 1 and 40),
  objetivo_id        text check (objetivo_id is null or char_length(objetivo_id) between 1 and 128),
  motivo             text check (motivo is null or char_length(motivo) between 10 and 280),
  canal_verificacion text check (
    canal_verificacion is null
    or canal_verificacion in ('telefono_institucional', 'presencial', 'oficio')
  ),
  detalle            jsonb not null default '{}'::jsonb,
  creada_en          timestamptz not null default now(),
  anonimizar_en      timestamptz not null,
  -- El motivo es obligatorio en los reinicios de factor, y el canal en el de una administradora
  -- (FR-004).
  constraint auditoria_instalacion_motivo_reinicio check (
    accion not in ('operador.factor_reiniciado', 'administradora.factor_reiniciado')
    or motivo is not null
  ),
  constraint auditoria_instalacion_canal_reinicio check (
    accion <> 'administradora.factor_reiniciado' or canal_verificacion is not null
  )
);

create index auditoria_instalacion_creada_idx on public.auditoria_instalacion (creada_en);
create index auditoria_instalacion_municipalidad_idx on public.auditoria_instalacion (municipalidad_id);

-- Igual que `proteger_auditoria` (004), pero sin la excepción de demostración: ninguna fila se
-- borra y solo se anonimiza `operador_id` y `operador_nombre`.
create function public.proteger_auditoria_instalacion() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'la auditoría de la instalación solo se agrega' using errcode = '42501';
  end if;

  if new.id is not distinct from old.id
     and new.accion is not distinct from old.accion
     and new.municipalidad_id is not distinct from old.municipalidad_id
     and new.objetivo_tipo is not distinct from old.objetivo_tipo
     and new.objetivo_id is not distinct from old.objetivo_id
     and new.motivo is not distinct from old.motivo
     and new.canal_verificacion is not distinct from old.canal_verificacion
     and new.detalle is not distinct from old.detalle
     and new.creada_en is not distinct from old.creada_en
     and new.anonimizar_en is not distinct from old.anonimizar_en
     and new.operador_id is null
     and new.operador_nombre is null then
    return new;
  end if;

  raise exception 'la auditoría de la instalación solo se agrega' using errcode = '42501';
end;
$$;

create trigger auditoria_instalacion_solo_agregar
  before update or delete on public.auditoria_instalacion
  for each row execute function public.proteger_auditoria_instalacion();

alter table public.auditoria_instalacion enable row level security;

create policy "auditoria_instalacion_select_anon" on public.auditoria_instalacion for select
  to anon using ((select auth.uid()) is not null and false);
create policy "auditoria_instalacion_insert_anon" on public.auditoria_instalacion for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "auditoria_instalacion_update_anon" on public.auditoria_instalacion for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "auditoria_instalacion_delete_anon" on public.auditoria_instalacion for delete
  to anon using ((select auth.uid()) is not null and false);

create policy "auditoria_instalacion_select_authenticated" on public.auditoria_instalacion
  for select to authenticated using ((select public.es_operador()));
create policy "auditoria_instalacion_insert_authenticated" on public.auditoria_instalacion
  for insert to authenticated with check ((select auth.uid()) is not null and false);
create policy "auditoria_instalacion_update_authenticated" on public.auditoria_instalacion
  for update to authenticated using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "auditoria_instalacion_delete_authenticated" on public.auditoria_instalacion
  for delete to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.auditoria_instalacion from public, anon, authenticated;
grant select on public.auditoria_instalacion to authenticated;
grant select, insert, update, delete on public.auditoria_instalacion to service_role;

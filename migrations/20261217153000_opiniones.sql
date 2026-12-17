-- T009: opiniones de 10 segundos (003/data-model.md `opiniones`; D-40, D-41, D-46).
-- El nombre `0009_opiniones.sql` de tasks.md solo marca el orden (ADR 0004).
-- Compatible con el código anterior: tabla nueva; el código desplegado todavía no la lee
-- (principio XI). Sin captura_id, token, IP ni huella (FR-007). anon no lee ni escribe.
-- El comentario solo lo leen funcionarios de la municipalidad de la obra, con
-- (select auth.uid()). Sin SECURITY DEFINER. grupo_id queda sin clave foránea hasta la
-- migración de grupos (US5). La vista pública de puntos gana municipalidad_id al final,
-- sin cambiar las columnas que el código anterior ya lee.

create table public.opiniones (
  id                            uuid primary key default gen_random_uuid(),
  punto_id                      uuid not null references public.puntos_foto (id),
  obra_id                       uuid not null references public.obras (id),
  semana                        date not null check (extract(isodow from semana) = 1),
  calificacion                  smallint not null check (calificacion between 1 and 5),
  temas                         uuid[] not null default '{}',
  comentario                    text,
  comentario_tuvo_ocultamiento  boolean not null default false,
  estado_comentario             text check (
                                  estado_comentario is null
                                  or estado_comentario in ('pendiente', 'aprobado', 'rechazado')
                                ),
  id_anonimo_semana             text not null unique
                                  check (id_anonimo_semana ~ '^[A-Za-z0-9_-]{8,128}$'),
  estado                        text not null default 'valida'
                                  check (estado in ('valida', 'separada')),
  grupo_id                      uuid,
  creada_en                     timestamptz not null default now()
);

create index opiniones_punto_semana_idx on public.opiniones (punto_id, semana);
create index opiniones_obra_idx on public.opiniones (obra_id);

-- Límites del catálogo y temas de la municipalidad de la obra (FR-002, FR-005). Sin SECURITY DEFINER.
create function public.validar_opinion() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  municipalidad uuid;
  max_temas integer;
  max_comentario integer;
  tema uuid;
begin
  select o.municipalidad_id into municipalidad
    from public.obras o where o.id = new.obra_id;
  if municipalidad is null then
    raise exception 'la obra de la opinión no existe' using errcode = 'check_violation';
  end if;

  max_temas := (public.parametro_vigente('opinion.temas_max_por_opinion', municipalidad) #>> '{}')::integer;
  max_comentario := (public.parametro_vigente('opinion.comentario_max_caracteres', municipalidad) #>> '{}')::integer;
  if max_temas is null or max_comentario is null then
    raise exception 'faltan parámetros de opinión' using errcode = 'check_violation';
  end if;
  if coalesce(array_length(new.temas, 1), 0) > max_temas then
    raise exception 'más temas que opinion.temas_max_por_opinion' using errcode = 'check_violation';
  end if;
  if new.comentario is not null and char_length(new.comentario) > max_comentario then
    raise exception 'comentario más largo que opinion.comentario_max_caracteres'
      using errcode = 'check_violation';
  end if;
  if new.temas is not null then
    foreach tema in array new.temas loop
      if not exists (
        select 1 from public.temas t
         where t.id = tema and t.municipalidad_id = municipalidad
      ) then
        raise exception 'tema ajeno a la municipalidad de la obra' using errcode = 'check_violation';
      end if;
    end loop;
  end if;
  return new;
end;
$$;

create trigger opiniones_validar
  before insert or update of obra_id, temas, comentario on public.opiniones
  for each row execute function public.validar_opinion();

alter table public.opiniones enable row level security;

create policy "opiniones_select_anon" on public.opiniones for select
  to anon using ((select auth.uid()) is not null and false);
create policy "opiniones_insert_anon" on public.opiniones for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "opiniones_update_anon" on public.opiniones for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "opiniones_delete_anon" on public.opiniones for delete
  to anon using ((select auth.uid()) is not null and false);

create policy "opiniones_select_authenticated" on public.opiniones for select
  to authenticated using (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = opiniones.obra_id
         and r.funcionario_id = (select auth.uid())
    )
  );
create policy "opiniones_insert_authenticated" on public.opiniones for insert
  to authenticated with check ((select auth.uid()) is not null and false);
create policy "opiniones_update_authenticated" on public.opiniones for update
  to authenticated using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "opiniones_delete_authenticated" on public.opiniones for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.opiniones from anon, authenticated;
grant select on public.opiniones to authenticated;
grant select, insert on public.opiniones to service_role;

-- municipalidad_id al final: el código anterior sigue leyendo las columnas de antes.
create or replace view public.v_puntos_publicos with (security_invoker = true) as
  select p.codigo,
         p.nombre_publico,
         p.lat,
         p.lng,
         p.radio_m,
         p.rumbo_ref,
         p.inclinacion_ref,
         p.estado,
         o.nombre as obra_nombre,
         o.estado as obra_estado,
         case when p.foto_referencia_id is null then null
              else 'reducidas/' || p.foto_referencia_id::text || '-silueta.webp'
         end as silueta_objeto,
         o.municipalidad_id
    from public.puntos_foto p
    join public.obras o on o.id = p.obra_id
   where o.estado in ('activa', 'terminada');

grant select on public.v_puntos_publicos to anon, authenticated, service_role;

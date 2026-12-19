-- 006 T029: preguntas frecuentes, un registro aparte sin vínculo con el caso (006/data-model.md;
-- FR-023 a FR-025; D-85, D-87). Aditiva. Sin SECURITY DEFINER.
-- Sin `caso_id` ni ninguna columna o llave que apunte a `casos` (FR-024, SC-008).

create table public.preguntas_frecuentes (
  id                    uuid primary key default gen_random_uuid(),
  obra_id               uuid not null references public.obras (id),
  pregunta_es           text not null check (char_length(pregunta_es) >= 1),
  respuesta_es          text not null check (char_length(respuesta_es) >= 1),
  pregunta_en           text check (pregunta_en is null or char_length(pregunta_en) >= 1),
  respuesta_en          text check (respuesta_en is null or char_length(respuesta_en) >= 1),
  texto_en_estado       text not null default 'ausente'
    check (texto_en_estado in ('ausente', 'propuesta', 'aprobada')),
  texto_en_aprobado_por text check (
    texto_en_aprobado_por is null or char_length(texto_en_aprobado_por) between 1 and 128
  ),
  estado                text not null default 'publicada' check (estado in ('publicada', 'retirada')),
  publicada_por         text not null check (char_length(publicada_por) between 1 and 128),
  publicada_en          timestamptz not null default now(),
  retirada_en           timestamptz,
  -- El inglés ausente no tiene texto; propuesto o aprobado, sí. Aprobado dice quién lo aprobó.
  constraint preguntas_frecuentes_ingles_coherente check (
    (texto_en_estado = 'ausente') = (pregunta_en is null and respuesta_en is null)
  ),
  constraint preguntas_frecuentes_ingles_aprobado check (
    texto_en_estado <> 'aprobada' or texto_en_aprobado_por is not null
  ),
  constraint preguntas_frecuentes_retirada check ((estado = 'retirada') = (retirada_en is not null))
);

create index preguntas_frecuentes_obra_idx on public.preguntas_frecuentes (obra_id, estado);

-- D-85: una pregunta frecuente no sale de un caso sensible, de emergencia ni archivado. El registro
-- no guarda el caso, así que la comprobación usa el caso que el servidor declara solo durante la
-- transacción (`obravecina.caso_origen`); `publicar_pregunta_frecuente` lo declara. Si se declara
-- uno que no cumple, el insert falla. El valor nunca se guarda.
create function public.validar_pregunta_frecuente() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  origen text := nullif(current_setting('obravecina.caso_origen', true), '');
begin
  if origen is not null and not exists (
    select 1 from public.casos c
     where c.id = origen::uuid
       and c.obra_id = new.obra_id
       and c.via = 'consulta'
       and c.marca is null
       and not c.requiere_persona
       and c.estado <> 'archivado'
  ) then
    raise exception 'Una pregunta frecuente no puede salir de un caso sensible, de emergencia o archivado'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger preguntas_frecuentes_origen
  before insert on public.preguntas_frecuentes
  for each row execute function public.validar_pregunta_frecuente();

-- Publica desde un caso sin guardar el vínculo: declara el caso para el disparador y exige una
-- respuesta aprobada. Solo service_role; devuelve el id de la pregunta frecuente.
create function public.publicar_pregunta_frecuente(
  p_caso uuid, p_pregunta_es text, p_respuesta_es text, p_por text
) returns uuid
  language plpgsql
  set search_path = ''
as $$
declare
  v_obra uuid;
  v_id uuid;
begin
  select c.obra_id into v_obra from public.casos c where c.id = p_caso;
  if v_obra is null or not exists (select 1 from public.respuestas_caso r where r.caso_id = p_caso) then
    raise exception 'El caso no existe o no tiene respuesta aprobada'
      using errcode = 'check_violation';
  end if;
  perform set_config('obravecina.caso_origen', p_caso::text, true);
  insert into public.preguntas_frecuentes (obra_id, pregunta_es, respuesta_es, publicada_por)
    values (v_obra, p_pregunta_es, p_respuesta_es, p_por)
    returning id into v_id;
  perform set_config('obravecina.caso_origen', '', true);
  return v_id;
end;
$$;

revoke all on function public.publicar_pregunta_frecuente(uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.publicar_pregunta_frecuente(uuid, text, text, text) to service_role;

alter table public.preguntas_frecuentes enable row level security;

create policy "preguntas_frecuentes_select_anon" on public.preguntas_frecuentes for select to anon
  using ((select auth.uid()) is not null and false);
create policy "preguntas_frecuentes_insert_anon" on public.preguntas_frecuentes for insert to anon
  with check ((select auth.uid()) is not null and false);
create policy "preguntas_frecuentes_update_anon" on public.preguntas_frecuentes for update to anon
  using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "preguntas_frecuentes_delete_anon" on public.preguntas_frecuentes for delete to anon
  using ((select auth.uid()) is not null and false);

create policy "preguntas_frecuentes_select_authenticated" on public.preguntas_frecuentes
  for select to authenticated using (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = preguntas_frecuentes.obra_id
         and r.funcionario_id = (select auth.uid())
    )
  );
create policy "preguntas_frecuentes_insert_authenticated" on public.preguntas_frecuentes
  for insert to authenticated with check (
    publicada_por = (select auth.uid())
    and exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = preguntas_frecuentes.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  );
create policy "preguntas_frecuentes_update_authenticated" on public.preguntas_frecuentes
  for update to authenticated using (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = preguntas_frecuentes.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  )
  with check (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = preguntas_frecuentes.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  );
create policy "preguntas_frecuentes_delete_authenticated" on public.preguntas_frecuentes
  for delete to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.preguntas_frecuentes from public, anon, authenticated;
grant select, insert on public.preguntas_frecuentes to authenticated;
grant update (pregunta_en, respuesta_en, texto_en_estado, texto_en_aprobado_por, estado, retirada_en)
  on public.preguntas_frecuentes to authenticated;
grant select, insert, update, delete on public.preguntas_frecuentes to service_role;

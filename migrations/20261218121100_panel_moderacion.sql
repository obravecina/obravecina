-- T029: columnas y políticas de moderación de fotos (004/data-model.md; FR-007 a FR-010; D-52, D-55).
-- El nombre `0013_panel_moderacion.sql` de tasks.md solo marca el orden (ADR 0004).
-- Compatible con el código anterior: columnas nuevas nulas; no se editan migraciones previas.
-- RLS, una política por operación y rol, (select auth.uid()). Sin SECURITY DEFINER.

alter table public.capturas
  add column if not exists motivo_rechazo text,
  add column if not exists nota_interna text,
  add column if not exists moderada_por text,
  add column if not exists moderada_en timestamptz;

alter table public.capturas drop constraint if exists capturas_motivo_rechazo_check;
alter table public.capturas
  add constraint capturas_motivo_rechazo_check
  check (
    motivo_rechazo is null
    or motivo_rechazo in (
      'no_muestra_la_obra',
      'datos_personales_visibles',
      'contenido_inapropiado',
      'duplicada',
      'borrosa_o_mal_encuadrada'
    )
  );

alter table public.capturas drop constraint if exists capturas_moderada_por_largo;
alter table public.capturas
  add constraint capturas_moderada_por_largo
  check (moderada_por is null or char_length(moderada_por) between 1 and 128);

-- Transición `aprobada -> retirada` (004/data-model.md) y validación del largo de `nota_interna`.
alter table public.capturas drop constraint if exists capturas_estado_check;
alter table public.capturas
  add constraint capturas_estado_check
  check (estado in (
    'reservada', 'en_cuarentena', 'revisada', 'aprobada', 'rechazada', 'retirada', 'vencida'
  ));

create or replace function public.validar_transicion_captura() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  municipalidad uuid;
  max_nota integer;
begin
  if new.estado is distinct from old.estado and not (
       (old.estado = 'reservada' and new.estado in ('en_cuarentena', 'vencida'))
    or (old.estado = 'en_cuarentena' and new.estado in ('revisada', 'aprobada', 'rechazada'))
    or (old.estado = 'revisada' and new.estado in ('aprobada', 'rechazada'))
    or (old.estado = 'aprobada' and new.estado = 'retirada')
  ) then
    raise exception 'Transición de captura no permitida: % a %', old.estado, new.estado
      using errcode = 'check_violation';
  end if;

  if new.nota_interna is not null and new.nota_interna is distinct from old.nota_interna then
    select o.municipalidad_id into municipalidad
      from public.puntos_foto p
      join public.obras o on o.id = p.obra_id
     where p.id = new.punto_id;
    max_nota := (
      public.parametro_vigente('panel.nota_rechazo_max_caracteres', municipalidad) #>> '{}'
    )::integer;
    if max_nota is null or char_length(new.nota_interna) > max_nota then
      raise exception 'nota_interna más larga que panel.nota_rechazo_max_caracteres'
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists capturas_transicion on public.capturas;
create trigger capturas_transicion
  before update of estado, nota_interna on public.capturas
  for each row execute function public.validar_transicion_captura();

-- D-55: lectura ve capturas revisadas de su municipalidad; solo moderacion y administracion
-- actualizan una captura revisada. La fila recién moderada por el mismo funcionario sigue
-- visible para él para permitir UPDATE ... RETURNING sin violar RLS.
drop policy if exists "capturas_select_authenticated" on public.capturas;
create policy "capturas_select_authenticated" on public.capturas for select
  to authenticated using (
    (
      (estado = 'revisada' and revisada_en is not null)
      or (estado in ('aprobada', 'rechazada', 'retirada') and moderada_por = (select auth.uid()))
    )
    and exists (
      select 1
        from public.puntos_foto p
        join public.obras o on o.id = p.obra_id
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where p.id = capturas.punto_id
         and r.funcionario_id = (select auth.uid())
    )
  );

drop policy if exists "capturas_update_authenticated" on public.capturas;
create policy "capturas_update_authenticated" on public.capturas for update
  to authenticated using (
    estado = 'revisada'
    and revisada_en is not null
    and exists (
      select 1
        from public.puntos_foto p
        join public.obras o on o.id = p.obra_id
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where p.id = capturas.punto_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  )
  with check (
    estado in ('aprobada', 'rechazada')
    and moderada_por = (select auth.uid())
    and moderada_en is not null
    and (estado <> 'rechazada' or motivo_rechazo is not null)
    and exists (
      select 1
        from public.puntos_foto p
        join public.obras o on o.id = p.obra_id
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where p.id = capturas.punto_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  );

grant select on public.capturas to authenticated;
grant update (estado, objeto, motivo_rechazo, nota_interna, moderada_por, moderada_en)
  on public.capturas to authenticated;
grant update (motivo_rechazo, nota_interna, moderada_por, moderada_en)
  on public.capturas to service_role;

-- FR-009: moderacion y administracion también deciden `opiniones.estado_comentario` (D-55).
-- La política `opiniones_update_grupo_authenticated` ya restringe por rol y municipalidad.
grant update (estado_comentario) on public.opiniones to authenticated;

-- Vistas de solo lectura para el servidor (FR-007 a FR-010, FR-037). security_invoker = true.
create view public.v_panel_cola_fotos with (security_invoker = true) as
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
       (public.parametro_vigente('fotos.aviso_por_vencer_dias', o.municipalidad_id) #>> '{}')::integer as aviso_por_vencer_dias
  from public.cola_moderacion cm
  join public.puntos_foto p on p.id = cm.punto_id
  join public.obras o on o.id = p.obra_id;

revoke all on public.v_panel_cola_fotos from public, anon, authenticated;
grant select on public.v_panel_cola_fotos to service_role;

create view public.v_panel_captura with (security_invoker = true) as
select c.id,
       p.obra_id,
       o.municipalidad_id,
       c.punto_id,
       c.estado,
       c.objeto,
       c.revisada_en,
       (public.parametro_vigente('panel.nota_rechazo_max_caracteres', o.municipalidad_id) #>> '{}')::integer as nota_rechazo_max
  from public.capturas c
  join public.puntos_foto p on p.id = c.punto_id
  join public.obras o on o.id = p.obra_id;

revoke all on public.v_panel_captura from public, anon, authenticated;
grant select on public.v_panel_captura to service_role;

-- Los comentarios no entran a ninguna vista de `public` (003 FR-009, comentarios.test.sql):
-- el servidor los lee directo desde `public.opiniones` verificando la municipalidad por obra.

create view public.v_panel_grupo with (security_invoker = true) as
select g.id,
       p.obra_id,
       o.municipalidad_id,
       g.estado
  from public.grupos_sospechosos g
  join public.puntos_foto p on p.id = g.punto_id
  join public.obras o on o.id = p.obra_id;

revoke all on public.v_panel_grupo from public, anon, authenticated;
grant select on public.v_panel_grupo to service_role;

-- T043 (US5): respuestas «nos dijeron, hicimos» y cola de salida (004/data-model.md; FR-012,
-- FR-013, FR-028, FR-029, FR-030, FR-036; D-53, D-55).
-- El nombre `0014_panel_respuestas.sql` de tasks.md solo marca el orden (ADR 0004).
-- Compatible con el código anterior: tablas y una columna nueva, con valor por defecto, que ese
-- código no lee (principio XI). No se edita ninguna migración aplicada.
-- RLS, una política por operación y rol, (select auth.uid()). Sin SECURITY DEFINER.

-- FR-028: la municipalidad elige si publica también en inglés. Apagada por defecto; activa en la
-- municipalidad de demostración.
alter table public.municipalidades
  add column publicar_en_ingles boolean not null default false;

update public.municipalidades set publicar_en_ingles = true where es_demostracion;

create table public.respuestas (
  id                    uuid primary key default gen_random_uuid(),
  obra_id               uuid not null references public.obras (id),
  texto_es              text not null check (char_length(texto_es) >= 1),
  texto_en              text check (texto_en is null or char_length(texto_en) >= 1),
  texto_en_estado       text not null default 'ausente'
    check (texto_en_estado in ('ausente', 'propuesta', 'aprobada')),
  texto_en_aprobada_por text check (
    texto_en_aprobada_por is null or char_length(texto_en_aprobada_por) between 1 and 128
  ),
  estado                text not null default 'borrador'
    check (estado in ('borrador', 'publicada', 'retirada')),
  editada               boolean not null default false,
  publicada_en          timestamptz,
  retirada_en           timestamptz,
  motivo_retiro         text check (motivo_retiro is null or char_length(motivo_retiro) between 1 and 280),
  creada_por            text not null check (char_length(creada_por) between 1 and 128),
  cita_opinion_id       uuid references public.opiniones (id),
  cita_fragmento        text check (cita_fragmento is null or char_length(cita_fragmento) >= 1),
  captura_id            uuid references public.capturas (id),
  creada_en             timestamptz not null default now(),
  -- El inglés ausente no tiene texto; propuesto o aprobado, sí. Aprobado dice quién lo aprobó.
  constraint respuestas_ingles_coherente check (
    (texto_en_estado = 'ausente') = (texto_en is null)
  ),
  constraint respuestas_ingles_aprobado check (
    texto_en_estado <> 'aprobada' or texto_en_aprobada_por is not null
  ),
  constraint respuestas_estado_coherente check (
    (estado = 'borrador' and publicada_en is null and retirada_en is null)
    or (estado = 'publicada' and publicada_en is not null and retirada_en is null)
    or (estado = 'retirada' and publicada_en is not null and retirada_en is not null
        and motivo_retiro is not null)
  ),
  constraint respuestas_cita_completa check ((cita_opinion_id is null) = (cita_fragmento is null))
);

create index respuestas_obra_idx on public.respuestas (obra_id, creada_en);

-- Largos con el catálogo (principio XIII) y transiciones de D-53. Sin SECURITY DEFINER.
create function public.validar_respuesta() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  municipalidad uuid;
  max_respuesta integer;
  max_cita integer;
begin
  if tg_op = 'UPDATE' then
    if old.estado = 'retirada' then
      raise exception 'una respuesta retirada no cambia' using errcode = 'check_violation';
    end if;
    if new.estado is distinct from old.estado and not (
         (old.estado = 'borrador' and new.estado = 'publicada')
      or (old.estado = 'publicada' and new.estado = 'retirada')
    ) then
      raise exception 'Transición de respuesta no permitida: % a %', old.estado, new.estado
        using errcode = 'check_violation';
    end if;
    if new.obra_id is distinct from old.obra_id or new.creada_por is distinct from old.creada_por then
      raise exception 'la obra y quien creó la respuesta no cambian' using errcode = 'check_violation';
    end if;
    if old.publicada_en is not null and new.publicada_en is distinct from old.publicada_en then
      raise exception 'publicada_en no se mueve al editar' using errcode = 'check_violation';
    end if;
  end if;

  select o.municipalidad_id into municipalidad from public.obras o where o.id = new.obra_id;
  max_respuesta := (
    public.parametro_vigente('panel.respuesta_max_caracteres', municipalidad) #>> '{}'
  )::integer;
  max_cita := (
    public.parametro_vigente('opinion.comentario_max_caracteres', municipalidad) #>> '{}'
  )::integer;
  if char_length(new.texto_es) > max_respuesta
     or (new.texto_en is not null and char_length(new.texto_en) > max_respuesta) then
    raise exception 'texto más largo que panel.respuesta_max_caracteres'
      using errcode = 'check_violation';
  end if;
  if new.cita_fragmento is not null and char_length(new.cita_fragmento) > max_cita then
    raise exception 'cita más larga que opinion.comentario_max_caracteres'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger respuestas_validar
  before insert or update on public.respuestas
  for each row execute function public.validar_respuesta();

alter table public.respuestas enable row level security;

-- La página pública (anon) solo ve lo publicado, y sin quién lo creó (FR-012).
create policy "respuestas_select_anon" on public.respuestas for select
  to anon using (estado = 'publicada');
create policy "respuestas_insert_anon" on public.respuestas for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "respuestas_update_anon" on public.respuestas for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "respuestas_delete_anon" on public.respuestas for delete
  to anon using ((select auth.uid()) is not null and false);

-- Los tres roles de la municipalidad ven las respuestas; moderación y administración escriben.
create policy "respuestas_select_authenticated" on public.respuestas for select
  to authenticated using (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = respuestas.obra_id
         and r.funcionario_id = (select auth.uid())
    )
  );
create policy "respuestas_insert_authenticated" on public.respuestas for insert
  to authenticated with check (
    estado = 'borrador'
    and creada_por = (select auth.uid())
    and exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = respuestas.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  );
create policy "respuestas_update_authenticated" on public.respuestas for update
  to authenticated using (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = respuestas.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  )
  with check (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = respuestas.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  );
create policy "respuestas_delete_authenticated" on public.respuestas for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.respuestas from anon, authenticated;
grant select (
  id, obra_id, texto_es, texto_en, texto_en_estado, estado, editada, publicada_en,
  cita_fragmento, captura_id
) on public.respuestas to anon;
grant select on public.respuestas to authenticated;
grant insert (id, obra_id, texto_es, cita_opinion_id, cita_fragmento, captura_id, creada_por, creada_en)
  on public.respuestas to authenticated;
grant update (
  texto_es, texto_en, texto_en_estado, texto_en_aprobada_por, estado, editada, publicada_en,
  retirada_en, motivo_retiro, cita_opinion_id, cita_fragmento, captura_id
) on public.respuestas to authenticated;
grant select, insert, update, delete on public.respuestas to service_role;

create table public.eventos_salida (
  id                 uuid primary key default gen_random_uuid(),
  municipalidad_id   uuid not null references public.municipalidades (id),
  tipo               text not null check (tipo in (
    'captura.aprobada', 'punto.actualizado', 'resumen.semanal', 'respuesta.publicada',
    'punto.sin_fotos'
  )),
  clave_idempotencia text not null unique check (char_length(clave_idempotencia) between 1 and 200),
  cuerpo             jsonb not null check (
    jsonb_typeof(cuerpo) = 'object' and (cuerpo ->> 'schema_version') = '1'
  ),
  creado_en          timestamptz not null default now()
);

create index eventos_salida_municipalidad_idx on public.eventos_salida (municipalidad_id, creado_en);

alter table public.eventos_salida enable row level security;

create policy "eventos_salida_select_anon" on public.eventos_salida for select
  to anon using ((select auth.uid()) is not null and false);
create policy "eventos_salida_insert_anon" on public.eventos_salida for insert
  to anon with check ((select auth.uid()) is not null and false);
create policy "eventos_salida_update_anon" on public.eventos_salida for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "eventos_salida_delete_anon" on public.eventos_salida for delete
  to anon using ((select auth.uid()) is not null and false);

create policy "eventos_salida_select_authenticated" on public.eventos_salida for select
  to authenticated using ((select auth.uid()) is not null and false);
-- Solo `respuesta.publicada`, de una respuesta ya publicada de su municipalidad y con su clave
-- única. `publicar_respuesta` la inserta en la misma acción que el paso a `publicada`.
create policy "eventos_salida_insert_authenticated" on public.eventos_salida for insert
  to authenticated with check (
    tipo = 'respuesta.publicada'
    and exists (
      select 1
        from public.respuestas re
        join public.obras o on o.id = re.obra_id
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where re.estado = 'publicada'
         and o.municipalidad_id = eventos_salida.municipalidad_id
         and eventos_salida.clave_idempotencia = 'respuesta:' || re.id::text || ':publicada'
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  );
create policy "eventos_salida_update_authenticated" on public.eventos_salida for update
  to authenticated using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
create policy "eventos_salida_delete_authenticated" on public.eventos_salida for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.eventos_salida from anon, authenticated;
grant insert (municipalidad_id, tipo, clave_idempotencia, cuerpo)
  on public.eventos_salida to authenticated;
grant select, insert, update, delete on public.eventos_salida to service_role;

-- FR-036, D-53: `borrador → publicada` y la fila `respuesta.publicada` en una sola acción.
-- Corre con la credencial del funcionario (sin SECURITY DEFINER): la política de `respuestas`
-- decide quién publica y la de `eventos_salida` solo deja escribir el evento de una publicada.
-- Si el evento falla (clave repetida), se deshace también la publicación.
create function public.publicar_respuesta(
  p_id uuid,
  p_publicada_en timestamptz,
  p_aprobar_ingles_por text,
  p_municipalidad_id uuid,
  p_clave text,
  p_cuerpo jsonb
) returns boolean
  language plpgsql
  set search_path = ''
as $$
begin
  update public.respuestas r
     set estado = 'publicada',
         publicada_en = p_publicada_en,
         texto_en_estado = case
           when p_aprobar_ingles_por is not null and r.texto_en_estado = 'propuesta' then 'aprobada'
           else r.texto_en_estado
         end,
         texto_en_aprobada_por = case
           when p_aprobar_ingles_por is not null and r.texto_en_estado = 'propuesta'
             then p_aprobar_ingles_por
           else r.texto_en_aprobada_por
         end
   where r.id = p_id
     and r.estado = 'borrador';
  if not found then
    return false;
  end if;
  insert into public.eventos_salida (municipalidad_id, tipo, clave_idempotencia, cuerpo)
  values (p_municipalidad_id, 'respuesta.publicada', p_clave, p_cuerpo);
  return true;
end;
$$;

revoke all on function public.publicar_respuesta(uuid, timestamptz, text, uuid, text, jsonb)
  from public, anon;
grant execute on function public.publicar_respuesta(uuid, timestamptz, text, uuid, text, jsonb)
  to authenticated, service_role;

-- Vista de solo lectura para el servidor: la respuesta con el CUI de su obra, que lleva el
-- cuerpo del evento. security_invoker = true.
create view public.v_panel_respuestas with (security_invoker = true) as
select re.id,
       re.obra_id,
       o.municipalidad_id,
       o.cui as obra_cui,
       re.texto_es,
       re.texto_en,
       re.texto_en_estado,
       re.texto_en_aprobada_por,
       re.estado,
       re.editada,
       re.publicada_en,
       re.retirada_en,
       re.motivo_retiro,
       re.creada_por,
       re.cita_opinion_id,
       re.cita_fragmento,
       re.captura_id,
       re.creada_en
  from public.respuestas re
  join public.obras o on o.id = re.obra_id;

revoke all on public.v_panel_respuestas from public, anon, authenticated;
grant select on public.v_panel_respuestas to service_role;

-- Comentarios aprobados y capturas aprobadas de una obra, para citarlos (FR-012). Sin hora,
-- calificación ni dato de quien escribió (003 FR-009: ninguna vista pública tiene el comentario).
create view public.v_panel_capturas_aprobadas with (security_invoker = true) as
select c.id,
       p.obra_id,
       o.municipalidad_id,
       p.nombre_publico as punto_nombre
  from public.capturas c
  join public.puntos_foto p on p.id = c.punto_id
  join public.obras o on o.id = p.obra_id
 where c.estado = 'aprobada';

revoke all on public.v_panel_capturas_aprobadas from public, anon, authenticated;
grant select on public.v_panel_capturas_aprobadas to service_role;

-- El reinicio de la demostración (FR-026) también limpia respuestas y eventos, antes de las
-- opiniones y capturas que citan, y devuelve la publicación en inglés al estado inicial.
create or replace function public.reiniciar_demostracion() returns integer
  language plpgsql
  set search_path = ''
as $$
declare
  demo_id uuid;
  total integer := 0;
  borradas integer := 0;
  radio_defecto smallint;
begin
  select m.id into demo_id
    from public.municipalidades m
   where m.es_demostracion
   limit 1;

  if demo_id is null then
    return 0;
  end if;

  delete from public.eventos_salida
   where municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.respuestas re
   using public.obras o
   where re.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.huellas_opinion h
   using public.opiniones op, public.obras o
   where h.opinion_id = op.id
     and op.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.opiniones op
   using public.obras o
   where op.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.grupos_sospechosos g
   using public.puntos_foto p, public.obras o
   where g.punto_id = p.id
     and p.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.capturas c
   using public.puntos_foto p, public.obras o
   where c.punto_id = p.id
     and p.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.auditoria
   where municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.roles_funcionario r
   where r.municipalidad_id = demo_id
     and not exists (
       select 1
         from public.funcionarios f
        where f.id = r.funcionario_id
          and f.municipalidad_id = demo_id
          and (f.es_cuenta_demostracion or f.es_funcionario_prueba)
     );
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.actividad_panel a
   where exists (
     select 1
       from public.funcionarios f
      where f.id = a.funcionario_id
        and f.municipalidad_id = demo_id
        and not f.es_cuenta_demostracion
        and not f.es_funcionario_prueba
   );
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.funcionarios
   where municipalidad_id = demo_id
     and not es_cuenta_demostracion
     and not es_funcionario_prueba;
  get diagnostics borradas = row_count;
  total := total + borradas;

  if demo_id = 'd0000000-0000-4000-8000-000000000001' then
    delete from public.puntos_foto p
     using public.obras o
     where p.obra_id = o.id
       and o.municipalidad_id = demo_id
       and p.id not in (
         'd0000000-0000-4000-8000-000000000021',
         'd0000000-0000-4000-8000-000000000022',
         'd0000000-0000-4000-8000-000000000023'
       );
    get diagnostics borradas = row_count;
    total := total + borradas;

    delete from public.obras
     where municipalidad_id = demo_id
       and id <> 'd0000000-0000-4000-8000-000000000011';
    get diagnostics borradas = row_count;
    total := total + borradas;

    delete from public.temas
     where municipalidad_id = demo_id
       and id not in (
         'd0000000-0000-4000-8000-000000000041',
         'd0000000-0000-4000-8000-000000000042',
         'd0000000-0000-4000-8000-000000000043',
         'd0000000-0000-4000-8000-000000000044',
         'd0000000-0000-4000-8000-000000000045',
         'd0000000-0000-4000-8000-000000000046',
         'd0000000-0000-4000-8000-000000000047',
         'd0000000-0000-4000-8000-000000000048'
       );
    get diagnostics borradas = row_count;
    total := total + borradas;

    update public.municipalidades
       set nombre = 'Municipalidad de Demostración',
           publicar_en_ingles = true
     where id = demo_id;

    insert into public.obras (id, municipalidad_id, cui, nombre, estado)
    values ('d0000000-0000-4000-8000-000000000011', demo_id, 'DEMO-0001', 'Parque de demostración', 'activa')
    on conflict (id) do update set
      cui = excluded.cui,
      nombre = excluded.nombre,
      estado = excluded.estado;

    select (d.valor #>> '{}')::smallint into radio_defecto
      from public.parametros_defecto d
     where d.clave = 'captura.radio_validacion_m';

    insert into public.puntos_foto
      (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
    values
      ('d0000000-0000-4000-8000-000000000021', 'd0000000-0000-4000-8000-000000000011',
       'K7MPQ2RX', 'Entrada principal del parque', -12.100000, -77.030000, radio_defecto, 45, 0, 'activo'),
      ('d0000000-0000-4000-8000-000000000022', 'd0000000-0000-4000-8000-000000000011',
       'H4TWN8CE', 'Zona de juegos', -12.100400, -77.029600, radio_defecto, 180, -5, 'activo'),
      ('d0000000-0000-4000-8000-000000000023', 'd0000000-0000-4000-8000-000000000011',
       'Z3VFB6JY', 'Esquina del vivero', -12.100800, -77.030400, radio_defecto, 270, 0, 'inactivo')
    on conflict (id) do update set
      codigo = excluded.codigo,
      nombre_publico = excluded.nombre_publico,
      lat = excluded.lat,
      lng = excluded.lng,
      radio_m = excluded.radio_m,
      rumbo_ref = excluded.rumbo_ref,
      inclinacion_ref = excluded.inclinacion_ref,
      estado = excluded.estado;

    insert into public.capturas
      (id, punto_id, capturada_en, enviada_en, modo_guia, id_anonimo_dia, estado, objeto)
    values
      ('d0000000-0000-4000-8000-000000000031', 'd0000000-0000-4000-8000-000000000021',
       '2026-12-01 10:00:00-05', '2026-12-01 10:00:05-05', 'sin_silueta',
       'demostracion-demostracion-demostracion-demo', 'aprobada',
       'aprobadas/d0000000-0000-4000-8000-000000000031.webp')
    on conflict (id) do update set
      estado = excluded.estado,
      objeto = excluded.objeto;

    update public.puntos_foto
       set foto_referencia_id = 'd0000000-0000-4000-8000-000000000031'
     where id = 'd0000000-0000-4000-8000-000000000021';

    insert into public.temas (id, municipalidad_id, texto_es, texto_en, orden, estado) values
      ('d0000000-0000-4000-8000-000000000041', demo_id, 'Polvo', 'Dust', 1, 'activo'),
      ('d0000000-0000-4000-8000-000000000042', demo_id, 'Ruido', 'Noise', 2, 'activo'),
      ('d0000000-0000-4000-8000-000000000043', demo_id, 'Tránsito', 'Traffic', 3, 'activo'),
      ('d0000000-0000-4000-8000-000000000044', demo_id, 'Seguridad', 'Safety', 4, 'activo'),
      ('d0000000-0000-4000-8000-000000000045', demo_id, 'Limpieza', 'Cleanliness', 5, 'activo'),
      ('d0000000-0000-4000-8000-000000000046', demo_id, 'Horario de trabajo', 'Working hours', 6, 'activo'),
      ('d0000000-0000-4000-8000-000000000047', demo_id, 'Avance', 'Progress', 7, 'activo'),
      ('d0000000-0000-4000-8000-000000000048', demo_id, 'Accesibilidad', 'Accessibility', 8, 'activo')
    on conflict (id) do update set
      texto_es = excluded.texto_es,
      texto_en = excluded.texto_en,
      orden = excluded.orden,
      estado = excluded.estado;
  end if;

  return total;
end;
$$;

revoke all on function public.reiniciar_demostracion() from public, anon, authenticated;
grant execute on function public.reiniciar_demostracion() to service_role;

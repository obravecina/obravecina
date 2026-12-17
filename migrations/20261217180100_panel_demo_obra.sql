-- T020/T024 (US2 y US3): marca de demostración inmutable (FR-027), reinicio periódico de la
-- municipalidad de demostración conservando la cuenta de prueba (FR-026, FR-038, SC-008) y vistas
-- del panel para la vista de obra (FR-005, FR-006).
-- Compatible con el código anterior: no altera ni borra objetos que el código previo lea.
-- Sin SECURITY DEFINER. Todas las vistas nuevas usan WITH (security_invoker = true).

create function public.proteger_marca_demostracion() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if new.es_demostracion is distinct from old.es_demostracion then
    raise exception 'la marca de demostración no puede cambiarse después de crear la municipalidad'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger municipalidades_proteger_demostracion
  before update of es_demostracion on public.municipalidades
  for each row execute function public.proteger_marca_demostracion();

-- Necesario para que el reinicio de demostración elimine capturas y opiniones de esa municipalidad.
grant delete on public.capturas, public.opiniones to service_role;

-- Reinicia solo los datos de la municipalidad marcada como demostración, incluida su auditoría,
-- conservando la cuenta del botón y al funcionario de prueba (y sus roles). Sin SECURITY DEFINER.
create function public.reiniciar_demostracion() returns integer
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
       set nombre = 'Municipalidad de Demostración'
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

-- Vistas de solo lectura para el servidor (FR-005, FR-006). security_invoker = true.
create view public.v_panel_obras with (security_invoker = true) as
select o.id,
       o.municipalidad_id,
       o.nombre,
       (public.parametro_vigente('panel.punto_sin_fotos_dias', o.municipalidad_id, o.id) #>> '{}')::integer as dias_sin_fotos,
       (select count(*)::integer
          from public.cola_moderacion cm
          join public.puntos_foto p on p.id = cm.punto_id
         where p.obra_id = o.id) as fotos_pendientes,
       (select count(*)::integer
          from public.opiniones op
         where op.obra_id = o.id
           and op.estado_comentario = 'pendiente') as comentarios_pendientes
  from public.obras o;

revoke all on public.v_panel_obras from public, anon, authenticated;
grant select on public.v_panel_obras to service_role;

create view public.v_panel_puntos_obra with (security_invoker = true) as
select p.id,
       p.obra_id,
       o.municipalidad_id,
       p.nombre_publico as nombre,
       max(c.capturada_en) filter (where c.estado = 'aprobada') as ultima_foto
  from public.puntos_foto p
  join public.obras o on o.id = p.obra_id
  left join public.capturas c on c.punto_id = p.id
 where p.estado = 'activo'
 group by p.id, p.obra_id, o.municipalidad_id, p.nombre_publico;

revoke all on public.v_panel_puntos_obra from public, anon, authenticated;
grant select on public.v_panel_puntos_obra to service_role;

create view public.v_panel_grupos_obra with (security_invoker = true) as
select g.id,
       p.obra_id,
       o.municipalidad_id,
       g.cantidad,
       g.dia
  from public.grupos_sospechosos g
  join public.puntos_foto p on p.id = g.punto_id
  join public.obras o on o.id = p.obra_id
 where g.estado = 'separado';

revoke all on public.v_panel_grupos_obra from public, anon, authenticated;
grant select on public.v_panel_grupos_obra to service_role;

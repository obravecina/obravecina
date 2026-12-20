-- 009 T026 (migración 4 de 7; data-model.md «Lecturas del operador en tablas de 004», «Municipalidad»
-- y «Auditoría municipal»; research.md D-131, D-136, D-137; FR-003, FR-004, FR-005, FR-006).
-- Aditiva. Todas las funciones son SECURITY INVOKER, con `set search_path = ''`; las que escribe el
-- servidor dan `execute` solo a `service_role`. Sin privilegios de dueño y sin creación de roles.

-- ---------------------------------------------------------------------------------------------
-- Lo que el operador lee de 004 (solo lectura, solo las administradoras)

create policy "roles_funcionario_select_operador" on public.roles_funcionario for select
  to authenticated using (rol = 'administracion' and (select public.es_operador()));

create policy "funcionarios_select_operador" on public.funcionarios for select
  to authenticated using (
    (select public.es_operador())
    and exists (
      select 1
        from public.roles_funcionario r
       where r.funcionario_id = funcionarios.id
         and r.municipalidad_id = funcionarios.municipalidad_id
         and r.rol = 'administracion'
    )
  );

-- El operador ve solo sus propias acciones en la auditoría municipal (FR-006).
create policy "auditoria_select_operador" on public.auditoria for select
  to authenticated using (
    persona_id = (select auth.uid()) and (select public.es_operador())
  );

-- La pantalla de operación no recibe ninguna otra columna de las administradoras (US3-2).
create view public.v_operacion_administradoras with (security_invoker = true) as
select f.id,
       f.nombre,
       f.correo,
       f.estado,
       f.municipalidad_id
  from public.funcionarios f
  join public.roles_funcionario r
    on r.funcionario_id = f.id
   and r.municipalidad_id = f.municipalidad_id
 where r.rol = 'administracion';

revoke all on public.v_operacion_administradoras from public, anon, authenticated;
grant select on public.v_operacion_administradoras to authenticated, service_role;

-- `auditoria.elemento_tipo` acepta también `municipalidad`.
alter table public.auditoria drop constraint if exists auditoria_elemento_tipo_check;
alter table public.auditoria
  add constraint auditoria_elemento_tipo_check
  check (
    elemento_tipo in (
      'foto', 'comentario', 'grupo', 'respuesta', 'rol', 'funcionario', 'configuracion',
      'propuesta', 'punto', 'caso', 'pregunta_frecuente', 'canal', 'palabra_clave',
      'municipalidad'
    )
  );

-- ---------------------------------------------------------------------------------------------
-- La marca de demostración no se cambia nunca (FR-003, US2-5). Como la excepción deshace la
-- transacción, el servidor escribe `municipalidad.marca_rechazada` en un segundo pedido (D-136).
-- `municipalidades_proteger_demostracion` (004) ya lo impedía; este disparador lo deja con el
-- prefijo estable `demostracion_fija` que traduce la API, también para `service_role`.

create function public.municipalidades_demostracion_fija() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if new.es_demostracion is distinct from old.es_demostracion then
    raise exception 'demostracion_fija: la marca de demostración no se cambia'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger municipalidades_demostracion_fija
  before update of es_demostracion on public.municipalidades
  for each row execute function public.municipalidades_demostracion_fija();

-- ---------------------------------------------------------------------------------------------
-- Alta de una municipalidad (D-136). Una sola función, para que el alta, las semillas y las dos
-- auditorías vayan en una transacción. La demostración usa el id fijo que ya siembra
-- `reiniciar_demostracion()`; el índice `municipalidades_una_demostracion` rechaza una segunda.

create function public.crear_municipalidad(
  p_nombre text,
  p_pais text,
  p_demostracion boolean,
  p_operador text
) returns uuid
  language plpgsql
  set search_path = ''
as $$
declare
  nueva uuid;
  nombre_operador text;
  anios_instalacion integer;
  anios_municipalidad integer;
begin
  nueva := case
    when p_demostracion then 'd0000000-0000-4000-8000-000000000001'::uuid
    else gen_random_uuid()
  end;

  insert into public.municipalidades (id, nombre, es_demostracion, pais)
  values (nueva, p_nombre, p_demostracion, p_pais);

  if p_demostracion then
    perform public.reiniciar_demostracion();
  end if;

  select o.nombre into nombre_operador from public.operadores o where o.id = p_operador;
  anios_instalacion := (public.parametro_vigente('auditoria.conservacion_anios') #>> '{}')::integer;
  anios_municipalidad :=
    (public.parametro_vigente('auditoria.conservacion_anios', nueva) #>> '{}')::integer;

  insert into public.auditoria_instalacion
    (operador_id, operador_nombre, accion, municipalidad_id, objetivo_tipo, objetivo_id, detalle,
     anonimizar_en)
  values
    (p_operador, nombre_operador, 'municipalidad.creada', nueva, 'municipalidad', nueva::text,
     jsonb_build_object('nombre', p_nombre, 'pais', p_pais, 'demostracion', p_demostracion),
     now() + make_interval(years => anios_instalacion));

  insert into public.auditoria
    (municipalidad_id, persona_id, persona_nombre, accion, elemento_tipo, elemento_id, detalle,
     anonimizar_en)
  values
    (nueva, p_operador, nombre_operador, 'municipalidad.creada', 'municipalidad', nueva::text,
     jsonb_build_object('nombre', p_nombre, 'pais', p_pais, 'demostracion', p_demostracion),
     now() + make_interval(years => anios_municipalidad));

  return nueva;
end;
$$;

-- Cuántas administradoras activas tiene una municipalidad (D-137): decide si se puede reiniciar el
-- factor de la última.
create function public.contar_administradoras_activas(p_municipalidad uuid) returns integer
  language sql
  stable
  set search_path = ''
as $$
  select count(*)::integer
    from public.roles_funcionario r
    join public.funcionarios f on f.id = r.funcionario_id
   where r.municipalidad_id = p_municipalidad
     and r.rol = 'administracion'
     and f.estado = 'activo'
$$;

revoke all on function public.crear_municipalidad(text, text, boolean, text)
  from public, anon, authenticated;
revoke all on function public.contar_administradoras_activas(uuid) from public, anon, authenticated;
grant execute on function public.crear_municipalidad(text, text, boolean, text) to service_role;
grant execute on function public.contar_administradoras_activas(uuid) to service_role;

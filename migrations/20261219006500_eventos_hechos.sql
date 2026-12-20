-- 008 T022 (migración 6 de 9; research.md D-110): los dos hechos del panel que emiten un evento lo
-- escriben en la misma transacción que el cambio, como `publicar_respuesta`. Ningún disparador de
-- `capturas`, `puntos_foto` ni `respuestas` inserta en `eventos_salida`: solo estas funciones
-- explícitas (el reinicio de la demostración no llama a ninguna). Corren con la credencial del
-- funcionario (solo funciones SECURITY INVOKER): las políticas de `capturas`, `puntos_foto` y de
-- `eventos_salida` deciden quién puede. Si la clave de idempotencia ya existe, se deshace todo.

-- La política de inserción de `authenticated` en `eventos_salida` suma `captura.aprobada` y
-- `punto.actualizado`, con las mismas condiciones de rol que `respuesta.publicada`: moderación o
-- administración de la municipalidad del evento y la clave única de ese hecho.
drop policy "eventos_salida_insert_authenticated" on public.eventos_salida;
create policy "eventos_salida_insert_authenticated" on public.eventos_salida for insert
  to authenticated with check (
    (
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
    )
    or (
      tipo = 'captura.aprobada'
      and exists (
        select 1
          from public.capturas c
          join public.puntos_foto p on p.id = c.punto_id
          join public.obras o on o.id = p.obra_id
          join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
         where c.estado = 'aprobada'
           and o.municipalidad_id = eventos_salida.municipalidad_id
           and eventos_salida.clave_idempotencia = 'captura:' || c.id::text || ':aprobada'
           and r.funcionario_id = (select auth.uid())
           and r.rol in ('moderacion', 'administracion')
      )
    )
    or (
      tipo = 'punto.actualizado'
      and exists (
        select 1
          from public.puntos_foto p
          join public.obras o on o.id = p.obra_id
          join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
         where o.municipalidad_id = eventos_salida.municipalidad_id
           and eventos_salida.clave_idempotencia ~ ('^punto:' || p.id::text || ':v[0-9]+$')
           and r.funcionario_id = (select auth.uid())
           and r.rol in ('moderacion', 'administracion')
      )
    )
  );

-- Aprueba una captura `revisada` y escribe `captura.aprobada` con la clave
-- `captura:<id>:aprobada` en la misma acción; borra el aviso de «punto sin fotos» del punto.
-- Devuelve `false` (sin evento) si la persona no puede decidir o la captura ya no está `revisada`.
create function public.aprobar_captura_con_evento(
  p_id uuid,
  p_objeto text,
  p_moderada_en timestamptz,
  p_municipalidad_id uuid,
  p_clave text,
  p_cuerpo jsonb
) returns boolean
  language plpgsql
  security invoker
  set search_path = ''
as $$
declare
  v_punto uuid;
  v_obra uuid;
begin
  update public.capturas c
     set estado = 'aprobada',
         objeto = p_objeto,
         moderada_por = (select auth.uid()),
         moderada_en = p_moderada_en
   where c.id = p_id
     and c.estado = 'revisada'
  returning c.punto_id into v_punto;
  if not found then
    return false;
  end if;

  select p.obra_id into v_obra from public.puntos_foto p where p.id = v_punto;
  insert into public.eventos_salida
    (municipalidad_id, tipo, clave_idempotencia, cuerpo, obra_id, punto_id)
  values
    (p_municipalidad_id, 'captura.aprobada', p_clave, p_cuerpo, v_obra, v_punto);

  delete from public.avisos_punto_sin_fotos where punto_id = v_punto;
  return true;
end;
$$;

-- Da de alta un punto (si `p_id` no existe) o cambia su estado, y escribe `punto.actualizado` con
-- la clave `punto:<id>:v<n>` que arma el servidor. Con la política de `puntos_foto`: solo
-- moderación o administración de la municipalidad de la obra; otra persona recibe `42501`.
create function public.guardar_punto_con_evento(
  p_id uuid,
  p_obra_id uuid,
  p_codigo text,
  p_nombre_publico text,
  p_lat numeric,
  p_lng numeric,
  p_radio_m smallint,
  p_rumbo_ref smallint,
  p_inclinacion_ref smallint,
  p_estado text,
  p_municipalidad_id uuid,
  p_clave text,
  p_cuerpo jsonb
) returns boolean
  language plpgsql
  security invoker
  set search_path = ''
as $$
begin
  if exists (select 1 from public.puntos_foto p where p.id = p_id) then
    update public.puntos_foto set estado = p_estado where id = p_id;
    if not found then
      return false;
    end if;
  else
    insert into public.puntos_foto
      (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
    values
      (p_id, p_obra_id, p_codigo, p_nombre_publico, p_lat, p_lng, p_radio_m, p_rumbo_ref,
       p_inclinacion_ref, p_estado);
  end if;

  insert into public.eventos_salida
    (municipalidad_id, tipo, clave_idempotencia, cuerpo, obra_id, punto_id)
  values
    (p_municipalidad_id, 'punto.actualizado', p_clave, p_cuerpo, p_obra_id, p_id);
  return true;
end;
$$;

revoke all on function public.aprobar_captura_con_evento(uuid, text, timestamptz, uuid, text, jsonb)
  from public, anon;
revoke all on function public.guardar_punto_con_evento(
  uuid, uuid, text, text, numeric, numeric, smallint, smallint, smallint, text, uuid, text, jsonb
) from public, anon;
grant execute on function public.aprobar_captura_con_evento(uuid, text, timestamptz, uuid, text, jsonb)
  to authenticated, service_role;
grant execute on function public.guardar_punto_con_evento(
  uuid, uuid, text, text, numeric, numeric, smallint, smallint, smallint, text, uuid, text, jsonb
) to authenticated, service_role;

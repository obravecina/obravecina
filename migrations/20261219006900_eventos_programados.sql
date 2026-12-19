-- 008 US3 (T087; research.md D-129): lo que necesitan las tareas de cron de los eventos
-- `punto.sin_fotos` y `resumen.semanal`, y la limpieza de `contadores_api`. Aditiva: una columna
-- con valor por defecto y tres funciones nuevas, solo para `service_role`, sin SECURITY DEFINER.

-- Desde cuándo existe el punto: la referencia de «sin fotos» cuando nunca tuvo una foto aprobada.
-- Los puntos que ya existen quedan con la fecha de esta migración.
alter table public.puntos_foto
  add column creado_en timestamptz not null default now();

-- Puntos activos de obras visibles, con su última foto aprobada, si ya tienen un aviso vigente
-- (`avisos_punto_sin_fotos`, que `aprobar_captura_con_evento` borra) y cuántos avisos se
-- emitieron antes, para armar la clave `punto:<id>:sin_fotos:<n>`.
create function public.puntos_activos_para_aviso()
  returns table (
    punto_id uuid,
    obra_id uuid,
    municipalidad_id uuid,
    cui text,
    codigo text,
    nombre_publico text,
    creado_en timestamptz,
    ultima_foto_en timestamptz,
    avisado boolean,
    avisos_emitidos integer
  )
  language sql
  stable
  security invoker
  set search_path = ''
as $$
  select p.id,
         p.obra_id,
         o.municipalidad_id,
         o.cui,
         p.codigo,
         p.nombre_publico,
         p.creado_en,
         (select max(c.capturada_en)
            from public.capturas c
           where c.punto_id = p.id and c.estado = 'aprobada'),
         exists (select 1 from public.avisos_punto_sin_fotos a where a.punto_id = p.id),
         (select count(*)::integer
            from public.eventos_salida e
           where e.punto_id = p.id and e.tipo = 'punto.sin_fotos')
    from public.puntos_foto p
    join public.obras o on o.id = p.obra_id
   where p.estado = 'activo'
     and o.estado in ('activa', 'terminada')
$$;

-- Escribe un evento del cron. Idempotente: si la clave ya existe no hace nada y devuelve `null`.
-- Con `p_n_aviso`, deja (o actualiza) el aviso del punto en la misma acción.
create function public.emitir_evento_programado(
  p_municipalidad_id uuid,
  p_tipo text,
  p_clave text,
  p_cuerpo jsonb,
  p_obra_id uuid,
  p_punto_id uuid,
  p_n_aviso integer
) returns uuid
  language plpgsql
  security invoker
  set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_tipo not in ('punto.sin_fotos', 'resumen.semanal') then
    raise exception 'tipo de evento programado desconocido' using errcode = '22023';
  end if;
  insert into public.eventos_salida
    (municipalidad_id, tipo, clave_idempotencia, cuerpo, obra_id, punto_id)
  values
    (p_municipalidad_id, p_tipo, p_clave, p_cuerpo, p_obra_id, p_punto_id)
  on conflict (clave_idempotencia) do nothing
  returning id into v_id;
  if v_id is null then
    return null;
  end if;
  if p_punto_id is not null and p_n_aviso is not null then
    insert into public.avisos_punto_sin_fotos (punto_id, n_aviso, avisado_en)
    values (p_punto_id, p_n_aviso, now())
    on conflict (punto_id) do update
      set n_aviso = excluded.n_aviso, avisado_en = excluded.avisado_en;
  end if;
  return v_id;
end;
$$;

-- Borra los contadores de límites de ventanas anteriores a `p_antes`. Devuelve cuántos.
create function public.limpiar_contadores_api(p_antes timestamptz) returns integer
  language sql
  security invoker
  set search_path = ''
as $$
  with borrados as (
    delete from public.contadores_api where ventana < p_antes returning 1
  )
  select count(*)::integer from borrados
$$;

revoke all on function public.puntos_activos_para_aviso() from public, anon, authenticated;
revoke all on function public.emitir_evento_programado(uuid, text, text, jsonb, uuid, uuid, integer)
  from public, anon, authenticated;
revoke all on function public.limpiar_contadores_api(timestamptz) from public, anon, authenticated;
grant execute on function public.puntos_activos_para_aviso() to service_role;
grant execute on function public.emitir_evento_programado(uuid, text, text, jsonb, uuid, uuid, integer)
  to service_role;
grant execute on function public.limpiar_contadores_api(timestamptz) to service_role;

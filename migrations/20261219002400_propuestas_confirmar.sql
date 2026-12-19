-- 005 T033 (D-61, D-67): confirmar una propuesta en una sola transacción. Gasta el cupo semanal,
-- pasa la reserva a `en_revision` y guarda las marcas de posible duplicado (D-63). Nada aquí
-- guarda el identificador del teléfono junto a la propuesta: el id anónimo solo entra a
-- `cupos_propuesta`, que no tiene hora ni referencia (FR-019).
--
-- SECURITY INVOKER: corre con los permisos de quien llama, que es `service_role` (la ruta pública
-- escribe como servicio, 001 D-04). Migración aditiva: no cambia nada existente.

create function public.confirmar_propuesta(
  p_id uuid,
  p_id_anonimo text,
  p_obra uuid,
  p_semana date,
  p_marcas jsonb
) returns text
  language plpgsql
  set search_path = ''
as $$
declare
  marca jsonb;
begin
  update public.propuestas_punto
     set estado = 'en_revision',
         foto_estado = 'en_cuarentena',
         secreto_subida_hash = null
   where id = p_id
     and obra_id = p_obra
     and estado = 'reservada';
  if not found then
    return 'no_vigente';
  end if;

  begin
    insert into public.cupos_propuesta (id_anonimo_semana, obra_id, semana)
    values (p_id_anonimo, p_obra, p_semana);
  exception when unique_violation then
    -- Otra confirmación del mismo teléfono, obra y semana llegó antes: esta reserva se borra.
    delete from public.propuestas_punto where id = p_id;
    return 'cupo_usado';
  end;

  -- Cada elemento: {id, tipo, ref}. `tipo` nulo borra la marca (D-63).
  for marca in select * from jsonb_array_elements(coalesce(p_marcas, '[]'::jsonb)) loop
    update public.propuestas_punto
       set duplicado_punto_id = case when marca ->> 'tipo' = 'punto'
             then (marca ->> 'ref')::uuid end,
           duplicado_propuesta_id = case when marca ->> 'tipo' = 'propuesta'
             then (marca ->> 'ref')::uuid end
     where id = (marca ->> 'id')::uuid
       and obra_id = p_obra
       and estado = 'en_revision';
  end loop;

  return 'ok';
end;
$$;

revoke all on function public.confirmar_propuesta(uuid, text, uuid, date, jsonb)
  from public, anon, authenticated;
grant execute on function public.confirmar_propuesta(uuid, text, uuid, date, jsonb)
  to service_role;

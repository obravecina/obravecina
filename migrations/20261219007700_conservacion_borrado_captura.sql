-- 009 T048 (D-143; FR-019): la tarea `fotos_conservacion` borra la fila de la captura vencida,
-- y la migración 6 de 7 no daba el permiso ni resolvía la referencia de `respuestas`. Aditiva;
-- sin privilegios de dueño y sin creación de roles.
--
-- 1. `service_role` borra capturas. Antes solo leía, insertaba y actualizaba columnas.
-- 2. `respuestas.captura_id` pasa a `on delete set null`: la respuesta sigue, sin foto citada.
-- 3. `validar_respuesta` deja pasar ese único cambio en una respuesta retirada.

grant delete on public.capturas to service_role;

create or replace function public.validar_respuesta() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  municipalidad uuid;
  max_respuesta integer;
  max_cita integer;
begin
  if tg_op = 'UPDATE' then
    -- Una respuesta retirada no cambia. Única excepción: el borrado por plazo de la foto que cita
    -- (`on delete set null` de `captura_id`, D-143), que no toca ninguna otra columna.
    if old.estado = 'retirada'
       and not (
         old.captura_id is not null and new.captura_id is null
         and (to_jsonb(new) - 'captura_id') = (to_jsonb(old) - 'captura_id')
       ) then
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

alter table public.respuestas drop constraint respuestas_captura_id_fkey;
alter table public.respuestas
  add constraint respuestas_captura_id_fkey
  foreign key (captura_id) references public.capturas (id) on delete set null;

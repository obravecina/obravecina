create or replace view public.v_panel_casos with (security_invoker = true) as
select c.id,
       c.obra_id,
       o.municipalidad_id,
       o.cui as obra_cui,
       o.nombre as obra_nombre,
       c.via,
       c.pregunta,
       c.idioma,
       c.marca,
       c.barrera,
       c.requiere_persona,
       c.estado,
       c.motivo_archivo,
       c.nota_interna,
       c.creado_en,
       c.ultima_actualizacion_en,
       c.ultima_respuesta_en,
       c.cerrado_en,
       c.borrar_en,
       (c.estado in ('abierto', 'en_revision', 'atencion_personal')
         and c.creado_en < now() - ((public.parametro_vigente(
               'caso.respuesta_objetivo_dias', o.municipalidad_id, o.id) #>> '{}')::integer * interval '1 day')
       ) as vencido,
       case
         when c.estado in ('cerrado', 'archivado') then 5
         when c.via = 'emergencia' then 1
         when c.via = 'denuncia' or c.marca = 'sensible' then 2
         when c.marca = 'peligro' then 3
         when c.estado in ('abierto', 'en_revision', 'atencion_personal')
              and c.creado_en < now() - ((public.parametro_vigente(
                    'caso.respuesta_objetivo_dias', o.municipalidad_id, o.id) #>> '{}')::integer * interval '1 day')
           then 4
         else 5
       end as prioridad,
       (select b.texto from public.borradores_caso b
         where b.caso_id = c.id order by b.creado_en desc limit 1) as ultimo_borrador,
       (select r.texto from public.respuestas_caso r
         where r.caso_id = c.id order by r.aprobada_en desc limit 1) as ultima_respuesta,
       case when c.estado in ('abierto', 'en_revision', 'atencion_personal')
            then c.creado_en + ((public.parametro_vigente(
                   'caso.respuesta_objetivo_dias', o.municipalidad_id, o.id) #>> '{}')::integer
                 * interval '1 day')
       end as vence_en,
       exists (select 1 from public.fichas_obra f where f.obra_id = c.obra_id) as tiene_ficha
  from public.casos c
  join public.obras o on o.id = c.obra_id;

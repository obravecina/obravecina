-- 006 T031: vistas de solo lectura para el servidor (006/data-model.md; D-83, D-86).
-- `security_invoker`, solo service_role. Aditiva. Sin SECURITY DEFINER.

-- Cola del panel. Sin `codigo_hash`. `vencido` y `prioridad` según data-model.md (D-83).
create view public.v_panel_casos with (security_invoker = true) as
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
         where r.caso_id = c.id order by r.aprobada_en desc limit 1) as ultima_respuesta
  from public.casos c
  join public.obras o on o.id = c.obra_id;

-- Conteos sin texto ni ids (FR-022, FR-028).
create view public.v_panel_casos_totales with (security_invoker = true) as
select o.municipalidad_id,
       c.obra_id,
       c.via,
       c.barrera,
       c.marca,
       c.estado,
       count(*)::integer as total
  from public.casos c
  join public.obras o on o.id = c.obra_id
 group by o.municipalidad_id, c.obra_id, c.via, c.barrera, c.marca, c.estado;

-- Lo mínimo para "Ver mi caso". Sin marca, barrera ni notas. El código se compara con su hash en
-- el servidor, que es quien lee esta vista.
create view public.v_caso_publico with (security_invoker = true) as
select c.id,
       c.codigo_hash,
       c.pregunta,
       c.estado,
       c.idioma,
       c.ultima_actualizacion_en,
       c.requiere_persona,
       (c.estado = 'archivado') as archivado,
       o.cui as obra_cui,
       o.municipalidad_id,
       (select r.texto from public.respuestas_caso r
         where r.caso_id = c.id order by r.aprobada_en desc limit 1) as respuesta_texto,
       (select r.idioma from public.respuestas_caso r
         where r.caso_id = c.id order by r.aprobada_en desc limit 1) as respuesta_idioma,
       (select r.id from public.respuestas_caso r
         where r.caso_id = c.id order by r.aprobada_en desc limit 1) as respuesta_id,
       (select r.aprobada_en from public.respuestas_caso r
         where r.caso_id = c.id order by r.aprobada_en desc limit 1) as respuesta_aprobada_en,
       (select r.reaccion from public.respuestas_caso r
         where r.caso_id = c.id order by r.aprobada_en desc limit 1) as respuesta_reaccion
  from public.casos c
  join public.obras o on o.id = c.obra_id;

revoke all on public.v_panel_casos, public.v_panel_casos_totales, public.v_caso_publico
  from public, anon, authenticated;
grant select on public.v_panel_casos, public.v_panel_casos_totales, public.v_caso_publico
  to service_role;

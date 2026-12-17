-- T025: vistas de resultados (003/data-model.md; D-45; FR-010, FR-022, FR-023, SC-005).
-- El nombre `0010_vistas_resultados.sql` de tasks.md solo marca el orden (ADR 0004).
-- Compatible con el código anterior: vistas nuevas; el código desplegado todavía no las lee
-- (principio XI). Lectura para anon. Sin SECURITY DEFINER. Los números salen de
-- parametro_vigente. Las vistas no exponen comentario, identificador ni huella.
-- security_invoker queda en falso: anon no puede leer `opiniones` (FR-009) y el dueño de la
-- tabla no tiene FORCE ROW LEVEL SECURITY, así la vista agrega sin abrir las filas.

create function public.lunes_semana_lima(momento timestamptz default now()) returns date
  language sql
  stable
  set search_path = ''
as $$
  select date_trunc('week', timezone('America/Lima', momento))::date
$$;

grant execute on function public.lunes_semana_lima(timestamptz)
  to anon, authenticated, service_role;

create view public.v_resultado_punto
  with (security_invoker = false, security_barrier = true)
as
with base as (
  select p.id as punto_id,
         o.municipalidad_id,
         o.id as obra_id,
         (public.parametro_vigente(
            'opinion.minimo_publicar', o.municipalidad_id, o.id, p.id
          ) #>> '{}')::integer as minimo,
         (public.parametro_vigente(
            'opinion.ventana_semanas', o.municipalidad_id, o.id, p.id
          ) #>> '{}')::integer as ventana
    from public.puntos_foto p
    join public.obras o on o.id = p.obra_id
),
validas as (
  select op.punto_id, op.calificacion, op.temas
    from public.opiniones op
    join base b on b.punto_id = op.punto_id
   where op.estado = 'valida'
     and op.semana >= public.lunes_semana_lima() - ((b.ventana - 1) * 7)
     and op.semana <= public.lunes_semana_lima()
),
conteo as (
  select b.punto_id,
         b.minimo,
         count(v.punto_id)::integer as base,
         avg(v.calificacion) as promedio,
         count(*) filter (where v.calificacion = 1)::integer as d1,
         count(*) filter (where v.calificacion = 2)::integer as d2,
         count(*) filter (where v.calificacion = 3)::integer as d3,
         count(*) filter (where v.calificacion = 4)::integer as d4,
         count(*) filter (where v.calificacion = 5)::integer as d5
    from base b
    left join validas v on v.punto_id = b.punto_id
   group by b.punto_id, b.minimo
)
select c.punto_id,
       c.base,
       (c.base < c.minimo) as pocas_opiniones,
       case when c.base < c.minimo then null
            else round(c.promedio::numeric, 2)
       end as promedio,
       case when c.base < c.minimo then null
            else array[c.d1, c.d2, c.d3, c.d4, c.d5]
       end as distribucion,
       case when c.base < c.minimo then null
            else coalesce((
              select jsonb_agg(
                       jsonb_build_object('temaId', t.tema, 'cantidad', t.cantidad)
                       order by t.cantidad desc, t.tema
                     )
                from (
                  select u.tema, count(*)::integer as cantidad
                    from validas v
                    cross join lateral unnest(v.temas) as u(tema)
                   where v.punto_id = c.punto_id
                   group by u.tema
                ) t
            ), '[]'::jsonb)
       end as temas_top
  from conteo c;

create view public.v_resultado_obra
  with (security_invoker = false, security_barrier = true)
as
with base as (
  select o.id as obra_id,
         o.municipalidad_id,
         (public.parametro_vigente(
            'opinion.minimo_publicar', o.municipalidad_id, o.id, null
          ) #>> '{}')::integer as minimo,
         (public.parametro_vigente(
            'opinion.ventana_semanas', o.municipalidad_id, o.id, null
          ) #>> '{}')::integer as ventana
    from public.obras o
),
validas as (
  select op.obra_id, op.calificacion, op.temas
    from public.opiniones op
    join base b on b.obra_id = op.obra_id
   where op.estado = 'valida'
     and op.semana >= public.lunes_semana_lima() - ((b.ventana - 1) * 7)
     and op.semana <= public.lunes_semana_lima()
),
conteo as (
  select b.obra_id,
         b.minimo,
         count(v.obra_id)::integer as base,
         avg(v.calificacion) as promedio,
         count(*) filter (where v.calificacion = 1)::integer as d1,
         count(*) filter (where v.calificacion = 2)::integer as d2,
         count(*) filter (where v.calificacion = 3)::integer as d3,
         count(*) filter (where v.calificacion = 4)::integer as d4,
         count(*) filter (where v.calificacion = 5)::integer as d5
    from base b
    left join validas v on v.obra_id = b.obra_id
   group by b.obra_id, b.minimo
)
select c.obra_id,
       c.base,
       (c.base < c.minimo) as pocas_opiniones,
       case when c.base < c.minimo then null
            else round(c.promedio::numeric, 2)
       end as promedio,
       case when c.base < c.minimo then null
            else array[c.d1, c.d2, c.d3, c.d4, c.d5]
       end as distribucion,
       case when c.base < c.minimo then null
            else coalesce((
              select jsonb_agg(
                       jsonb_build_object('temaId', t.tema, 'cantidad', t.cantidad)
                       order by t.cantidad desc, t.tema
                     )
                from (
                  select u.tema, count(*)::integer as cantidad
                    from validas v
                    cross join lateral unnest(v.temas) as u(tema)
                   where v.obra_id = c.obra_id
                   group by u.tema
                ) t
            ), '[]'::jsonb)
       end as temas_top
  from conteo c;

create view public.v_tendencia_semanal
  with (security_invoker = false, security_barrier = true)
as
with params_punto as (
  select p.id as punto_id,
         p.obra_id,
         (public.parametro_vigente(
            'opinion.minimo_publicar', o.municipalidad_id, o.id, p.id
          ) #>> '{}')::integer as minimo,
         (public.parametro_vigente(
            'opinion.ventana_semanas', o.municipalidad_id, o.id, p.id
          ) #>> '{}')::integer as ventana
    from public.puntos_foto p
    join public.obras o on o.id = p.obra_id
),
semanas_punto as (
  select p.punto_id,
         p.obra_id,
         p.minimo,
         (public.lunes_semana_lima() - (g.atras * 7)) as semana
    from params_punto p
    cross join lateral generate_series(0, p.ventana - 1) as g(atras)
),
punto as (
  select s.obra_id,
         s.punto_id,
         s.semana,
         count(op.id)::integer as base,
         s.minimo,
         avg(op.calificacion) as promedio
    from semanas_punto s
    left join public.opiniones op
      on op.punto_id = s.punto_id
     and op.semana = s.semana
     and op.estado = 'valida'
   group by s.obra_id, s.punto_id, s.semana, s.minimo
),
params_obra as (
  select o.id as obra_id,
         (public.parametro_vigente(
            'opinion.minimo_publicar', o.municipalidad_id, o.id, null
          ) #>> '{}')::integer as minimo,
         (public.parametro_vigente(
            'opinion.ventana_semanas', o.municipalidad_id, o.id, null
          ) #>> '{}')::integer as ventana
    from public.obras o
),
semanas_obra as (
  select p.obra_id,
         p.minimo,
         (public.lunes_semana_lima() - (g.atras * 7)) as semana
    from params_obra p
    cross join lateral generate_series(0, p.ventana - 1) as g(atras)
),
obra as (
  select s.obra_id,
         null::uuid as punto_id,
         s.semana,
         count(op.id)::integer as base,
         s.minimo,
         avg(op.calificacion) as promedio
    from semanas_obra s
    left join public.opiniones op
      on op.obra_id = s.obra_id
     and op.semana = s.semana
     and op.estado = 'valida'
   group by s.obra_id, s.semana, s.minimo
)
select obra_id,
       punto_id,
       semana,
       base,
       (base < minimo) as pocas_opiniones,
       case when base < minimo then null else round(promedio::numeric, 2) end as promedio
  from punto
union all
select obra_id,
       punto_id,
       semana,
       base,
       (base < minimo) as pocas_opiniones,
       case when base < minimo then null else round(promedio::numeric, 2) end as promedio
  from obra;

revoke all on public.v_resultado_punto, public.v_resultado_obra, public.v_tendencia_semanal
  from anon, authenticated;
grant select on public.v_resultado_punto, public.v_resultado_obra, public.v_tendencia_semanal
  to anon, authenticated, service_role;

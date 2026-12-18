-- T035/T036/T039 (US6 y US7): anonimización programada de auditoría al vencer el plazo y vistas
-- de solo lectura para consultar auditoría y funcionarios (FR-015, FR-031, FR-032; D-56).
-- Compatible con el código anterior: solo agrega objetos nuevos. Sin SECURITY DEFINER.
-- Todas las vistas usan WITH (security_invoker = true) y son solo para service_role.

create index if not exists auditoria_pendiente_anonimizar_idx
  on public.auditoria (anonimizar_en)
  where persona_id is not null or persona_nombre is not null;

-- Anula persona_id y persona_nombre cuando vence anonimizar_en, conservando acción, elemento,
-- motivo, nota_interna, detalle y hora (FR-032, SC-009). Sin SECURITY DEFINER.
create function public.anonimizar_auditoria(p_ahora timestamptz default now()) returns integer
  language plpgsql
  set search_path = ''
as $$
declare
  cantidad integer := 0;
begin
  update public.auditoria
     set persona_id = null,
         persona_nombre = null
   where anonimizar_en <= p_ahora
     and (persona_id is not null or persona_nombre is not null);
  get diagnostics cantidad = row_count;
  return cantidad;
end;
$$;

revoke all on function public.anonimizar_auditoria(timestamptz) from public, anon, authenticated;
grant execute on function public.anonimizar_auditoria(timestamptz) to service_role;

-- Vista de auditoría para el servidor con `obra_id` resuelto para filtrar (FR-015).
-- No expone columnas de comentario de `opiniones` (003 FR-009, comentarios.test.sql).
create view public.v_panel_auditoria with (security_invoker = true) as
select a.id,
       a.municipalidad_id,
       a.persona_id,
       a.persona_nombre,
       a.accion,
       a.elemento_tipo,
       a.elemento_id,
       a.motivo,
       a.nota_interna,
       a.creada_en,
       coalesce(
         case
           when a.detalle ->> 'obraId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             then (a.detalle ->> 'obraId')::uuid
           else null
         end,
         pf_cap.obra_id,
         op.obra_id,
         pf_grp.obra_id
       ) as obra_id
  from public.auditoria a
  left join public.capturas cap
    on a.elemento_tipo = 'foto' and cap.id::text = a.elemento_id
  left join public.puntos_foto pf_cap
    on pf_cap.id = cap.punto_id
  left join public.opiniones op
    on a.elemento_tipo = 'comentario' and op.id::text = a.elemento_id
  left join public.grupos_sospechosos grp
    on a.elemento_tipo = 'grupo' and grp.id::text = a.elemento_id
  left join public.puntos_foto pf_grp
    on pf_grp.id = grp.punto_id;

revoke all on public.v_panel_auditoria from public, anon, authenticated;
grant select on public.v_panel_auditoria to service_role;

-- Vista de funcionarios y su rol vigente para el servidor (FR-002, FR-017, FR-018).
create view public.v_panel_funcionarios with (security_invoker = true) as
select f.id,
       f.municipalidad_id,
       f.correo,
       f.nombre,
       f.estado,
       f.es_cuenta_demostracion,
       f.es_funcionario_prueba,
       f.creado_en,
       r.rol,
       r.asignado_en
  from public.funcionarios f
  join public.roles_funcionario r
    on r.funcionario_id = f.id
   and r.municipalidad_id = f.municipalidad_id;

revoke all on public.v_panel_funcionarios from public, anon, authenticated;
grant select on public.v_panel_funcionarios to service_role;

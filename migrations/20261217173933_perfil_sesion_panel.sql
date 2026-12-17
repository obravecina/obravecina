-- FR-001, FR-004, FR-034. Solo el servidor registra la actividad después del segundo paso.
-- La versión anterior no escribía en actividad_panel. Se mantiene su lectura con RLS.
revoke insert, update on public.actividad_panel from authenticated;
grant select on public.parametros_defecto to service_role;

create view public.perfil_sesion_panel with (security_invoker = true) as
select f.id, f.nombre, f.municipalidad_id as "municipalidadId", f.estado, r.rol,
       f.es_cuenta_demostracion as "cuentaDemo", m.es_demostracion as "municipioDemo",
       f.es_funcionario_prueba as "funcionarioPrueba",
       public.parametro_vigente('panel.sesion_max_horas', m.id)::int as "maxHoras",
       public.parametro_vigente('panel.sesion_inactividad_min', m.id)::int as "inactividadMin",
       public.parametro_vigente('auditoria.conservacion_anios', m.id)::int as "conservacionAnios"
  from public.funcionarios f
  join public.municipalidades m on m.id = f.municipalidad_id
  join public.roles_funcionario r on r.funcionario_id = f.id and r.municipalidad_id = m.id;

revoke all on public.perfil_sesion_panel from public, anon, authenticated;
grant select on public.perfil_sesion_panel to service_role;

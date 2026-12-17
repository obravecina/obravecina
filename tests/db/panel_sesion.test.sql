begin;
select plan(7);
select has_view('public', 'perfil_sesion_panel', 'FR-001: el servidor consulta el perfil de la sesión');
select ok(exists (
  select 1 from pg_class where oid = to_regclass('public.perfil_sesion_panel')
    and 'security_invoker=true' = any(reloptions)
), 'FR-001: la vista aplica los permisos de quien la usa');
select ok(not has_table_privilege('authenticated','public.actividad_panel','INSERT,UPDATE'),
  'FR-034: una persona no puede extender su propia actividad por la API de datos');
select ok(not has_table_privilege('authenticated','public.perfil_sesion_panel','SELECT'),
  'FR-001: el navegador no puede consultar perfiles directamente');
insert into public.municipalidades(id,nombre) values
  ('00000000-0000-4000-8000-0000000000aa','Prueba A'),
  ('00000000-0000-4000-8000-0000000000bb','Prueba B');
insert into public.funcionarios(id,nombre,municipalidad_id,correo,estado)
 values ('prueba-sesion','Prueba','00000000-0000-4000-8000-0000000000aa','a@example.test','activo');
insert into public.roles_funcionario(funcionario_id,municipalidad_id,rol)
 values ('prueba-sesion','00000000-0000-4000-8000-0000000000bb','administracion'),
        ('prueba-sesion','00000000-0000-4000-8000-0000000000aa','lectura');
select ok(not has_table_privilege('authenticated','public.recuperacion_panel','SELECT,INSERT,UPDATE,DELETE')
  and not has_table_privilege('anon','public.recuperacion_panel','SELECT,INSERT,UPDATE,DELETE'),
  'FR-022: el cliente no accede a los resúmenes de recuperación');
set local role service_role;
select results_eq($$select rol from public.perfil_sesion_panel where id='prueba-sesion'$$,
  $$values ('lectura'::text)$$,'FR-001: nunca toma el rol de otra municipalidad');
select results_eq($$select "maxHoras","inactividadMin" from public.perfil_sesion_panel where id='prueba-sesion'$$,
  $$values (12,30)$$,'FR-034: los límites vienen del catálogo');
select * from finish();
rollback;

-- T019/T020/T024: marca de demostración inmutable (FR-027), reinicio de demostración que conserva
-- al funcionario de prueba y no toca otra municipalidad (FR-026, FR-038, SC-008), y vistas del
-- panel con security_invoker = true y sin SECURITY DEFINER.
begin;
select plan(12);

select ok(
  not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
  ),
  'principio XI: ninguna función de public es SECURITY DEFINER');

select ok(
  exists (
    select 1 from pg_class where oid = to_regclass('public.v_panel_obras')
      and 'security_invoker=true' = any(reloptions)
  ),
  'FR-005: v_panel_obras usa security_invoker = true');

select ok(
  exists (
    select 1 from pg_class where oid = to_regclass('public.v_panel_puntos_obra')
      and 'security_invoker=true' = any(reloptions)
  ),
  'FR-006: v_panel_puntos_obra usa security_invoker = true');

select ok(
  exists (
    select 1 from pg_class where oid = to_regclass('public.v_panel_grupos_obra')
      and 'security_invoker=true' = any(reloptions)
  ),
  'FR-005: v_panel_grupos_obra usa security_invoker = true');

select ok(
  not has_table_privilege('anon', 'public.v_panel_obras', 'SELECT')
    and not has_table_privilege('authenticated', 'public.v_panel_obras', 'SELECT'),
  'FR-005: solo service_role lee v_panel_obras');

select ok(
  not has_function_privilege('anon', 'public.reiniciar_demostracion()', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.reiniciar_demostracion()', 'EXECUTE'),
  'FR-026: solo service_role ejecuta reiniciar_demostracion');

-- FR-027: ni siquiera service_role puede cambiar es_demostracion después de crear la municipalidad.
insert into public.municipalidades (id, nombre, es_demostracion) values
  ('00000000-0000-4000-8000-0000000000d2', 'Otra municipalidad', false);

set local role service_role;
select throws_ok(
  $$update public.municipalidades set es_demostracion = false where id = 'd0000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'FR-027: no se puede quitar la marca de demostración');

select throws_ok(
  $$update public.municipalidades set es_demostracion = true where id = '00000000-0000-4000-8000-0000000000d2'$$,
  '42501', null, 'FR-027: no se puede poner la marca de demostración después');

-- Datos de prueba para verificar reinicio de FR-026 y conservación de FR-038.
insert into public.funcionarios (id, municipalidad_id, correo, nombre, estado, es_cuenta_demostracion, es_funcionario_prueba) values
  ('demo-btn-test', 'd0000000-0000-4000-8000-000000000001', 'btn@example.test', 'Botón', 'activo', true, false),
  ('demo-prueba-test', 'd0000000-0000-4000-8000-000000000001', 'prueba@example.test', 'Prueba', 'activo', false, true),
  ('demo-extra-test', 'd0000000-0000-4000-8000-000000000001', 'extra@example.test', 'Extra', 'activo', false, false);
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('demo-btn-test', 'd0000000-0000-4000-8000-000000000001', 'moderacion'),
  ('demo-prueba-test', 'd0000000-0000-4000-8000-000000000001', 'moderacion'),
  ('demo-extra-test', 'd0000000-0000-4000-8000-000000000001', 'lectura');

insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-0000000000d9', 'd0000000-0000-4000-8000-000000000001', '9999991', 'Obra temporal demo', 'activa'),
  ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000d2', '9999992', 'Obra otra muni', 'activa');

insert into public.auditoria (municipalidad_id, persona_id, persona_nombre, accion, elemento_tipo, creada_en, anonimizar_en) values
  ('d0000000-0000-4000-8000-000000000001', 'demo-btn-test', 'Botón', 'foto.aprobada', 'foto', now(), now() + interval '5 years'),
  ('00000000-0000-4000-8000-0000000000d2', 'otro', 'Otro', 'foto.aprobada', 'foto', now(), now() + interval '5 years');

select ok(public.reiniciar_demostracion() > 0, 'FR-026: reiniciar_demostracion limpia datos añadidos');

select is(
  (select count(*)::int from public.obras where municipalidad_id = 'd0000000-0000-4000-8000-000000000001'),
  1, 'FR-026 SC-008: la demostración vuelve a su única obra inicial');

select is(
  (select count(*)::int from public.funcionarios where municipalidad_id = 'd0000000-0000-4000-8000-000000000001'
    and id in ('demo-btn-test', 'demo-prueba-test')),
  2, 'FR-038: la cuenta de demostración y el funcionario de prueba permanecen');

select is(
  (select count(*)::int from public.auditoria where municipalidad_id = '00000000-0000-4000-8000-0000000000d2'),
  1, 'SC-008: la auditoría de otra municipalidad no cambia');

reset role;
select * from finish();
rollback;

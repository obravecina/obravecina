-- T037: aislamiento entre municipalidades y rol desde tabla, no desde la credencial
-- (FR-016, FR-017, FR-018, FR-021, SC-001).
begin;
select plan(21);

select ok(
  not exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~* 'jwt\.claims.*rol'
  ),
  'FR-017: ninguna política RLS lee rol desde request.jwt.claims');

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000000a1', 'Municipalidad aislamiento A'),
  ('00000000-0000-4000-8000-0000000000b1', 'Municipalidad aislamiento B');

select throws_ok(
  $$insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol)
    values ('func-invalido', '00000000-0000-4000-8000-0000000000a1', 'aprobador')$$,
  '23514', null, 'FR-018: roles_funcionario rechaza el rol aprobador');

insert into public.funcionarios (id, municipalidad_id, correo, nombre, estado) values
  ('ais-admin-a', '00000000-0000-4000-8000-0000000000a1', 'admin-a@example.test', 'Admin A', 'activo'),
  ('ais-lect-a', '00000000-0000-4000-8000-0000000000a1', 'lect-a@example.test', 'Lectura A', 'activo'),
  ('ais-admin-b', '00000000-0000-4000-8000-0000000000b1', 'admin-b@example.test', 'Admin B', 'activo');

insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('ais-admin-a', '00000000-0000-4000-8000-0000000000a1', 'administracion'),
  ('ais-lect-a', '00000000-0000-4000-8000-0000000000a1', 'lectura'),
  ('ais-admin-b', '00000000-0000-4000-8000-0000000000b1', 'administracion');

insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000a1',
   'AISA-001', 'Obra A', 'activa'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000b1',
   'AISB-001', 'Obra B', 'activa');

insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values
  ('00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000a2',
   'APSA2345', 'Punto A', -12.1, -77.03, 25, 45, 0, 'activo'),
  ('00000000-0000-4000-8000-0000000000b3', '00000000-0000-4000-8000-0000000000b2',
   'APSB2345', 'Punto B', -12.1, -77.03, 25, 45, 0, 'activo');

set local role service_role;
insert into public.actividad_panel (funcionario_id, inicio, ultimo_uso) values
  ('ais-admin-a', now() - interval '10 minutes', now()),
  ('ais-admin-b', now() - interval '10 minutes', now());

insert into public.auditoria (
  id, municipalidad_id, persona_id, persona_nombre, accion, elemento_tipo, elemento_id,
  creada_en, anonimizar_en
) values
  ('00000000-0000-4000-8000-0000000000a4', '00000000-0000-4000-8000-0000000000a1',
   'ais-admin-a', 'Admin A', 'foto.aprobada', 'foto', '00000000-0000-4000-8000-0000000000a5',
   now(), now() + interval '5 years'),
  ('00000000-0000-4000-8000-0000000000b4', '00000000-0000-4000-8000-0000000000b1',
   'ais-admin-b', 'Admin B', 'foto.aprobada', 'foto', '00000000-0000-4000-8000-0000000000b5',
   now(), now() + interval '5 years');

insert into public.capturas
  (id, punto_id, capturada_en, enviada_en, modo_guia, id_anonimo_dia, estado, objeto, revisada_en)
values
  ('00000000-0000-4000-8000-0000000000a5', '00000000-0000-4000-8000-0000000000a3',
   now() - interval '1 day', now() - interval '1 day', 'completa', repeat('a', 43),
   'revisada', 'revisadas/00000000-0000-4000-8000-0000000000a5.webp', now() - interval '1 day'),
  ('00000000-0000-4000-8000-0000000000b5', '00000000-0000-4000-8000-0000000000b3',
   now() - interval '1 day', now() - interval '1 day', 'completa', repeat('b', 43),
   'revisada', 'revisadas/00000000-0000-4000-8000-0000000000b5.webp', now() - interval '1 day');

insert into public.grupos_sospechosos
  (id, punto_id, dia, calificacion, temas, cantidad, redes, telefonos, estado)
values
  ('00000000-0000-4000-8000-0000000000a6', '00000000-0000-4000-8000-0000000000a3',
   '2026-12-16', 2, '{}', 22, 2, 2, 'separado'),
  ('00000000-0000-4000-8000-0000000000b6', '00000000-0000-4000-8000-0000000000b3',
   '2026-12-16', 2, '{}', 22, 2, 2, 'separado');

insert into public.opiniones
  (id, punto_id, obra_id, semana, calificacion, temas, comentario, comentario_tuvo_ocultamiento,
   estado_comentario, id_anonimo_semana, estado)
values
  ('00000000-0000-4000-8000-0000000000b7', '00000000-0000-4000-8000-0000000000b3',
   '00000000-0000-4000-8000-0000000000b2', '2026-12-14', 3, '{}',
   'Comentario privado B', false, 'pendiente', repeat('c', 43), 'valida');

insert into public.temas (id, municipalidad_id, texto_es, texto_en, orden, estado) values
  ('00000000-0000-4000-8000-0000000000b8', '00000000-0000-4000-8000-0000000000b1',
   'Ruido B', 'Noise B', 1, 'activo');
reset role;

-- Admin A no lee datos de B.
select set_config('request.jwt.claims', '{"sub":"ais-admin-a","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.funcionarios
    where municipalidad_id = '00000000-0000-4000-8000-0000000000b1'),
  0, 'FR-016 SC-001: admin A no lee funcionarios de B');
select is(
  (select count(*)::int from public.roles_funcionario
    where municipalidad_id = '00000000-0000-4000-8000-0000000000b1'),
  0, 'FR-016 SC-001: admin A no lee roles_funcionario de B');
select is(
  (select count(*)::int from public.actividad_panel where funcionario_id = 'ais-admin-b'),
  0, 'FR-016 SC-001: admin A no lee actividad_panel de B');
select is(
  (select count(*)::int from public.auditoria
    where municipalidad_id = '00000000-0000-4000-8000-0000000000b1'),
  0, 'FR-016 SC-001: admin A no lee auditoria de B');
select is(
  (select count(*)::int from public.capturas
    where id = '00000000-0000-4000-8000-0000000000b5'),
  0, 'FR-016 SC-001: admin A no lee capturas revisadas de B');
select is(
  (select count(*)::int from public.opiniones
    where id = '00000000-0000-4000-8000-0000000000b7'),
  0, 'FR-016 SC-001: admin A no lee opiniones de B');
select is(
  (select count(*)::int from public.grupos_sospechosos
    where id = '00000000-0000-4000-8000-0000000000b6'),
  0, 'FR-016 SC-001: admin A no lee grupos sospechosos de B');

-- Admin A no modifica datos de B.
update public.capturas
   set estado = 'aprobada', moderada_por = 'ais-admin-a', moderada_en = now()
 where id = '00000000-0000-4000-8000-0000000000b5';
update public.opiniones
   set estado_comentario = 'aprobado'
 where id = '00000000-0000-4000-8000-0000000000b7';
update public.grupos_sospechosos
   set estado = 'reintegrado', decidido_por = 'ais-admin-a', decidido_en = now()
 where id = '00000000-0000-4000-8000-0000000000b6';
update public.temas
   set texto_es = 'Alterado'
 where id = '00000000-0000-4000-8000-0000000000b8';

select throws_ok(
  $$insert into public.funcionarios (id, municipalidad_id, correo, nombre, estado)
    values ('intruso', '00000000-0000-4000-8000-0000000000b1', 'x@example.test', 'X', 'activo')$$,
  '42501', null, 'FR-016: authenticated no inserta funcionarios');
select throws_ok(
  $$insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol)
    values ('ais-admin-a', '00000000-0000-4000-8000-0000000000b1', 'administracion')$$,
  '42501', null, 'FR-016: authenticated no inserta roles_funcionario');
select throws_ok(
  $$delete from public.funcionarios where id = 'ais-admin-b'$$,
  '42501', null, 'FR-016: authenticated no borra funcionarios');
reset role;

select is(
  (select estado from public.capturas where id = '00000000-0000-4000-8000-0000000000b5'),
  'revisada', 'FR-016 SC-001: captura de B sigue revisada');
select is(
  (select estado_comentario from public.opiniones where id = '00000000-0000-4000-8000-0000000000b7'),
  'pendiente', 'FR-016 SC-001: comentario de B sigue pendiente');
select is(
  (select estado from public.grupos_sospechosos where id = '00000000-0000-4000-8000-0000000000b6'),
  'separado', 'FR-016 SC-001: grupo de B sigue separado');
select is(
  (select texto_es from public.temas where id = '00000000-0000-4000-8000-0000000000b8'),
  'Ruido B', 'FR-016 SC-001: tema de B sigue igual');

-- Lectura A con un reclamo falso "rol":"administracion" en el JWT sigue siendo lectura.
select set_config(
  'request.jwt.claims',
  '{"sub":"ais-lect-a","role":"authenticated","rol":"administracion","app_metadata":{"rol":"administracion"}}',
  true
);
set local role authenticated;
select is(
  (select count(*)::int from public.auditoria
    where municipalidad_id = '00000000-0000-4000-8000-0000000000a1'),
  0, 'FR-017: reclamo falso rol=administracion en JWT no abre auditoria');
update public.capturas
   set estado = 'aprobada', moderada_por = 'ais-lect-a', moderada_en = now()
 where id = '00000000-0000-4000-8000-0000000000a5';
update public.grupos_sospechosos
   set estado = 'reintegrado', decidido_por = 'ais-lect-a', decidido_en = now()
 where id = '00000000-0000-4000-8000-0000000000a6';
reset role;

select is(
  (select estado from public.capturas where id = '00000000-0000-4000-8000-0000000000a5'),
  'revisada', 'FR-017: reclamo falso en JWT no permite aprobar captura');
select is(
  (select estado from public.grupos_sospechosos where id = '00000000-0000-4000-8000-0000000000a6'),
  'separado', 'FR-017: reclamo falso en JWT no permite decidir grupo');

select ok(
  not has_table_privilege('anon', 'public.funcionarios', 'SELECT')
    and not has_table_privilege('anon', 'public.roles_funcionario', 'SELECT')
    and not has_table_privilege('anon', 'public.actividad_panel', 'SELECT')
    and not has_table_privilege('anon', 'public.auditoria', 'SELECT'),
  'FR-016: anon no tiene SELECT sobre tablas del panel');

select ok(
  case
    when to_regclass('public.v_panel_auditoria') is not null
     and to_regclass('public.v_panel_funcionarios') is not null then
      exists (
        select 1 from pg_class
         where oid = to_regclass('public.v_panel_auditoria')
           and 'security_invoker=true' = any(reloptions)
      )
      and exists (
        select 1 from pg_class
         where oid = to_regclass('public.v_panel_funcionarios')
           and 'security_invoker=true' = any(reloptions)
      )
      and not has_table_privilege('anon', 'public.v_panel_auditoria', 'SELECT')
      and not has_table_privilege('authenticated', 'public.v_panel_auditoria', 'SELECT')
      and not has_table_privilege('anon', 'public.v_panel_funcionarios', 'SELECT')
      and not has_table_privilege('authenticated', 'public.v_panel_funcionarios', 'SELECT')
    else false
  end,
  'FR-015 FR-016: v_panel_auditoria y v_panel_funcionarios usan security_invoker y son solo de service_role');

select * from finish();
rollback;

-- 009 T019: operadores, avisos y auditoría de la instalación (FR-001, FR-023, FR-024, SC-008;
-- D-131, D-132, D-135). Solo datos de demostración (principio X).
begin;
select * from no_plan();

insert into public.operadores (id, correo, nombre, estado, factor_confirmado_en, invitado_por) values
  ('op-a', 'a@demo.example', 'Operador A', 'activo', now(), null),
  ('op-b', 'b@demo.example', 'Operador B', 'activo', now(), 'op-a'),
  ('op-inv', 'inv@demo.example', 'Operador invitado', 'invitado', null, 'op-a'),
  ('op-sin', 'sin@demo.example', 'Operador sin factor', 'activo', null, 'op-a'),
  ('op-baja', 'baja@demo.example', 'Operador de baja', 'de_baja', now(), 'op-a');
insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000009201', 'Municipalidad operadores');
insert into public.funcionarios (id, municipalidad_id, correo, nombre, estado) values
  ('fun-op', '00000000-0000-4000-8000-000000009201', 'f@demo.example', 'Funcionaria', 'activo');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('fun-op', '00000000-0000-4000-8000-000000009201', 'administracion');

-- Restricciones de las columnas
select throws_ok($$insert into public.operadores (id, correo, nombre, estado)
  values ('', 'x@demo.example', 'X', 'activo')$$, '23514', null, 'operadores.id no vacío');
select throws_ok($$insert into public.operadores (id, correo, nombre, estado)
  values ('op-x', 'ab', 'X', 'activo')$$, '23514', null, 'operadores.correo de 3 a 254');
select throws_ok($$insert into public.operadores (id, correo, nombre, estado)
  values ('op-x', 'A@DEMO.example', 'X', 'activo')$$, '23505', null, 'operadores.correo único en minúsculas');
select throws_ok($$insert into public.operadores (id, correo, nombre, estado)
  values ('op-x', 'x@demo.example', '', 'activo')$$, '23514', null, 'operadores.nombre de 1 a 120');
select throws_ok($$insert into public.operadores (id, correo, nombre, estado)
  values ('op-x', 'x@demo.example', 'X', 'otro')$$, '23514', null, 'operadores.estado conocido');
select throws_ok($$insert into public.operadores (id, correo, nombre, estado, factor_confirmado_en)
  values ('op-x', 'x@demo.example', 'X', 'invitado', now())$$, '23514', null,
  'un invitado no tiene el factor confirmado');
select throws_ok($$insert into public.operadores (id, correo, nombre, estado, invitado_por)
  values ('op-x', 'x@demo.example', 'X', 'activo', 'op-x')$$, '23514', null, 'no se invita a sí mismo');

-- es_operador()
create function pg_temp.es_op(quien text) returns boolean language plpgsql as $$
declare r boolean;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select public.es_operador() into r;
  reset role;
  return r;
end $$;
select is(pg_temp.es_op('op-a'), true, 'es_operador: activo con factor');
select is(pg_temp.es_op('op-inv'), false, 'es_operador: invitado no');
select is(pg_temp.es_op('op-sin'), false, 'es_operador: sin factor no');
select is(pg_temp.es_op('op-baja'), false, 'es_operador: de baja no');
select is(pg_temp.es_op('fun-op'), false, 'es_operador: funcionaria no');

-- RLS de operadores
select set_config('request.jwt.claims', '{"sub":"op-a","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.operadores), 1, 'authenticated solo ve su fila');
select is((select id from public.operadores), 'op-a', 'la fila es la propia');
select throws_ok($$insert into public.operadores (id, correo, nombre, estado)
  values ('op-y', 'y@demo.example', 'Y', 'activo')$$, '42501', null, 'authenticated no inserta operadores');
select throws_ok($$update public.operadores set nombre = 'Cambiado' where id = 'op-a'$$, '42501', null,
  'authenticated no actualiza operadores');
reset role;
set local role anon;
select throws_ok($$select * from public.operadores$$, '42501', null, 'anon no tiene nada en operadores');
reset role;

-- Último operador activo (el de 'op-sin' ya no cuenta como activo)
update public.operadores set estado = 'de_baja', baja_en = now() where id = 'op-sin';
update public.operadores set estado = 'de_baja', baja_en = now() where id = 'op-b';
select throws_ok($$update public.operadores set estado = 'de_baja', baja_en = now() where id = 'op-a'$$,
  '23514', null, 'FR-024: no se da de baja al último activo (postgres)');
set local role service_role;
select throws_ok($$update public.operadores set estado = 'de_baja', baja_en = now() where id = 'op-a'$$,
  '23514', 'ultimo_operador: no se puede dar de baja al último operador activo',
  'FR-024: tampoco como service_role');
reset role;
update public.operadores set estado = 'activo', baja_en = null where id = 'op-b';
select lives_ok($$update public.operadores set estado = 'de_baja', baja_en = now() where id = 'op-b'$$,
  'con otro activo, sí se da de baja');
update public.operadores set estado = 'activo', baja_en = null where id = 'op-b';

-- Conjuntos disjuntos, en los dos sentidos
select throws_ok($$insert into public.operadores (id, correo, nombre, estado)
  values ('fun-op', 'z@demo.example', 'Z', 'activo')$$, '23514', null,
  'un operador no puede ser funcionaria');
select throws_ok($$insert into public.funcionarios (id, municipalidad_id, correo, nombre, estado)
  values ('op-a', '00000000-0000-4000-8000-000000009201', 'oa@demo.example', 'OA', 'activo')$$,
  '23514', null, 'una funcionaria no puede ser operador (funcionarios)');
select throws_ok($$insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol)
  values ('op-a', '00000000-0000-4000-8000-000000009201', 'lectura')$$, '23514', null,
  'una funcionaria no puede ser operador (roles_funcionario)');

-- Avisos
insert into public.avisos_operador (id, destinatario_id, operador_nuevo_id) values
  ('00000000-0000-4000-8000-0000000092a1', 'op-a', 'op-b'),
  ('00000000-0000-4000-8000-0000000092a2', 'op-b', 'op-a');
select set_config('request.jwt.claims', '{"sub":"op-a","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.avisos_operador), 1, 'el destinatario lee solo los suyos');
update public.avisos_operador set visto_en = now();
select isnt((select visto_en from public.avisos_operador), null, 'el destinatario marca visto lo suyo');
select throws_ok($$update public.avisos_operador set visto_en = null$$, '42501', null,
  'no se desmarca (solo de null a una fecha)');
select throws_ok($$update public.avisos_operador set destinatario_id = 'op-b'$$, '42501', null,
  'no se cambia nada más que visto_en');
reset role;
select is((select visto_en from public.avisos_operador where destinatario_id = 'op-b'), null,
  'no marca el aviso de otro');

-- Auditoría de la instalación
insert into public.auditoria_instalacion (id, operador_id, operador_nombre, accion, anonimizar_en)
values ('00000000-0000-4000-8000-0000000092b1', 'op-a', 'Operador A', 'operador.instalado',
  now() + interval '5 years');
select throws_ok($$insert into public.auditoria_instalacion (accion, motivo, anonimizar_en)
  values ('operador.factor_reiniciado', null, now())$$, '23514', null, 'el reinicio de factor exige motivo');
select throws_ok($$insert into public.auditoria_instalacion (accion, motivo, anonimizar_en)
  values ('administradora.factor_reiniciado', 'perdió el teléfono', now())$$, '23514', null,
  'el reinicio de una administradora exige canal de verificación');
select throws_ok($$insert into public.auditoria_instalacion (accion, motivo, canal_verificacion, anonimizar_en)
  values ('administradora.factor_reiniciado', 'perdió el teléfono', 'whatsapp', now())$$, '23514', null,
  'el canal es uno de los tres');
select lives_ok($$insert into public.auditoria_instalacion (accion, motivo, canal_verificacion, anonimizar_en)
  values ('administradora.factor_reiniciado', 'perdió el teléfono', 'oficio', now())$$,
  'reinicio válido');
select throws_ok($$update public.auditoria_instalacion set accion = 'otra'$$, '42501', null,
  'la auditoría solo se agrega (update)');
select throws_ok($$delete from public.auditoria_instalacion$$, '42501', null,
  'la auditoría solo se agrega (delete)');
select lives_ok($$update public.auditoria_instalacion set operador_id = null, operador_nombre = null
  where id = '00000000-0000-4000-8000-0000000092b1'$$, 'se puede anonimizar');
select set_config('request.jwt.claims', '{"sub":"op-a","role":"authenticated"}', true);
set local role authenticated;
select cmp_ok((select count(*)::int from public.auditoria_instalacion), '>=', 1, 'el operador la lee');
select throws_ok($$insert into public.auditoria_instalacion (accion, anonimizar_en)
  values ('x', now())$$, '42501', null, 'el operador no escribe la auditoría');
reset role;
select set_config('request.jwt.claims', '{"sub":"fun-op","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.auditoria_instalacion), 0, 'la funcionaria no la lee');
reset role;

select * from finish();
rollback;

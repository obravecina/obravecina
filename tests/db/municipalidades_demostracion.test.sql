-- 009 T021: marca de demostración fija, alta de municipalidades y administradoras activas
-- (FR-003; D-136, D-137).
begin;
select * from no_plan();

-- Se parte de una instalación sin demostración (las semillas se quitan dentro de la transacción).
update public.puntos_foto set foto_referencia_id = null;
delete from public.versiones_reducidas;
delete from public.instantaneas_publicas;
delete from public.envios_webhook;
delete from public.suscripciones_webhook;
delete from public.avisos_punto_sin_fotos;
delete from public.cargas_csv;
delete from public.claves_api;
delete from public.eventos_salida;
delete from public.respuestas;
delete from public.huellas_opinion;
delete from public.opiniones;
delete from public.grupos_sospechosos;
delete from public.capturas;
delete from public.cupos_propuesta;
delete from public.propuestas_punto;
delete from public.casos;
delete from public.preguntas_frecuentes;
delete from public.fichas_obra;
delete from public.palabras_clave;
delete from public.consumo_ia;
delete from public.canales_oficiales;
delete from public.valores_parametro;
delete from public.auditoria;
delete from public.roles_funcionario;
delete from public.actividad_panel;
delete from public.funcionarios;
delete from public.puntos_foto;
delete from public.temas;
delete from public.obras;
delete from public.municipalidades;

insert into public.operadores (id, correo, nombre, estado, factor_confirmado_en)
  values ('op-m', 'm@demo.example', 'Operador M', 'activo', now());

select is(public.crear_municipalidad('Municipalidad normal', 'pe', false, 'op-m') is not null, true,
  'crear_municipalidad crea una común');
select is((select count(*)::int from public.obras
            where municipalidad_id in (select id from public.municipalidades where not es_demostracion)),
  0, 'una municipalidad común no recibe semillas');
select is((select count(*)::int from public.auditoria_instalacion where accion = 'municipalidad.creada'), 1,
  'escribe municipalidad.creada en auditoria_instalacion');
select is((select count(*)::int from public.auditoria
            where accion = 'municipalidad.creada' and elemento_tipo = 'municipalidad' and persona_id = 'op-m'), 1,
  'y en auditoria, con elemento_tipo municipalidad');

select lives_ok($$select public.crear_municipalidad('Municipalidad demo', 'pe', true, 'op-m')$$,
  'crear_municipalidad crea la de demostración');
select is((select count(*)::int from public.obras where cui = 'DEMO-0001'), 1,
  'la demostración se siembra solo si se pide');
select is((select count(*)::int from public.puntos_foto), 3, 'con sus tres puntos');
select throws_ok($$select public.crear_municipalidad('Otra demo', 'pe', true, 'op-m')$$, '23505', null,
  'una segunda de demostración falla');
select throws_ok($$select public.crear_municipalidad('Municipalidad en zz', 'zz', false, 'op-m')$$,
  '23503', null, 'rechaza un país inexistente');

-- La marca no cambia, en los dos sentidos, tampoco como service_role
set local role service_role;
select throws_ok($$update public.municipalidades set es_demostracion = false where es_demostracion$$,
  '42501', null, 'la demostración no deja de serlo (service_role)');
select throws_ok($$update public.municipalidades set es_demostracion = true where not es_demostracion$$,
  '42501', null, 'una común no pasa a demostración (service_role)');
reset role;
select ok((select count(*) from pg_trigger where tgname = 'municipalidades_demostracion_fija') = 1,
  'existe municipalidades_demostracion_fija');

select is((select pais from public.municipalidades where nombre = 'Municipalidad normal'), 'pe',
  'municipalidades.pais por defecto es pe');

-- contar_administradoras_activas
insert into public.funcionarios (id, municipalidad_id, correo, nombre, estado)
select v.id, m.id, v.correo, v.id, v.estado
  from public.municipalidades m,
       (values ('adm-1', 'a1@demo.example', 'activo'), ('adm-2', 'a2@demo.example', 'de_baja'),
               ('adm-3', 'a3@demo.example', 'activo'), ('adm-4', 'a4@demo.example', 'invitado')) v(id, correo, estado)
 where m.nombre = 'Municipalidad normal';
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol)
select v.id, m.id, v.rol
  from public.municipalidades m,
       (values ('adm-1', 'administracion'), ('adm-2', 'administracion'),
               ('adm-3', 'moderacion'), ('adm-4', 'administracion')) v(id, rol)
 where m.nombre = 'Municipalidad normal';
select is(public.contar_administradoras_activas((select id from public.municipalidades where nombre = 'Municipalidad normal')),
  1, 'cuenta solo administracion con estado activo');

select throws_ok($$insert into public.auditoria (municipalidad_id, accion, elemento_tipo, anonimizar_en)
  select id, 'x', 'otra_cosa', now() from public.municipalidades limit 1$$, '23514', null,
  'auditoria.elemento_tipo sigue siendo una lista');
select lives_ok($$insert into public.auditoria (municipalidad_id, accion, elemento_tipo, anonimizar_en)
  select id, 'x', 'municipalidad', now() from public.municipalidades limit 1$$, 'acepta municipalidad');

set local role authenticated;
select throws_ok($$select public.crear_municipalidad('Intruso', 'pe', false, null)$$, '42501', null,
  'authenticated no ejecuta crear_municipalidad');
reset role;

select * from finish();
rollback;

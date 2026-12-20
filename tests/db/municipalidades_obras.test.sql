-- T020: municipalidades y obras (001/data-model.md). anon y authenticated leen solo lo público y
-- no escriben (principio III; D-03). Solo datos de demostración (principio X).
begin;
select plan(16);

select ok((select relrowsecurity from pg_class where oid = 'public.municipalidades'::regclass),
  'municipalidades tiene RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.obras'::regclass),
  'obras tiene RLS');

-- La prueba arma sus propios datos: quita las semillas de demostración (T023) dentro de la
-- transacción, que se deshace al final.
update public.puntos_foto set foto_referencia_id = null;
delete from public.capturas;
delete from public.opiniones;
delete from public.casos;
delete from public.preguntas_frecuentes;
delete from public.fichas_obra;
delete from public.consumo_ia;
delete from public.canales_oficiales;
delete from public.palabras_clave;
delete from public.propuestas_punto;
delete from public.cupos_propuesta;
delete from public.valores_parametro;
delete from public.puntos_foto;
delete from public.temas;
delete from public.roles_funcionario;
delete from public.actividad_panel;
delete from public.auditoria;
delete from public.funcionarios;
delete from public.obras;
delete from public.municipalidades;

insert into public.municipalidades (id, nombre, es_demostracion)
  values ('00000000-0000-4000-8000-000000000001', 'Municipalidad de Demostración', true);
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001',
   'DEMO-0001', 'Obra de demostración activa', 'activa'),
  ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000001',
   'DEMO-0002', 'Obra de demostración terminada', 'terminada'),
  ('00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000001',
   'DEMO-0003', 'Obra de demostración inactiva', 'inactiva');

select throws_ok(
  $$insert into public.municipalidades (nombre) values ('ab')$$,
  '23514', null, 'el nombre de la municipalidad tiene al menos 3 caracteres');
select throws_ok(
  $$insert into public.obras (municipalidad_id, cui, nombre, estado)
    values ('00000000-0000-4000-8000-000000000001', 'DEMO-0001', 'Repetida', 'activa')$$,
  '23505', null, 'el CUI es único');
select throws_ok(
  $$insert into public.obras (municipalidad_id, cui, nombre, estado)
    values ('00000000-0000-4000-8000-000000000001', 'DEMO-0009', 'Otra', 'borrador')$$,
  '23514', null, 'el estado de la obra es activa, terminada o inactiva');

set local role anon;
select is((select count(*)::int from public.municipalidades), 1, 'anon ve la municipalidad');
select is((select count(*)::int from public.obras), 2, 'anon ve solo las obras activas o terminadas');
select is((select count(*)::int from public.obras where estado = 'inactiva'), 0,
  'anon no ve las obras inactivas');
select throws_ok($$insert into public.municipalidades (nombre) values ('Otra municipalidad')$$,
  '42501', null, 'anon no crea municipalidades');
select throws_ok(
  $$insert into public.obras (municipalidad_id, cui, nombre, estado)
    values ('00000000-0000-4000-8000-000000000001', 'DEMO-0004', 'Nueva', 'activa')$$,
  '42501', null, 'anon no crea obras');
-- 008 (D-113 revisada): anon puede actualizar solo con el contexto de una clave; sin él no toca filas.
with u as (update public.obras set nombre = 'Cambiada' returning 1)
select is((select count(*)::int from u), 0, 'anon no cambia obras');
select throws_ok($$delete from public.obras$$, '42501', null, 'anon no borra obras');
reset role;

set local role authenticated;
select is((select count(*)::int from public.obras), 2,
  'authenticated ve las obras públicas (los roles por municipalidad llegan con la 004)');
select throws_ok($$insert into public.municipalidades (nombre) values ('Otra municipalidad')$$,
  '42501', null, 'authenticated no crea municipalidades');
select throws_ok($$update public.municipalidades set es_demostracion = false$$, '42501', null,
  'authenticated no cambia la marca de demostración');
reset role;

set local role service_role;
select lives_ok(
  $$update public.obras set nombre = 'Obra de demostración activa (editada)'
    where cui = 'DEMO-0001'$$,
  'service_role escribe desde el servidor (D-04)');
reset role;

select * from finish();
rollback;

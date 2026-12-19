-- 008 T008 (D-113, FR-008, principio III): el rol limitado de la API de obras.
begin;
select plan(10);

select has_role('obravecina_api', 'existe el rol obravecina_api');
select is((select rolcanlogin from pg_roles where rolname = 'obravecina_api'), false,
  'obravecina_api no puede iniciar sesión');
select is((select rolinherit from pg_roles where rolname = 'obravecina_api'), false,
  'obravecina_api no hereda privilegios');
select is((select rolbypassrls from pg_roles where rolname = 'obravecina_api'), false,
  'obravecina_api no se salta la RLS');
select is((select rolsuper from pg_roles where rolname = 'obravecina_api'), false,
  'obravecina_api no es superusuario');

select is(has_schema_privilege('obravecina_api', 'public', 'usage'), true,
  'obravecina_api usa el esquema public');

-- El rol que corre las pruebas puede asumirlo dentro de una transacción y vuelve al terminarla.
select lives_ok($$set local role obravecina_api$$, 'se puede set local role obravecina_api');
select is(current_user::text, 'obravecina_api', 'dentro de la transacción el rol es obravecina_api');
reset role;
select isnt(current_user::text, 'obravecina_api', 'tras reset role se vuelve al rol de la conexión');

-- Sin privilegios en ninguna tabla salvo los que conceden 20261219006200 y 20261219006300
-- (se completa al llegar a T019–T020).
select is(
  (select count(*)::int
     from information_schema.role_table_grants
    where grantee = 'obravecina_api'
      and table_schema = 'public'
      and table_name not in ('claves_api', 'obras', 'fichas_obra')),
  0, 'obravecina_api no tiene privilegios en otras tablas');

select * from finish();
rollback;

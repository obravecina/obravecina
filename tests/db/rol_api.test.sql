-- 008 T008 (D-113 revisada, FR-008, principio III): la API de obras entra como `anon`, sin rol
-- propio, sin `SET ROLE` y sin `SECURITY DEFINER`.
begin;
select plan(13);

select hasnt_role('obravecina_api', 'no se crea un rol propio para la API');
select has_role('anon', 'existe el rol anon');
select is((select rolbypassrls from pg_roles where rolname = 'anon'), false,
  'anon no se salta la RLS');
select is((select rolsuper from pg_roles where rolname = 'anon'), false, 'anon no es superusuario');
select is((select rolcanlogin from pg_roles where rolname = 'anon'), false,
  'anon no puede iniciar sesión');
select is(has_schema_privilege('anon', 'public', 'usage'), true, 'anon usa el esquema public');

select has_function('public', 'verificar_contexto_api', array['text'],
  'existe verificar_contexto_api(text)');
select is((select prosecdef from pg_proc where oid = 'public.verificar_contexto_api(text)'::regprocedure),
  false, 'verificar_contexto_api es SECURITY INVOKER');
select is(has_function_privilege('anon', 'public.verificar_contexto_api(text)', 'execute'), true,
  'anon ejecuta verificar_contexto_api');
select is(has_function_privilege('authenticated', 'public.verificar_contexto_api(text)', 'execute'),
  false, 'authenticated no la ejecuta');

set local role anon;
select is(
  (public.verificar_contexto_api('ovk_demo_ABCDEFGH_secreto') ->> 'rol'), 'anon',
  'la función corre como anon');
select is(
  (public.verificar_contexto_api('ovk_demo_ABCDEFGH_secreto') ->> 'salta_rls')::boolean, false,
  'y anon no salta la RLS');
select is(
  (public.verificar_contexto_api('ovk_demo_ABCDEFGH_secreto') ->> 'hash_fijado')::boolean, true,
  'fija el hash de la clave en la transacción');
reset role;

select * from finish();
rollback;

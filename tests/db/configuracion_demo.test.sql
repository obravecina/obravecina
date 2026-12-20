-- 009 T024 (D-145): reiniciar_demostracion() vuelve la configuración de la demostración a su
-- semilla y no toca la de instalación, la de otra municipalidad, `paises` ni `valores_pais`.
begin;
select * from no_plan();

insert into public.municipalidades (id, nombre) values ('00000000-0000-4000-8000-000000009401', 'Municipalidad ajena');
insert into public.obras (id, municipalidad_id, cui, nombre, estado)
  values ('00000000-0000-4000-8000-000000009411', '00000000-0000-4000-8000-000000009401', 'AJE-0001', 'Obra ajena', 'activa');

insert into public.valores_pais (pais, clave, valor) values ('pe', 'difuminado.umbral_caras', '0.3');
insert into public.valores_parametro (nivel, municipalidad_id, clave, valor, cambiado_por) values
  ('instalacion', null, 'opinion.huella_red_horas', '36', 'op-demo'),
  ('municipalidad', 'd0000000-0000-4000-8000-000000000001', 'opinion.minimo_publicar', '20', 'adm-demo'),
  ('municipalidad', '00000000-0000-4000-8000-000000009401', 'opinion.minimo_publicar', '30', 'adm-ajena');
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, clave, valor, cambiado_por) values
  ('obra', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000011', 'obra.puntos_max_activos', '6', 'adm-demo');
insert into public.valores_parametro (nivel, municipalidad_id, punto_id, clave, valor, cambiado_por) values
  ('punto', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000021', 'captura.radio_validacion_m', '22', 'adm-demo');

set local role service_role;
select lives_ok($$select public.reiniciar_demostracion()$$, 'el reinicio corre');
reset role;

select is((select count(*)::int from public.valores_parametro
            where municipalidad_id = 'd0000000-0000-4000-8000-000000000001'), 0,
  'los valores de la demostración (municipalidad, obra y punto) vuelven a la semilla');
select is((select count(*)::int from public.valores_parametro where nivel = 'instalacion'), 1,
  'el de instalación no se toca');
select is((select count(*)::int from public.valores_parametro
            where municipalidad_id = '00000000-0000-4000-8000-000000009401'), 1,
  'el de otra municipalidad no se toca');
select is((select count(*)::int from public.valores_pais where clave = 'difuminado.umbral_caras'), 1,
  'valores_pais no se toca');
select is((select count(*)::int from public.paises), 1, 'paises no se toca');

select is((select count(*) from pg_proc where proname = 'reiniciar_demostracion' and prosecdef), 0::bigint,
  'sin privilegios de dueño');
select is(has_function_privilege('anon', 'public.reiniciar_demostracion()', 'execute'), false, 'anon no ejecuta');
select is(has_function_privilege('authenticated', 'public.reiniciar_demostracion()', 'execute'), false, 'authenticated no ejecuta');
select is(has_function_privilege('service_role', 'public.reiniciar_demostracion()', 'execute'), true, 'service_role sí');

select * from finish();
rollback;

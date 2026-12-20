-- 009 T022: valores_parametro en todos los niveles (FR-009 a FR-014; D-138, D-140).
begin;
select * from no_plan();

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000009501', 'Municipalidad niveles A'),
  ('00000000-0000-4000-8000-000000009502', 'Municipalidad niveles B');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000009511', '00000000-0000-4000-8000-000000009501', 'NIV-A', 'Obra A', 'activa'),
  ('00000000-0000-4000-8000-000000009512', '00000000-0000-4000-8000-000000009502', 'NIV-B', 'Obra B', 'activa');
insert into public.puntos_foto (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado) values
  ('00000000-0000-4000-8000-000000009521', '00000000-0000-4000-8000-000000009511', 'NRV2345A', 'Punto A', -12.05, -77.04, 25, 90, 0, 'activo'),
  ('00000000-0000-4000-8000-000000009522', '00000000-0000-4000-8000-000000009512', 'NRV2345B', 'Punto B', -12.06, -77.05, 25, 90, 0, 'activo'),
  ('00000000-0000-4000-8000-000000009523', '00000000-0000-4000-8000-000000009511', 'NRV2345C', 'Punto C', -12.051, -77.041, 25, 90, 0, 'activo'),
  ('00000000-0000-4000-8000-000000009524', '00000000-0000-4000-8000-000000009511', 'NRV2345D', 'Punto D', -12.052, -77.042, 25, 90, 0, 'activo'),
  ('00000000-0000-4000-8000-000000009525', '00000000-0000-4000-8000-000000009511', 'NRV2345E', 'Punto E', -12.053, -77.043, 25, 90, 0, 'activo');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('niv-lectura', '00000000-0000-4000-8000-000000009501', 'lectura'),
  ('niv-admin', '00000000-0000-4000-8000-000000009501', 'administracion'),
  ('niv-admin-b', '00000000-0000-4000-8000-000000009502', 'administracion');
insert into public.operadores (id, correo, nombre, estado, factor_confirmado_en)
  values ('niv-op', 'niv@demo.example', 'Operador', 'activo', now());

-- Forma por nivel y FK de la clave
select throws_ok($$insert into public.valores_parametro (nivel, municipalidad_id, clave, valor, cambiado_por)
  values ('instalacion', '00000000-0000-4000-8000-000000009501', 'opinion.huella_red_horas', '36', 'x')$$,
  '23514', null, 'instalación sin municipalidad');
select throws_ok($$insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, cambiado_por)
  values ('punto', '00000000-0000-4000-8000-000000009501', '00000000-0000-4000-8000-000000009511',
    '00000000-0000-4000-8000-000000009521', 'captura.radio_validacion_m', '22', 'x')$$,
  '23514', null, 'el punto no lleva obra_id');
select throws_ok($$insert into public.valores_parametro (nivel, clave, valor, cambiado_por)
  values ('municipalidad', 'opinion.minimo_publicar', '20', 'x')$$, '23514', null, 'municipalidad exige municipalidad_id');
select throws_ok($$insert into public.valores_parametro (nivel, clave, valor, cambiado_por)
  values ('instalacion', 'no.existe', '1', 'x')$$, '23514', 'clave_desconocida: no.existe',
  'la clave debe estar en el catálogo (el disparador la rechaza antes que la FK)');
select col_is_fk('public', 'valores_parametro', 'clave', 'la clave tiene FK a parametros_defecto');
select throws_ok($$insert into public.valores_parametro (nivel, clave, valor, rango_min, cambiado_por)
  values ('instalacion', 'opinion.huella_red_horas', '36', 30, 'x')$$, '23514', null, 'los dos rangos van juntos');

-- Índices únicos parciales
insert into public.valores_parametro (nivel, clave, valor, cambiado_por) values ('instalacion', 'opinion.huella_red_horas', '36', 'x');
select throws_ok($$insert into public.valores_parametro (nivel, clave, valor, cambiado_por)
  values ('instalacion', 'opinion.huella_red_horas', '30', 'x')$$, '23505', null, 'único en instalación');
insert into public.valores_parametro (nivel, municipalidad_id, clave, valor, cambiado_por)
  values ('municipalidad', '00000000-0000-4000-8000-000000009501', 'opinion.minimo_publicar', '20', 'x');
select throws_ok($$insert into public.valores_parametro (nivel, municipalidad_id, clave, valor, cambiado_por)
  values ('municipalidad', '00000000-0000-4000-8000-000000009501', 'opinion.minimo_publicar', '25', 'x')$$,
  '23505', null, 'único por municipalidad');
insert into public.valores_parametro (nivel, municipalidad_id, punto_id, clave, valor, cambiado_por)
  values ('punto', '00000000-0000-4000-8000-000000009501', '00000000-0000-4000-8000-000000009521', 'captura.radio_validacion_m', '22', 'x');
select throws_ok($$insert into public.valores_parametro (nivel, municipalidad_id, punto_id, clave, valor, cambiado_por)
  values ('punto', '00000000-0000-4000-8000-000000009501', '00000000-0000-4000-8000-000000009521', 'captura.radio_validacion_m', '23', 'x')$$,
  '23505', null, 'único por punto');

-- Compatibilidad con 005: el upsert por (nivel, obra_id, clave) y el mensaje del máximo
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, clave, valor, cambiado_por)
  values ('obra', '00000000-0000-4000-8000-000000009501', '00000000-0000-4000-8000-000000009511', 'obra.puntos_max_activos', '5', 'x')
  on conflict (nivel, obra_id, clave) do update set valor = excluded.valor;
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, clave, valor, cambiado_por)
  values ('obra', '00000000-0000-4000-8000-000000009501', '00000000-0000-4000-8000-000000009511', 'obra.puntos_max_activos', '6', 'x')
  on conflict (nivel, obra_id, clave) do update set valor = excluded.valor;
select is((select valor from public.valores_parametro where obra_id = '00000000-0000-4000-8000-000000009511'),
  '6'::jsonb, '005: el upsert de obra sigue funcionando');
update public.puntos_foto set estado = 'inactivo' where id = '00000000-0000-4000-8000-000000009525';
update public.puntos_foto set estado = 'inactivo' where id = '00000000-0000-4000-8000-000000009524';
update public.puntos_foto set estado = 'inactivo' where id = '00000000-0000-4000-8000-000000009523';
insert into public.puntos_foto (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado) values
  ('00000000-0000-4000-8000-000000009526', '00000000-0000-4000-8000-000000009511', 'NRV2345F', 'Punto F', -12.054, -77.044, 25, 90, 0, 'activo'),
  ('00000000-0000-4000-8000-000000009527', '00000000-0000-4000-8000-000000009511', 'NRV2345G', 'Punto G', -12.055, -77.045, 25, 90, 0, 'activo');
update public.puntos_foto set estado = 'activo' where id in ('00000000-0000-4000-8000-000000009523', '00000000-0000-4000-8000-000000009524');
select throws_ok($$update public.valores_parametro set valor = '3' where obra_id = '00000000-0000-4000-8000-000000009511'$$,
  '23514', 'maximo_bajo_activos: el máximo no puede ser menor que los puntos activos (5)',
  '005: maximo_bajo_activos sigue en el mensaje');

-- Disparador: prefijos frente al vigente y al rango de arriba
select throws_ok($$insert into public.valores_parametro (nivel, municipalidad_id, clave, valor, cambiado_por)
  values ('municipalidad', '00000000-0000-4000-8000-000000009502', 'opinion.minimo_publicar', '5', 'x')$$,
  '23514', 'fuera_de_rango: opinion.minimo_publicar va de 10 a 50', 'fuera_de_rango');
select throws_ok($$insert into public.valores_parametro (nivel, municipalidad_id, clave, valor, cambiado_por)
  values ('municipalidad', '00000000-0000-4000-8000-000000009502', 'opinion.comentario_max_caracteres', '400', 'x')$$,
  '23514', null, 'menos_privado (solo bajar frente al vigente)');
select throws_ok($$insert into public.valores_parametro (nivel, municipalidad_id, clave, valor, cambiado_por)
  values ('municipalidad', '00000000-0000-4000-8000-000000009502', 'difuminado.umbral_caras', '0.3', 'x')$$,
  '23514', 'nivel_no_autorizado: difuminado.umbral_caras no se cambia desde el nivel municipalidad', 'nivel_no_autorizado');
select throws_ok($$insert into public.valores_parametro (nivel, municipalidad_id, clave, valor, cambiado_por)
  values ('municipalidad', '00000000-0000-4000-8000-000000009502', 'opinion.por_telefono_punto_semana', '1', 'x')$$,
  '23514', 'solo_codigo: opinion.por_telefono_punto_semana solo se cambia por pull request', 'solo_codigo');
select throws_ok($$insert into public.valores_parametro (nivel, municipalidad_id, obra_id, clave, valor, cambiado_por)
  values ('obra', '00000000-0000-4000-8000-000000009501', '00000000-0000-4000-8000-000000009512', 'captura.radio_validacion_m', '22', 'x')$$,
  '23514', null, 'el ámbito debe ser el real (obra de otra municipalidad)');
-- Rango que llega de arriba: instalación estrecha obra.puntos_max_activos a 5–15
insert into public.valores_parametro (nivel, clave, valor, rango_min, rango_max, cambiado_por)
  values ('instalacion', 'obra.puntos_max_activos', '12', 5, 15, 'x');
select throws_ok($$insert into public.valores_parametro (nivel, municipalidad_id, clave, valor, cambiado_por)
  values ('municipalidad', '00000000-0000-4000-8000-000000009502', 'obra.puntos_max_activos', '20', 'x')$$,
  '23514', 'fuera_de_rango: obra.puntos_max_activos va de 5 a 15', 'el rango estrechado de arriba obliga');
select throws_ok($$insert into public.valores_parametro (nivel, clave, valor, rango_min, rango_max, cambiado_por)
  values ('instalacion', 'opinion.ventana_semanas', '4', 2, 30, 'x')$$, '23514', null, 'el rango propio cabe en el catálogo');

-- RLS: anon lee el valor, no cambiado_por
set local role anon;
select is((select count(*)::int from public.valores_parametro
            where nivel = 'instalacion' or municipalidad_id in ('00000000-0000-4000-8000-000000009501', '00000000-0000-4000-8000-000000009502')),
  5, 'anon lee todas las filas');
select throws_ok($$select cambiado_por from public.valores_parametro$$, '42501', null, 'anon no lee cambiado_por');
select throws_ok($$select cambiado_en from public.valores_parametro$$, '42501', null, 'anon no lee cambiado_en');
select throws_ok($$insert into public.valores_parametro (nivel, clave, valor, cambiado_por)
  values ('instalacion', 'ia.tiempo_max_s', '20', 'x')$$, '42501', null, 'anon no escribe');
select is((public.parametro_vigente('opinion.minimo_publicar', '00000000-0000-4000-8000-000000009501') #>> '{}')::int, 20,
  'anon ve el valor municipal vía parametro_vigente');
reset role;

-- Funcionaria de lectura: ve instalación y su municipalidad, no escribe
select set_config('request.jwt.claims', '{"sub":"niv-lectura","role":"authenticated"}', true);
set local role authenticated;
select cmp_ok((select count(*)::int from public.valores_parametro where nivel = 'instalacion'), '>=', 1, 'lectura ve instalación');
select is((select count(*)::int from public.valores_parametro where municipalidad_id = '00000000-0000-4000-8000-000000009501'), 3,
  'lectura ve las de su municipalidad (municipalidad, obra y punto)');
select is((select count(*)::int from public.valores_parametro where municipalidad_id = '00000000-0000-4000-8000-000000009502'), 0,
  'lectura no ve las de otra');
select throws_ok($$insert into public.valores_parametro (nivel, municipalidad_id, clave, valor, cambiado_por)
  values ('municipalidad', '00000000-0000-4000-8000-000000009501', 'opinion.ventana_semanas', '6', 'niv-lectura')$$,
  '42501', null, 'lectura no escribe');
reset role;

-- Administración: niveles municipalidad, obra y punto de su municipalidad
select set_config('request.jwt.claims', '{"sub":"niv-admin","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$insert into public.valores_parametro (nivel, municipalidad_id, clave, valor, cambiado_por)
  values ('municipalidad', '00000000-0000-4000-8000-000000009501', 'opinion.ventana_semanas', '6', 'niv-admin')$$,
  'administración escribe el nivel municipalidad');
select lives_ok($$insert into public.valores_parametro (nivel, municipalidad_id, obra_id, clave, valor, cambiado_por)
  values ('obra', '00000000-0000-4000-8000-000000009501', '00000000-0000-4000-8000-000000009511', 'captura.radio_validacion_m', '24', 'niv-admin')$$,
  'y el nivel obra');
select lives_ok($$insert into public.valores_parametro (nivel, municipalidad_id, punto_id, clave, valor, cambiado_por)
  values ('punto', '00000000-0000-4000-8000-000000009501', '00000000-0000-4000-8000-000000009521', 'captura.tolerancia_rumbo_grados', '8', 'niv-admin')$$,
  'y el nivel punto');
select throws_ok($$insert into public.valores_parametro (nivel, municipalidad_id, clave, valor, cambiado_por)
  values ('municipalidad', '00000000-0000-4000-8000-000000009502', 'opinion.ventana_semanas', '6', 'niv-admin')$$,
  '42501', null, 'no escribe en otra municipalidad');
select throws_ok($$insert into public.valores_parametro (nivel, clave, valor, cambiado_por)
  values ('instalacion', 'ia.tiempo_max_s', '20', 'niv-admin')$$, '42501', null, 'no escribe el nivel instalación');
select lives_ok($$update public.valores_parametro set valor = '8', cambiado_por = 'niv-admin'
  where nivel = 'municipalidad' and municipalidad_id = '00000000-0000-4000-8000-000000009501' and clave = 'opinion.ventana_semanas'$$,
  'administración actualiza');
select lives_ok($$insert into public.valores_parametro (nivel, municipalidad_id, obra_id, clave, valor, cambiado_por)
  values ('obra', '00000000-0000-4000-8000-000000009501', '00000000-0000-4000-8000-000000009511', 'obra.puntos_max_activos', '7', 'niv-admin')
  on conflict (nivel, obra_id, clave) do update set valor = excluded.valor, cambiado_por = excluded.cambiado_por$$,
  '005: el upsert de la administradora funciona con la credencial');
delete from public.valores_parametro where nivel = 'punto' and punto_id = '00000000-0000-4000-8000-000000009521';
select is((select count(*)::int from public.valores_parametro where nivel = 'punto'), 0, 'administración vuelve al heredado (delete)');
delete from public.valores_parametro where nivel = 'instalacion';
select cmp_ok((select count(*)::int from public.valores_parametro where nivel = 'instalacion'), '>=', 1,
  'administración no borra el nivel instalación');
reset role;

-- Operador: lee todo y escribe solo el nivel instalación
select set_config('request.jwt.claims', '{"sub":"niv-op","role":"authenticated"}', true);
set local role authenticated;
select cmp_ok((select count(*)::int from public.valores_parametro), '>=', 8, 'el operador lee todo');
select lives_ok($$insert into public.valores_parametro (nivel, clave, valor, cambiado_por)
  values ('instalacion', 'ia.tiempo_max_s', '20', 'niv-op')$$, 'el operador escribe instalación');
select throws_ok($$insert into public.valores_parametro (nivel, municipalidad_id, clave, valor, cambiado_por)
  values ('municipalidad', '00000000-0000-4000-8000-000000009502', 'opinion.ventana_semanas', '6', 'niv-op')$$,
  '42501', null, 'el operador no escribe municipalidad');
delete from public.valores_parametro where municipalidad_id = '00000000-0000-4000-8000-000000009501' and nivel = 'municipalidad';
select is((select count(*)::int from public.valores_parametro where nivel = 'municipalidad'
            and municipalidad_id = '00000000-0000-4000-8000-000000009501'), 2, 'el operador no borra municipalidad');
delete from public.valores_parametro where nivel = 'instalacion' and clave = 'ia.tiempo_max_s';
select is((select count(*)::int from public.valores_parametro where clave = 'ia.tiempo_max_s'), 0, 'el operador borra instalación');
reset role;

-- Administradora de otra municipalidad: no escribe ni borra en la primera
select set_config('request.jwt.claims', '{"sub":"niv-admin-b","role":"authenticated"}', true);
set local role authenticated;
delete from public.valores_parametro where municipalidad_id = '00000000-0000-4000-8000-000000009501';
reset role;
select cmp_ok((select count(*)::int from public.valores_parametro where municipalidad_id = '00000000-0000-4000-8000-000000009501'),
  '>=', 1, 'otra administradora no borra');

select * from finish();
rollback;

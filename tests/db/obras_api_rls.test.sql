-- 008 T013 (FR-002, FR-003, FR-008, SC-008; D-113 revisada, D-122): cargar una obra por su CUI.
-- La API entra como `anon` con `guardar_obra_api` (clave en claro, `sha256` en SQL); el panel, como
-- `authenticated` con `guardar_obras_lote`. Solo datos de demostración.
begin;
select plan(41);

select has_function('public', 'guardar_obra', array['text', 'jsonb', 'bigint'],
  'D-122: existe guardar_obra');
select has_function('public', 'guardar_obra_api', array['text', 'uuid', 'text', 'jsonb', 'bigint'],
  'D-113: existe guardar_obra_api');
select has_function('public', 'guardar_obras_lote', array['jsonb'], 'D-125: existe guardar_obras_lote');
select ok(
  not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef),
  'D-113: ninguna función de public es SECURITY DEFINER');
select has_column('public', 'obras', 'version', 'D-122: obras.version');
select has_column('public', 'obras', 'hash_contenido', 'D-122: obras.hash_contenido');
select has_column('public', 'obras', 'ultima_carga_en', 'D-122: obras.ultima_carga_en');
select has_column('public', 'obras', 'origen_carga', 'D-122: obras.origen_carga');

-- Municipalidades A y B, una obra ajena (activa) y una ajena inactiva, con sus claves y roles.
insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000008201', 'Municipalidad obras A'),
  ('00000000-0000-4000-8000-000000008202', 'Municipalidad obras B');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000008211', '00000000-0000-4000-8000-000000008202', 'DEMO-8201',
   'Obra de B activa', 'activa'),
  ('00000000-0000-4000-8000-000000008212', '00000000-0000-4000-8000-000000008202', 'DEMO-8202',
   'Obra de B inactiva', 'inactiva');
insert into public.claves_api
  (id, municipalidad_id, nombre, prefijo, hash, alcances, creada_por, estado, revocada_en)
values
  ('00000000-0000-4000-8000-000000008221', '00000000-0000-4000-8000-000000008201', 'Clave A',
   'ABCDEFGH', sha256(convert_to('ovk_demo_ABCDEFGH_a', 'UTF8')), array['obras:escribir'],
   'oa-admin', 'activa', null),
  ('00000000-0000-4000-8000-000000008222', '00000000-0000-4000-8000-000000008202', 'Clave B',
   'BCDEFGHJ', sha256(convert_to('ovk_demo_BCDEFGHJ_b', 'UTF8')), array['obras:escribir'],
   'ob-admin', 'activa', null),
  ('00000000-0000-4000-8000-000000008223', '00000000-0000-4000-8000-000000008201', 'Clave revocada',
   'CDEFGHJK', sha256(convert_to('ovk_demo_CDEFGHJK_a', 'UTF8')), array['obras:escribir'],
   'oa-admin', 'revocada', now()),
  ('00000000-0000-4000-8000-000000008224', '00000000-0000-4000-8000-000000008201', 'Solo avisos',
   'DEFGHJKL', sha256(convert_to('ovk_demo_DEFGHJKL_a', 'UTF8')), array['webhooks:suscribir'],
   'oa-admin', 'activa', null);
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('oa-admin', '00000000-0000-4000-8000-000000008201', 'administracion'),
  ('oa-lectura', '00000000-0000-4000-8000-000000008201', 'lectura'),
  ('ob-admin', '00000000-0000-4000-8000-000000008202', 'administracion');

-- Restricción de origen_carga.
select throws_ok($$update public.obras set origen_carga = 'telepatia' where cui = 'DEMO-8201'$$,
  '23514', null, 'D-122: origen_carga solo acepta api, csv, panel y semilla');

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;

-- Alta por la API.
select is(
  public.guardar_obra_api('ovk_demo_ABCDEFGH_a', '00000000-0000-4000-8000-000000008201', 'DEMO-8101',
    $${"nombre":"Obra por API","descripcion":"Mejoramiento de prueba","ejecutor":"Ejecutor Ejemplo",
       "monto":{"valor":1000.5,"moneda":"PEN"},"plazo":{"inicio":"2026-01-01","fin":"2026-12-31"},
       "avance_pct":10,"estado":"activa"}$$::jsonb, null),
  '{"resultado":"creada","version":1}'::jsonb, 'FR-002: guardar_obra devuelve creada');
reset role;
select is((select municipalidad_id::text || '/' || version::text || '/' || origen_carga
             from public.obras where cui = 'DEMO-8101'),
  '00000000-0000-4000-8000-000000008201/1/api',
  'FR-002: la obra queda en la municipalidad de la clave, versión 1 y origen api');
select is((select fuente || '/' || que_se_construye from public.fichas_obra f
             join public.obras o on o.id = f.obra_id where o.cui = 'DEMO-8101'),
  'API/Mejoramiento de prueba', 'FR-002: la ficha guarda la descripción y la fuente API');

-- Una instantánea pública y una propuesta en revisión de la obra nueva.
insert into public.instantaneas_publicas (obra_id, cui, esquema, version, datos, generada_en)
  select id, cui, 1, 1, '{}'::jsonb, now() from public.obras where cui = 'DEMO-8101';
set local role service_role;
insert into public.propuestas_punto
  (id, obra_id, codigo_hash, estado, lat, lng, rumbo, rumbo_origen, capturada_en, foto_estado, objeto)
select '00000000-0000-4000-8000-000000008231', o.id, repeat('p', 43), 'en_revision', -12.06, -77.045,
       0, 'mapa', now(), 'revisada', 'revisadas/oa-1.webp'
  from public.obras o where o.cui = 'DEMO-8101';
reset role;

-- Mismo contenido: sin cambios; versión intacta; la instantánea sigue limpia.
set local role anon;
select is(
  public.guardar_obra_api('ovk_demo_ABCDEFGH_a', '00000000-0000-4000-8000-000000008201', 'DEMO-8101',
    $${"nombre":"Obra por API","descripcion":"Mejoramiento de prueba","ejecutor":"Ejecutor Ejemplo",
       "monto":{"valor":1000.5,"moneda":"PEN"},"plazo":{"inicio":"2026-01-01","fin":"2026-12-31"},
       "avance_pct":10,"estado":"activa"}$$::jsonb, null),
  '{"resultado":"sin_cambios","version":1}'::jsonb, 'D-122: el mismo contenido da sin_cambios');
reset role;
select is((select sucia from public.instantaneas_publicas i join public.obras o on o.id = i.obra_id
            where o.cui = 'DEMO-8101'), false, 'D-122: sin cambios, la instantánea sigue limpia');

-- Un cambio de contenido (sin tocar el área): actualizada, versión 2, instantánea sucia.
set local role anon;
select is(
  public.guardar_obra_api('ovk_demo_ABCDEFGH_a', '00000000-0000-4000-8000-000000008201', 'DEMO-8101',
    $${"nombre":"Obra por API","descripcion":"Mejoramiento de prueba","ejecutor":"Ejecutor Ejemplo",
       "monto":{"valor":1000.5,"moneda":"PEN"},"plazo":{"inicio":"2026-01-01","fin":"2026-12-31"},
       "avance_pct":25,"estado":"activa"}$$::jsonb, 1),
  '{"resultado":"actualizada","version":2}'::jsonb,
  'FR-003: un cambio con la versión esperada da actualizada y sube la versión');
reset role;
select is((select sucia from public.instantaneas_publicas i join public.obras o on o.id = i.obra_id
            where o.cui = 'DEMO-8101'), true, 'FR-003: un cambio marca sucia la instantánea pública');
select is((select area_revisar from public.propuestas_punto
            where id = '00000000-0000-4000-8000-000000008231'), false,
  'D-122: si el área no cambió, las propuestas pendientes no se tocan');
select is((select avance_pct from public.fichas_obra f join public.obras o on o.id = f.obra_id
            where o.cui = 'DEMO-8101'), 25.00::numeric, 'FR-003: la ficha guarda el avance nuevo');

-- Versión vieja: version_distinta, sin cambios.
set local role anon;
select is(
  public.guardar_obra_api('ovk_demo_ABCDEFGH_a', '00000000-0000-4000-8000-000000008201', 'DEMO-8101',
    $${"nombre":"Cambio perdido","descripcion":"x","ejecutor":"y","monto":{"valor":1,"moneda":"PEN"},
       "plazo":{"inicio":"2026-01-01","fin":"2026-12-31"},"avance_pct":1,"estado":"activa"}$$::jsonb, 1),
  '{"resultado":"version_distinta","version":2}'::jsonb,
  'D-122: una versión esperada vieja da version_distinta');
reset role;
select is((select nombre from public.obras where cui = 'DEMO-8101'), 'Obra por API',
  'D-122: version_distinta no escribe nada');

-- Un cambio de área marca las propuestas en revisión.
set local role anon;
select is(
  (public.guardar_obra_api('ovk_demo_ABCDEFGH_a', '00000000-0000-4000-8000-000000008201', 'DEMO-8101',
    $${"nombre":"Obra por API","descripcion":"Mejoramiento de prueba","ejecutor":"Ejecutor Ejemplo",
       "monto":{"valor":1000.5,"moneda":"PEN"},"plazo":{"inicio":"2026-01-01","fin":"2026-12-31"},
       "avance_pct":25,"estado":"activa","area":{"type":"Polygon","coordinates":
       [[[-77.05,-12.05],[-77.04,-12.05],[-77.04,-12.04],[-77.05,-12.04],[-77.05,-12.05]]]}}$$::jsonb,
    null) ->> 'resultado'),
  'actualizada', 'D-122: un área nueva es un cambio');
reset role;
select is((select area_revisar from public.propuestas_punto
            where id = '00000000-0000-4000-8000-000000008231'), true,
  'D-122: si cambió el área, las propuestas pendientes quedan para revisión');

-- CUI de otra municipalidad (activa o inactiva): ajena, sin revelar datos y sin escribir.
set local role anon;
select is(
  public.guardar_obra_api('ovk_demo_ABCDEFGH_a', '00000000-0000-4000-8000-000000008201', 'DEMO-8201',
    $${"nombre":"Secuestro","descripcion":"x","ejecutor":"y","monto":{"valor":1,"moneda":"PEN"},
       "plazo":{"inicio":"2026-01-01","fin":"2026-12-31"},"avance_pct":1,"estado":"activa"}$$::jsonb, null),
  '{"resultado":"ajena"}'::jsonb, 'FR-008: el CUI de otra municipalidad da ajena');
select is(
  public.guardar_obra_api('ovk_demo_ABCDEFGH_a', '00000000-0000-4000-8000-000000008201', 'DEMO-8202',
    $${"nombre":"Secuestro","descripcion":"x","ejecutor":"y","monto":{"valor":1,"moneda":"PEN"},
       "plazo":{"inicio":"2026-01-01","fin":"2026-12-31"},"avance_pct":1,"estado":"activa"}$$::jsonb, null),
  '{"resultado":"ajena"}'::jsonb, 'FR-008: tampoco revela la obra inactiva de otra municipalidad');
reset role;
select is((select nombre from public.obras where cui = 'DEMO-8201'), 'Obra de B activa',
  'FR-008: la obra de B no cambió');

-- municipalidad_id nunca cambia, ni por la política ni por los permisos.
select set_config('obravecina.clave_hash',
  encode(sha256(convert_to('ovk_demo_ABCDEFGH_a', 'UTF8')), 'hex'), true);
select set_config('obravecina.municipalidad_id', '00000000-0000-4000-8000-000000008201', true);
set local role anon;
select throws_ok($$update public.obras set municipalidad_id = '00000000-0000-4000-8000-000000008202'
  where cui = 'DEMO-8101'$$, '42501', null, 'FR-008: la municipalidad de una obra no cambia');
select throws_ok($$delete from public.obras where cui = 'DEMO-8101'$$, '42501', null,
  'FR-008: la API no borra obras');
select throws_ok($$delete from public.fichas_obra$$, '42501', null, 'FR-008: la API no borra fichas');
select throws_ok($$insert into public.obras (municipalidad_id, cui, nombre, estado)
  values ('00000000-0000-4000-8000-000000008202', 'DEMO-8301', 'En B', 'activa')$$,
  '42501', null, 'FR-008: la API no inserta una obra en otra municipalidad');
reset role;

-- Clave revocada, sin alcance y municipalidad que no coincide: cero filas escritas.
set local role anon;
select is(
  public.guardar_obra_api('ovk_demo_CDEFGHJK_a', '00000000-0000-4000-8000-000000008201', 'DEMO-8102',
    $${"nombre":"Con clave revocada","descripcion":"x","ejecutor":"y","monto":{"valor":1,"moneda":"PEN"},
       "plazo":{"inicio":"2026-01-01","fin":"2026-12-31"},"avance_pct":1,"estado":"activa"}$$::jsonb, null),
  '{"resultado":"sin_permiso"}'::jsonb, 'FR-008: una clave revocada no escribe');
select is(
  public.guardar_obra_api('ovk_demo_DEFGHJKL_a', '00000000-0000-4000-8000-000000008201', 'DEMO-8103',
    $${"nombre":"Sin alcance","descripcion":"x","ejecutor":"y","monto":{"valor":1,"moneda":"PEN"},
       "plazo":{"inicio":"2026-01-01","fin":"2026-12-31"},"avance_pct":1,"estado":"activa"}$$::jsonb, null),
  '{"resultado":"sin_permiso"}'::jsonb, 'FR-025: una clave sin obras:escribir no escribe');
select is(
  public.guardar_obra_api('ovk_demo_ABCDEFGH_a', '00000000-0000-4000-8000-000000008202', 'DEMO-8104',
    $${"nombre":"Otra muni","descripcion":"x","ejecutor":"y","monto":{"valor":1,"moneda":"PEN"},
       "plazo":{"inicio":"2026-01-01","fin":"2026-12-31"},"avance_pct":1,"estado":"activa"}$$::jsonb, null),
  '{"resultado":"sin_permiso"}'::jsonb, 'FR-008: una municipalidad que no es la de la clave no escribe');
select is(
  public.guardar_obra_api('clave-inventada', '00000000-0000-4000-8000-000000008201', 'DEMO-8105',
    $${"nombre":"Inventada","descripcion":"x","ejecutor":"y","monto":{"valor":1,"moneda":"PEN"},
       "plazo":{"inicio":"2026-01-01","fin":"2026-12-31"},"avance_pct":1,"estado":"activa"}$$::jsonb, null),
  '{"resultado":"sin_permiso"}'::jsonb, 'FR-008: una clave que no existe no escribe');
reset role;
select is((select count(*)::int from public.obras
            where cui in ('DEMO-8102', 'DEMO-8103', 'DEMO-8104', 'DEMO-8105')), 0,
  'FR-008: ninguna de esas llamadas escribió filas');

-- Panel (CSV): administración de A aplica filas de su municipalidad; devuelve un resultado por fila.
select set_config('request.jwt.claims', '{"sub":"oa-admin","role":"authenticated"}', true);
select set_config('obravecina.clave_hash', '', true);
select set_config('obravecina.municipalidad_id', '', true);
set local role authenticated;
select is(
  public.guardar_obras_lote($$[
    {"cui":"DEMO-8110","datos":{"municipalidad_id":"00000000-0000-4000-8000-000000008201",
      "nombre":"Obra por CSV","descripcion":"Fila uno","ejecutor":"Ejecutor Ejemplo",
      "monto":{"valor":500,"moneda":"PEN"},"plazo":{"inicio":"2026-02-01","fin":"2026-11-30"},
      "avance_pct":5,"estado":"activa"}},
    {"cui":"DEMO-8201","datos":{"municipalidad_id":"00000000-0000-4000-8000-000000008201",
      "nombre":"Ajena","descripcion":"x","ejecutor":"y","monto":{"valor":1,"moneda":"PEN"},
      "plazo":{"inicio":"2026-01-01","fin":"2026-12-31"},"avance_pct":1,"estado":"activa"}},
    {"cui":"DEMO-8111","datos":{"municipalidad_id":"00000000-0000-4000-8000-000000008202",
      "nombre":"En B","descripcion":"x","ejecutor":"y","monto":{"valor":1,"moneda":"PEN"},
      "plazo":{"inicio":"2026-01-01","fin":"2026-12-31"},"avance_pct":1,"estado":"activa"}},
    {"cui":"DEMO-8112","datos":{"municipalidad_id":"00000000-0000-4000-8000-000000008201",
      "nombre":"Fecha rota","descripcion":"x","ejecutor":"y","monto":{"valor":1,"moneda":"PEN"},
      "plazo":{"inicio":"2026-12-31","fin":"2026-01-01"},"avance_pct":1,"estado":"activa"}}
  ]$$::jsonb),
  $$[
    {"fila":1,"cui":"DEMO-8110","resultado":"creada","version":1},
    {"fila":2,"cui":"DEMO-8201","resultado":"ajena"},
    {"fila":3,"cui":"DEMO-8111","resultado":"error","codigo":"42501"},
    {"fila":4,"cui":"DEMO-8112","resultado":"error","codigo":"23514"}
  ]$$::jsonb,
  'D-125: guardar_obras_lote devuelve un resultado por fila y una fila rota no frena a las demás');
reset role;
select is((select origen_carga || '/' || municipalidad_id::text from public.obras where cui = 'DEMO-8110'),
  'csv/00000000-0000-4000-8000-000000008201', 'D-125: la obra del CSV queda con origen csv');
select is((select fuente from public.fichas_obra f join public.obras o on o.id = f.obra_id
            where o.cui = 'DEMO-8110'), 'CSV', 'D-125: la ficha del CSV tiene fuente CSV');

-- Volver a subir el mismo CSV no duplica; un cambio de área marca propuestas (administración).
set local role authenticated;
select is(
  (public.guardar_obras_lote($$[
    {"cui":"DEMO-8110","datos":{"municipalidad_id":"00000000-0000-4000-8000-000000008201",
      "nombre":"Obra por CSV","descripcion":"Fila uno","ejecutor":"Ejecutor Ejemplo",
      "monto":{"valor":500,"moneda":"PEN"},"plazo":{"inicio":"2026-02-01","fin":"2026-11-30"},
      "avance_pct":5,"estado":"activa"}}]$$::jsonb) -> 0 ->> 'resultado'),
  'sin_cambios', 'D-125: volver a subir el mismo archivo no duplica');
reset role;

-- Lectura (sin rol de administración) no escribe por el panel.
select set_config('request.jwt.claims', '{"sub":"oa-lectura","role":"authenticated"}', true);
set local role authenticated;
select is(
  (public.guardar_obras_lote($$[
    {"cui":"DEMO-8120","datos":{"municipalidad_id":"00000000-0000-4000-8000-000000008201",
      "nombre":"Sin rol","descripcion":"x","ejecutor":"y","monto":{"valor":1,"moneda":"PEN"},
      "plazo":{"inicio":"2026-01-01","fin":"2026-12-31"},"avance_pct":1,"estado":"activa"}}]$$::jsonb)
    -> 0 ->> 'resultado'),
  'error', 'FR-008: lectura no carga obras por el panel');
select throws_ok($$delete from public.obras$$, '42501', null, 'FR-008: authenticated no borra obras');
reset role;
select is((select count(*)::int from public.obras where cui = 'DEMO-8120'), 0,
  'FR-008: lectura no dejó filas');

select * from finish();
rollback;

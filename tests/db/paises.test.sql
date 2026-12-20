-- Generado por tools/parametros/generar-migracion.ts desde el catálogo de parámetros.
-- No editar a mano (principio XIII; 001/research.md D-17).

begin;
select plan(18);

select is((select count(*)::int from public.paises), 1,
  'paises tiene exactamente los perfiles de config/paises');
select is((select count(*)::int from public.valores_pais), 0,
  'valores_pais tiene exactamente los valores de los perfiles');

select is((select ley_datos from public.paises where codigo = 'pe'), 'Ley 29733', 'pe: ley_datos igual al JSON');
select is((select politica_url from public.paises where codigo = 'pe'), 'https://obravecina.example/privacidad', 'pe: politica_url igual al JSON');
select is((select zona_horaria from public.paises where codigo = 'pe'), 'America/Lima', 'pe: zona_horaria igual al JSON');
select is((select idioma from public.paises where codigo = 'pe'), 'es', 'pe: idioma igual al JSON');
select is((select emergencias from public.paises where codigo = 'pe'), '[{"numero":"105","servicio":"paises.pe.emergencias.policia"},{"numero":"116","servicio":"paises.pe.emergencias.bomberos"},{"numero":"106","servicio":"paises.pe.emergencias.samu"}]'::jsonb, 'pe: emergencias igual al JSON');
select is((select identificador_obra from public.paises where codigo = 'pe'), '{"nombre":"CUI","patron":"^[0-9]{7}$"}'::jsonb, 'pe: identificador_obra igual al JSON');
select is((select detector_placas from public.paises where codigo = 'pe'), '{"id":"placas","version":"2023mar","sha256":"6d4978a7b6d25514d5e24811b82bfb511d166bdd8ca3b03aa63c1623d4d039c7"}'::jsonb, 'pe: detector_placas igual al JSON');

-- Las municipalidades que ya existían quedan en Perú (data-model.md municipalidades.pais).
select is((select count(*)::int from public.municipalidades where pais <> 'pe'), 0,
  'las municipalidades de antes quedan con pais = pe');
insert into public.municipalidades (id, nombre)
  values ('00000000-0000-4000-8000-000000009001', 'Municipalidad país por defecto');
select is((select pais from public.municipalidades
            where id = '00000000-0000-4000-8000-000000009001'), 'pe',
  'una municipalidad nueva sin país toma pe');
select throws_ok(
  $$insert into public.municipalidades (nombre, pais) values ('Municipalidad sin país', 'zz')$$,
  '23503', null, 'municipalidades.pais rechaza un país que no existe');

set local role anon;
select is((select count(*)::int from public.paises), 1, 'anon lee los países');
select throws_ok(
  $$insert into public.paises (codigo, ley_datos, politica_url, emergencias, identificador_obra,
      zona_horaria, idioma, detector_placas)
    values ('zz', 'Ley de prueba', 'https://x.example', '[{"numero":"1"}]', '{"nombre":"A","patron":"x"}',
      'America/Lima', 'es', '{"id":"a","version":"1","sha256":"x"}')$$,
  '42501', null, 'anon no inserta países');
select throws_ok(
  $$update public.paises set ley_datos = 'otra'$$, '42501', null, 'anon no cambia países');
select throws_ok(
  $$insert into public.valores_pais (pais, clave, valor) values ('pe', 'difuminado.umbral_caras', '0.3')$$,
  '42501', null, 'anon no inserta valores de país');
reset role;

set local role authenticated;
select is((select count(*)::int from public.valores_pais), 0, 'authenticated lee los valores de país');
select throws_ok(
  $$delete from public.paises$$, '42501', null, 'authenticated no borra países');
reset role;

select * from finish();
rollback;

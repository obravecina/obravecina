begin;
select no_plan();

insert into public.municipalidades (nombre) values ('Zona de prueba 015');
select ok((select mapa_version = 0 and mapa_pmtiles_url is null and mapa_bbox is null
    and mapa_bytes is null from public.municipalidades where nombre = 'Zona de prueba 015'),
  'FR-001 altas anteriores sin mapa');

select throws_ok(format($q$insert into public.municipalidades
  (nombre, mapa_pmtiles_url, mapa_bbox, mapa_bytes) values ('Ruta de prueba', %L, '{0,0,1,1}', 1)$q$, ruta),
  '23514', null, 'FR-002 SC-003 ruta inválida ' || ruta)
from unnest(array['https://h/x.pmtiles','//h/x.pmtiles','/mapas/../x.pmtiles','/mapas/A.pmtiles',
  '/otra/x.pmtiles','/mapas/x.pmtiles?v=1','/mapas/x.pmtiles#x','/mapas/x/y.pmtiles',
  '/mapas/-x.pmtiles','/mapas/' || repeat('a',64) || '.pmtiles']) ruta;

select throws_ok(format($q$insert into public.municipalidades
  (nombre, mapa_pmtiles_url, mapa_bbox, mapa_bytes) values ('Área de prueba','/mapas/x.pmtiles',%L,1)$q$, caja),
  '23514', null, 'FR-002 límites inválidos ' || caja)
from unnest(array['{}','{1,2,3}','{0,0,181,1}','{0,-91,1,1}','{2,0,1,1}','{0,0,1,0}',
  '{0,0,1,NaN}','{NULL,0,1,1}','[0:3]={0,0,1,1}','{{0,0},{1,1}}']) caja;

select throws_ok($$update public.municipalidades set mapa_bytes = 1 where nombre = 'Zona de prueba 015'$$,
  '23514', null, 'FR-002 las tres columnas van juntas');
select throws_ok($$update public.municipalidades set mapa_version = -1 where nombre = 'Zona de prueba 015'$$,
  '23514', null, 'FR-002 versión no negativa');

set local role service_role;
select lives_ok($$update public.municipalidades set mapa_pmtiles_url = '/mapas/a-1.pmtiles',
  mapa_bbox = '{-180,-90,180,90}', mapa_bytes = 1 where nombre = 'Zona de prueba 015'$$,
  'FR-002 FR-003 el servidor vincula');
select throws_ok($$update public.municipalidades set mapa_bytes = 0 where nombre = 'Zona de prueba 015'$$,
  '23514', null, 'FR-002 tamaño positivo');
reset role;
select ok((select relrowsecurity from pg_class where oid = 'public.municipalidades'::regclass),
  'FR-003 RLS activa');
select ok(not exists(select from pg_proc where pronamespace = 'public'::regnamespace
  and prosecdef and proname like '%mapa%'), 'FR-003 sin funciones privilegiadas de mapa');
set local role anon;
select throws_ok($$update public.municipalidades set mapa_version = 2$$,
  '42501', null, 'FR-003 anon no escribe');
reset role;
set local role authenticated;
select throws_ok($$update public.municipalidades set mapa_bytes = 3$$,
  '42501', null, 'FR-003 authenticated no escribe');
reset role;
select * from finish();
rollback;

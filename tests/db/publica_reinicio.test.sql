-- 007 T029: el reinicio de la demostración borra las instantáneas públicas y las versiones livianas
-- de la demostración, vuelve a sembrar diez semanas de fotos aprobadas en K7MPQ2RX y H4TWN8CE y
-- cuatro en el punto inactivo Z3VFB6JY, y no toca otras municipalidades ni lo que sembró la 006
-- (quickstart fila 22; D-107).
begin;
select plan(16);

-- Otra municipalidad con una foto publicada y su instantánea: el reinicio no la toca.
insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000007901', 'Municipalidad ajena a la demostración');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000007902', '00000000-0000-4000-8000-000000007901',
   'PUBREI-1', 'Obra ajena', 'activa');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values
  ('00000000-0000-4000-8000-000000007903', '00000000-0000-4000-8000-000000007902',
   'PBR2AAAA', 'Punto ajeno', -12.0, -77.0, 20, 90, 0, 'activo');
insert into public.capturas
  (id, punto_id, capturada_en, modo_guia, id_anonimo_dia, estado, objeto) values
  ('00000000-0000-4000-8000-000000007904', '00000000-0000-4000-8000-000000007903',
   '2026-12-01 10:00:00-05', 'completa', repeat('a', 43), 'en_cuarentena', 'cuarentena/pubrei-1');
update public.capturas set estado = 'aprobada', objeto = 'aprobadas/pubrei-1.webp'
  where id = '00000000-0000-4000-8000-000000007904';
insert into public.versiones_reducidas (captura_id, clave, anchos) values
  ('00000000-0000-4000-8000-000000007904', 'AjenaAjenaAjenaAjena12', array[480, 1280]::smallint[]);
insert into public.instantaneas_publicas (obra_id, cui, esquema, version, datos, generada_en) values
  ('00000000-0000-4000-8000-000000007902', 'PUBREI-1', 1, 1, '{}'::jsonb, now()),
  ('d0000000-0000-4000-8000-000000000011', 'DEMO-0001', 1, 7, '{}'::jsonb, now());

-- Una foto aprobada de más en la demostración, con su versión liviana: el reinicio la borra.
insert into public.capturas
  (id, punto_id, capturada_en, modo_guia, id_anonimo_dia, estado, objeto) values
  ('d0000000-0000-4000-8000-0000000fff01', 'd0000000-0000-4000-8000-000000000021',
   '2026-11-02 09:00:00-05', 'completa', repeat('z', 43), 'en_cuarentena', 'cuarentena/extra-demo');
update public.capturas set estado = 'aprobada', objeto = 'aprobadas/extra-demo.webp'
  where id = 'd0000000-0000-4000-8000-0000000fff01';
insert into public.versiones_reducidas (captura_id, clave, anchos) values
  ('d0000000-0000-4000-8000-0000000fff01', 'ExtraDemoExtraDemoExt1', array[480, 1280]::smallint[]);

select is((select count(*)::int from public.versiones_reducidas v
            join public.capturas c on c.id = v.captura_id
            join public.puntos_foto p on p.id = c.punto_id
           where p.obra_id = 'd0000000-0000-4000-8000-000000000011'), 25,
  'antes del reinicio: la siembra dejó 24 versiones livianas y hay una de más');

set local role service_role;
select lives_ok($$select public.reiniciar_demostracion()$$,
  '007 D-107: el reinicio corre con instantáneas y versiones livianas');
reset role;

select is((select count(*)::int from public.instantaneas_publicas
            where obra_id = 'd0000000-0000-4000-8000-000000000011'), 0,
  '007: el reinicio borra la instantánea pública de la demostración');
select is((select count(*)::int from public.versiones_reducidas
            where captura_id = 'd0000000-0000-4000-8000-0000000fff01'), 0,
  '007: el reinicio borra la versión liviana de una foto de más de la demostración');
select is((select count(*)::int from public.capturas
            where id = 'd0000000-0000-4000-8000-0000000fff01'), 0,
  '007: el reinicio borra la foto de más');

-- Volvió a sembrar.
select is((select count(*)::int from public.versiones_reducidas v
            join public.capturas c on c.id = v.captura_id
            join public.puntos_foto p on p.id = c.punto_id
           where p.codigo = 'K7MPQ2RX' and c.estado = 'aprobada'), 10,
  '007: vuelve a sembrar 10 semanas aprobadas con versión liviana en K7MPQ2RX');
select is((select count(*)::int from public.versiones_reducidas v
            join public.capturas c on c.id = v.captura_id
            join public.puntos_foto p on p.id = c.punto_id
           where p.codigo = 'H4TWN8CE' and c.estado = 'aprobada'), 10,
  '007: vuelve a sembrar 10 semanas aprobadas con versión liviana en H4TWN8CE');
select is((select count(*)::int from public.versiones_reducidas v
            join public.capturas c on c.id = v.captura_id
            join public.puntos_foto p on p.id = c.punto_id
           where p.codigo = 'Z3VFB6JY' and c.estado = 'aprobada'), 4,
  '007: vuelve a sembrar 4 fotos aprobadas en el punto inactivo Z3VFB6JY');
select is((select estado from public.puntos_foto where codigo = 'Z3VFB6JY'), 'inactivo',
  '007: Z3VFB6JY sigue inactivo');
select is((select clave from public.versiones_reducidas
            where captura_id = 'd0000000-0000-4000-8000-000000001001'), 'DemoK7MPQ2RX01AAAAAAAA',
  '007: las claves son fijas y de 22 caracteres');
select ok((select bool_and(clave ~ '^[A-Za-z0-9_-]{22}$') from public.versiones_reducidas v
            join public.capturas c on c.id = v.captura_id
            join public.puntos_foto p on p.id = c.punto_id
           where p.obra_id = 'd0000000-0000-4000-8000-000000000011'),
  '007: todas las claves de la demostración cumplen el formato');
select is((select count(distinct (c.capturada_en at time zone 'America/Lima')::date)::int
             from public.capturas c join public.puntos_foto p on p.id = c.punto_id
            where p.codigo = 'K7MPQ2RX' and c.estado = 'aprobada'
              and c.id <> 'd0000000-0000-4000-8000-000000000031'), 10,
  '007: las diez fotos de K7MPQ2RX son de diez días (semanas) distintos');

-- Un segundo reinicio da el mismo resultado (idempotente).
set local role service_role;
select lives_ok($$select public.reiniciar_demostracion()$$, '007: un segundo reinicio también corre');
reset role;
select is((select count(*)::int from public.versiones_reducidas v
            join public.capturas c on c.id = v.captura_id
            join public.puntos_foto p on p.id = c.punto_id
           where p.obra_id = 'd0000000-0000-4000-8000-000000000011'), 24,
  '007: tras dos reinicios siguen siendo 24 versiones livianas');

-- No toca otras municipalidades.
select is((select count(*)::int from public.versiones_reducidas
            where captura_id = '00000000-0000-4000-8000-000000007904'), 1,
  '007: no toca las versiones livianas de otra municipalidad');
select is((select count(*)::int from public.instantaneas_publicas
            where obra_id = '00000000-0000-4000-8000-000000007902'), 1,
  '007: no toca la instantánea de otra municipalidad');

select * from finish();
rollback;

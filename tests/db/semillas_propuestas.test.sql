-- 005 T004: las semillas de propuestas existen y son coherentes (principio X, SC-006).
begin;
select plan(7);

select is((select count(*)::int from public.propuestas_punto
            where obra_id = 'e0000000-0000-4000-8000-000000000011' and estado = 'en_revision'),
  4, 'la obra A tiene cuatro propuestas en revisión');
select is((select count(*)::int from public.puntos_foto
            where obra_id = 'e0000000-0000-4000-8000-000000000011' and estado = 'activo'),
  3, 'la obra A tiene tres puntos activos');
select is((public.parametro_vigente('obra.puntos_max_activos', 'e0000000-0000-4000-8000-000000000001',
  'e0000000-0000-4000-8000-000000000011') #>> '{}')::int, 4, 'la obra A tiene un máximo de 4');
select is((select count(*)::int from public.puntos_foto
            where obra_id = 'e0000000-0000-4000-8000-000000000012' and estado = 'activo'),
  (public.parametro_vigente('obra.puntos_max_activos', 'e0000000-0000-4000-8000-000000000001',
  'e0000000-0000-4000-8000-000000000012') #>> '{}')::int, 'la obra B está en su máximo');
select ok((select area is not null and area ->> 'type' = 'Polygon' from public.obras
            where id = 'e0000000-0000-4000-8000-000000000011'), 'la obra A tiene área poligonal');
select is((select duplicado_punto_id from public.propuestas_punto
            where id = 'e0000000-0000-4000-8000-000000000043'),
  'e0000000-0000-4000-8000-000000000021'::uuid, 'una propuesta es posible duplicado de un punto');
select is((select count(distinct codigo_hash)::int from public.propuestas_punto
            where obra_id = 'e0000000-0000-4000-8000-000000000011'), 4,
  'los códigos de las semillas son distintos');

select * from finish();
rollback;

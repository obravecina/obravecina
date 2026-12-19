-- T065: auditoría de privacidad SC-006 y FR-004. Ninguna tabla del esquema de aplicación
-- guarda coordenadas del vecino. Las únicas columnas de latitud y longitud son
-- `puntos_foto.lat` y `puntos_foto.lng`, que pertenecen al punto fijo, y `propuestas_punto.lat` y
-- `propuestas_punto.lng`: el lugar que se propone (no donde estaba la vecina), que el cron anula al
-- archivar (005 D-69; principio I).
begin;
select plan(2);

select is(
  (select coalesce(string_agg(c.table_name || '.' || c.column_name, ', '
                              order by c.table_name, c.column_name), '')
     from information_schema.columns c
     join information_schema.tables t
       on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public'
      and t.table_type = 'BASE TABLE'
      and c.column_name ~* '(lat|lng|lon|ubicacion$|^ubicacion_(?!imprecisa)|geo|coord|posicion|precision|gps|accuracy)'
      and not (c.table_name in ('puntos_foto', 'propuestas_punto') and c.column_name in ('lat', 'lng'))),
  '',
  'SC-006: ninguna tabla guarda coordenadas del vecino');

select bag_eq(
  $$select table_name || '.' || column_name
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'puntos_foto'
       and column_name in ('lat', 'lng')$$,
  $$values ('puntos_foto.lat'), ('puntos_foto.lng')$$,
  'SC-006: solo puntos_foto.lat y puntos_foto.lng guardan las coordenadas del punto');

select * from finish();
rollback;

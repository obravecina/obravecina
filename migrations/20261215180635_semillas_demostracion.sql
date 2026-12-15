-- T023: semillas de la municipalidad de demostración (001/research.md D-16; quickstart.md).
-- Solo datos inventados (principio X). Los ids son fijos para que el reinicio de la demostración
-- (ADR 0008) vuelva siempre al mismo estado.
-- Tres puntos: K7MPQ2RX recibe su foto de referencia con T043 (cuando exista `capturas`),
-- H4TWN8CE no tiene foto aprobada (FR-010) y Z3VFB6JY está inactivo. El radio es el valor por
-- defecto del catálogo (principio XIII).

insert into public.municipalidades (id, nombre, es_demostracion) values
  ('d0000000-0000-4000-8000-000000000001', 'Municipalidad de Demostración', true);

insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('d0000000-0000-4000-8000-000000000011', 'd0000000-0000-4000-8000-000000000001',
   'DEMO-0001', 'Parque de demostración', 'activa');

insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
select v.id::uuid, 'd0000000-0000-4000-8000-000000000011', v.codigo, v.nombre, v.lat, v.lng,
       (select (d.valor #>> '{}')::smallint from public.parametros_defecto d
         where d.clave = 'captura.radio_validacion_m'),
       v.rumbo, v.inclinacion, v.estado
  from (values
    ('d0000000-0000-4000-8000-000000000021', 'K7MPQ2RX', 'Entrada principal del parque',
     -12.100000, -77.030000, 45, 0, 'activo'),
    ('d0000000-0000-4000-8000-000000000022', 'H4TWN8CE', 'Zona de juegos',
     -12.100400, -77.029600, 180, -5, 'activo'),
    ('d0000000-0000-4000-8000-000000000023', 'Z3VFB6JY', 'Esquina del vivero',
     -12.100800, -77.030400, 270, 0, 'inactivo')
  ) as v (id, codigo, nombre, lat, lng, rumbo, inclinacion, estado);

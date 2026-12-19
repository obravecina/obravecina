-- 005 T004: semillas de demostración de propuestas de puntos (principio X). Solo datos inventados:
-- coordenadas calculadas con `geo.desplazar` alrededor de un punto central, sin direcciones ni
-- nombres reales. Va después de las tablas de T011 a T013. Aditiva; no toca la municipalidad de
-- demostración de la 004 (su reinicio periódico no conoce aún estas tablas).

insert into public.municipalidades (id, nombre, es_demostracion) values
  ('e0000000-0000-4000-8000-000000000001', 'Municipalidad de ejemplo (propuestas)', false)
on conflict (id) do nothing;

-- Obra A: área poligonal de 400 m de lado, tres puntos activos y un máximo de 4.
-- Obra B: otra obra, ya en su máximo de 3 puntos activos.
insert into public.obras (id, municipalidad_id, cui, nombre, area, estado) values
  ('e0000000-0000-4000-8000-000000000011', 'e0000000-0000-4000-8000-000000000001',
   'PROP-0001', 'Parque de ejemplo con área',
   '{"type":"Polygon","coordinates":[[[-77.044639,-12.048199],[-77.040961,-12.048199],[-77.040961,-12.044601],[-77.044639,-12.044601],[-77.044639,-12.048199]]]}'::jsonb,
   'activa'),
  ('e0000000-0000-4000-8000-000000000012', 'e0000000-0000-4000-8000-000000000001',
   'PROP-0002', 'Plaza de ejemplo en su máximo',
   '{"type":"Polygon","coordinates":[[[-77.026248,-12.048198],[-77.02257,-12.048198],[-77.02257,-12.0446],[-77.026248,-12.0446],[-77.026248,-12.048198]]]}'::jsonb,
   'activa')
on conflict (id) do nothing;

insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
values
  ('e0000000-0000-4000-8000-000000000021', 'e0000000-0000-4000-8000-000000000011', 'PRP2345A',
   'Entrada norte de ejemplo', -12.045681, -77.0428, 25, 180, 0, 'activo'),
  ('e0000000-0000-4000-8000-000000000022', 'e0000000-0000-4000-8000-000000000011', 'PRP2345B',
   'Lado este de ejemplo', -12.0464, -77.042248, 25, 270, 0, 'activo'),
  ('e0000000-0000-4000-8000-000000000023', 'e0000000-0000-4000-8000-000000000011', 'PRP2345C',
   'Esquina suroeste de ejemplo', -12.046718, -77.043125, 25, 45, 0, 'activo'),
  ('e0000000-0000-4000-8000-000000000031', 'e0000000-0000-4000-8000-000000000012', 'PRP2345D',
   'Acceso norte de la plaza de ejemplo', -12.045949, -77.024409, 25, 180, 0, 'activo'),
  ('e0000000-0000-4000-8000-000000000032', 'e0000000-0000-4000-8000-000000000012', 'PRP2345E',
   'Acceso este de la plaza de ejemplo', -12.046399, -77.023949, 25, 270, 0, 'activo'),
  ('e0000000-0000-4000-8000-000000000033', 'e0000000-0000-4000-8000-000000000012', 'PRP2345F',
   'Acceso sur de la plaza de ejemplo', -12.046849, -77.024409, 25, 0, 0, 'activo')
on conflict (id) do nothing;

-- Máximos por obra (D-66): la obra A admite 4 puntos y la obra B ya llegó a su máximo de 3.
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, clave, valor, cambiado_por)
values
  ('obra', 'e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000011',
   'obra.puntos_max_activos', '4'::jsonb, 'semilla'),
  ('obra', 'e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000012',
   'obra.puntos_max_activos', '3'::jsonb, 'semilla')
on conflict (nivel, obra_id, clave) do nothing;

-- Cuatro propuestas en revisión de la obra A. El hash del código sale de un texto fijo.
insert into public.propuestas_punto
  (id, obra_id, codigo_hash, estado, lat, lng, rumbo, rumbo_origen, inclinacion, motivo_vecino,
   capturada_en, objeto, foto_estado, duplicado_punto_id)
select v.id::uuid,
       'e0000000-0000-4000-8000-000000000011',
       rtrim(translate(encode(sha256(convert_to('semilla-' || v.n, 'UTF8')), 'base64'), '+/', '-_'), '='),
       'en_revision', v.lat, v.lng, v.rumbo, 'mapa', 0, v.motivo, now() - interval '1 day',
       'revisadas/semilla-propuesta-' || v.n || '.webp', 'revisada', v.dup::uuid
  from (values
    -- Válida: a 120 m del borde, mirando a la obra.
    ('e0000000-0000-4000-8000-000000000041', '1', -12.0464, -77.039857, 270,
     'Desde aquí se ve el avance de la obra', null),
    -- Rumbo desviado: a 90 m del borde y mirando hacia afuera.
    ('e0000000-0000-4000-8000-000000000042', '2', -12.0464, -77.045467, 270,
     'Se ve mejor la fachada', null),
    -- Posible duplicado de la entrada norte: a menos de 15 m y con el mismo rumbo.
    ('e0000000-0000-4000-8000-000000000043', '3', -12.04563, -77.042748, 180,
     'Parecido a la entrada norte', 'e0000000-0000-4000-8000-000000000021'),
    -- Para rechazar: lugar lejano y sin vista de la obra.
    ('e0000000-0000-4000-8000-000000000044', '4', -12.049548, -77.0428, 0,
     'Una calle cualquiera', null)
  ) as v(id, n, lat, lng, rumbo, motivo, dup)
on conflict (id) do nothing;

-- 009 T023: conservación de fotos (FR-019, FR-020, SC-007; D-143).
begin;
select * from no_plan();

insert into public.municipalidades (id, nombre) values ('00000000-0000-4000-8000-000000009301', 'Municipalidad plazos');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000009311', '00000000-0000-4000-8000-000000009301', 'PLZ-0001', 'Obra activa', 'activa'),
  ('00000000-0000-4000-8000-000000009312', '00000000-0000-4000-8000-000000009301', 'PLZ-0002', 'Obra por terminar', 'activa');
insert into public.puntos_foto (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado) values
  ('00000000-0000-4000-8000-000000009321', '00000000-0000-4000-8000-000000009311', 'PRZ2345A', 'Punto A', -12.05, -77.04, 25, 90, 0, 'activo'),
  ('00000000-0000-4000-8000-000000009322', '00000000-0000-4000-8000-000000009312', 'PRZ2345B', 'Punto B', -12.06, -77.05, 25, 90, 0, 'activo');

-- terminada_en
select is((select terminada_en from public.obras where cui = 'PLZ-0002'), null, 'una obra activa no tiene terminada_en');
update public.obras set estado = 'terminada' where cui = 'PLZ-0002';
select isnt((select terminada_en from public.obras where cui = 'PLZ-0002'), null, 'al terminar se pone la fecha');
update public.obras set estado = 'activa' where cui = 'PLZ-0002';
select is((select terminada_en from public.obras where cui = 'PLZ-0002'), null, 'al reabrir se borra');
update public.obras set estado = 'terminada' where cui = 'PLZ-0002';
update public.obras set terminada_en = '2020-01-01' where cui = 'PLZ-0002';
update public.obras set estado = 'activa' where cui = 'PLZ-0002';
update public.obras set estado = 'terminada' where cui = 'PLZ-0002';
select cmp_ok((select terminada_en from public.obras where cui = 'PLZ-0002'), '>', now() - interval '1 minute',
  'al volver a cerrar se renueva');

-- Capturas
insert into public.capturas (id, punto_id, capturada_en, enviada_en, modo_guia, id_anonimo_dia, estado, objeto) values
  ('00000000-0000-4000-8000-000000009331', '00000000-0000-4000-8000-000000009321', now() - interval '20 days', now() - interval '20 days', 'completa', repeat('a', 43), 'en_cuarentena', 'cuarentena/plz-1.webp'),
  ('00000000-0000-4000-8000-000000009332', '00000000-0000-4000-8000-000000009321', now() - interval '2 days', now() - interval '2 days', 'completa', repeat('b', 43), 'en_cuarentena', 'cuarentena/plz-2.webp'),
  ('00000000-0000-4000-8000-000000009333', '00000000-0000-4000-8000-000000009322', now() - interval '3 days', now() - interval '3 days', 'completa', repeat('c', 43), 'aprobada', 'aprobadas/plz-3.webp'),
  ('00000000-0000-4000-8000-000000009334', '00000000-0000-4000-8000-000000009321', now() - interval '3 days', now() - interval '3 days', 'completa', repeat('d', 43), 'aprobada', 'aprobadas/plz-4.webp');

set local role service_role;
select is((select count(*)::int from public.capturas_vencidas_por_plazo(now(), 100) where plazo = 'cuarentena'), 1,
  'vence la cuarentena de 20 días (máximo 14)');
select is((select captura_id from public.capturas_vencidas_por_plazo(now(), 100) where plazo = 'cuarentena'),
  '00000000-0000-4000-8000-000000009331'::uuid, 'es la de 20 días');
select is((select count(*)::int from public.capturas_vencidas_por_plazo(now(), 100) where plazo = 'tras_cierre'), 0,
  'ninguna aprobada vence antes de los 1825 días');
select is((select count(*)::int from public.capturas_vencidas_por_plazo(now() + interval '1826 days', 100) where plazo = 'tras_cierre'),
  1, 'con el reloj adelantado vence la aprobada de la obra terminada');
select is((select count(*)::int from public.capturas_vencidas_por_plazo(now() + interval '1826 days', 100)
            where captura_id = '00000000-0000-4000-8000-000000009334'), 0,
  'la aprobada de una obra activa nunca vence');
select is((select count(*)::int from public.capturas_vencidas_por_plazo(now() + interval '3000 days', 100)), 3,
  'el límite no oculta nada (2 en cuarentena y 1 tras cierre)');
select is((select count(*)::int from public.capturas_vencidas_por_plazo(now() + interval '3000 days', 1)), 1,
  'respeta el límite');
reset role;
update public.obras set estado = 'activa' where cui = 'PLZ-0002';
set local role service_role;
select is((select count(*)::int from public.capturas_vencidas_por_plazo(now() + interval '3000 days', 100)
            where plazo = 'tras_cierre'), 0, 'una obra reabierta suspende el plazo');
reset role;

-- Solo service_role ejecuta
set local role anon;
select throws_ok($$select * from public.capturas_vencidas_por_plazo(now(), 1)$$, '42501', null, 'anon no ejecuta');
reset role;
select set_config('request.jwt.claims', '{"sub":"x","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select * from public.capturas_vencidas_por_plazo(now(), 1)$$, '42501', null, 'authenticated no ejecuta');
reset role;

-- borrados_por_plazo
set local role service_role;
select lives_ok($$select public.registrar_borrado_por_plazo('00000000-0000-4000-8000-000000009311', 'cuarentena', 2)$$,
  'service_role registra el borrado');
select throws_ok($$select public.registrar_borrado_por_plazo('00000000-0000-4000-8000-000000009311', 'cuarentena', 0)$$,
  '23514', null, 'la cantidad es mayor que cero');
reset role;
set local role anon;
select is((select count(*)::int from public.borrados_por_plazo), 1, 'anon lee los de obras visibles');
select throws_ok($$insert into public.borrados_por_plazo (obra_id, plazo, cantidad)
  values ('00000000-0000-4000-8000-000000009311', 'cuarentena', 1)$$, '42501', null, 'anon no escribe');
reset role;

-- v_panel_cola_fotos: columnas anteriores y las nuevas al final
select is((select array_agg(attname::text order by attnum) from pg_attribute
            where attrelid = 'public.v_panel_cola_fotos'::regclass and attnum > 0 and not attisdropped),
  array['id', 'obra_id', 'municipalidad_id', 'punto_id', 'punto_nombre', 'capturada_en', 'captura_manual',
    'ubicacion_imprecisa', 'corregida_en_servidor', 'objeto', 'cuarentena_max_dias', 'aviso_por_vencer_dias',
    'vence_en', 'por_vencer'],
  'v_panel_cola_fotos conserva sus columnas y suma vence_en y por_vencer al final');

select * from finish();
rollback;

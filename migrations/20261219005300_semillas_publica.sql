-- 007 T041: semillas de la página pública de la demostración (research.md D-107, principio X).
-- Aditiva. Diez semanas de fotos aprobadas en los puntos K7MPQ2RX y H4TWN8CE de DEMO-0001 y cuatro
-- en el punto inactivo Z3VFB6JY, cada una con su fila en `versiones_reducidas` de clave fija de 22
-- caracteres. Solo datos de demostración: ninguna persona ni municipalidad real. Los objetos
-- `reducidas/v-{clave}-{480|1280}.webp` son imágenes sintéticas que genera `pnpm demo:fotos`
-- contra el almacén local; en la nube esos objetos no existen y la imagen responde 404.
--
-- La siembra vive en una función para que `reiniciar_demostracion()` (20261219005400) vuelva a
-- sembrar lo mismo. Sin SECURITY DEFINER: solo la ejecuta `service_role`.
--
-- Claves: 'Demo' + código del punto (8) + semana (2 dígitos) + 'A' x 8 = 22 caracteres.
-- Capturas: `d0000000-0000-4000-8000-` + hex(base + semana), con base 0x1000 (K7MPQ2RX), 0x2000
-- (H4TWN8CE) y 0x3000 (Z3VFB6JY). Fechas: lunes a las 10:00 (hora de Lima); la semana 10 es el
-- lunes 14 de diciembre de 2026 y las anteriores van de siete en siete días hacia atrás.

create or replace function public.sembrar_fotos_demostracion() returns integer
  language plpgsql
  set search_path = ''
as $$
declare
  sembradas integer := 0;
  insertadas integer := 0;
  punto record;
begin
  for punto in
    select * from (values
      ('d0000000-0000-4000-8000-000000000021'::uuid, 'K7MPQ2RX', 4096, 10),
      ('d0000000-0000-4000-8000-000000000022'::uuid, 'H4TWN8CE', 8192, 10),
      ('d0000000-0000-4000-8000-000000000023'::uuid, 'Z3VFB6JY', 12288, 4)
    ) as v(punto_id, codigo, base, semanas)
  loop
    -- Solo si el punto de la demostración existe (en una base sin esas semillas no hace nada).
    if not exists (select 1 from public.puntos_foto p where p.id = punto.punto_id) then
      continue;
    end if;

    insert into public.capturas
      (id, punto_id, capturada_en, enviada_en, modo_guia, id_anonimo_dia, estado, objeto)
    select format('d0000000-0000-4000-8000-%s', lpad(to_hex(punto.base + s), 12, '0'))::uuid,
           punto.punto_id,
           timestamptz '2026-12-14 10:00:00-05' - ((10 - s) * interval '7 days'),
           timestamptz '2026-12-14 10:00:05-05' - ((10 - s) * interval '7 days'),
           'sin_silueta',
           'demostracion-demostracion-demostracion-demo',
           'aprobada',
           format('aprobadas/d0000000-0000-4000-8000-%s.webp', lpad(to_hex(punto.base + s), 12, '0'))
      from generate_series(11 - punto.semanas, 10) as s
    on conflict (id) do nothing;
    get diagnostics insertadas = row_count;
    sembradas := sembradas + insertadas;

    insert into public.versiones_reducidas (captura_id, clave, anchos)
    select format('d0000000-0000-4000-8000-%s', lpad(to_hex(punto.base + s), 12, '0'))::uuid,
           'Demo' || punto.codigo || lpad(s::text, 2, '0') || 'AAAAAAAA',
           array[480, 1280]::smallint[]
      from generate_series(11 - punto.semanas, 10) as s
    on conflict (captura_id) do nothing;
  end loop;
  return sembradas;
end;
$$;

revoke all on function public.sembrar_fotos_demostracion() from public, anon, authenticated;
grant execute on function public.sembrar_fotos_demostracion() to service_role;

select public.sembrar_fotos_demostracion();

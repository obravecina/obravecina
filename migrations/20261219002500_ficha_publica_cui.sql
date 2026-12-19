-- 005 T026 (D-71): la ficha pública del punto trae el CUI de su obra, para el enlace «Proponer un
-- punto en esta obra». El CUI ya es público (`/api/v1/obras/{cui}/resultado`). Aditiva: la columna
-- nueva va al final, así que el código anterior sigue leyendo las columnas de antes.
create or replace view public.v_puntos_publicos with (security_invoker = true) as
  select p.codigo,
         p.nombre_publico,
         p.lat,
         p.lng,
         p.radio_m,
         p.rumbo_ref,
         p.inclinacion_ref,
         p.estado,
         o.nombre as obra_nombre,
         o.estado as obra_estado,
         case when p.foto_referencia_id is null then null
              else 'reducidas/' || p.foto_referencia_id::text || '-silueta.webp'
         end as silueta_objeto,
         o.municipalidad_id,
         o.cui as obra_cui
    from public.puntos_foto p
    join public.obras o on o.id = p.obra_id
   where o.estado in ('activa', 'terminada');

grant select on public.v_puntos_publicos to anon, authenticated, service_role;

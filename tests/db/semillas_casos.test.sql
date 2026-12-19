-- 006 T017: las semillas de casos existen y son coherentes (demo casos, FR-004, principio X).
-- Debe fallar hasta T037.
begin;
select plan(11);

select is((select count(*)::int from public.fichas_obra
            where obra_id = 'e0000000-0000-4000-8000-000000000011'), 1,
  'demo casos: la obra A tiene ficha oficial');
select ok((select datos_al is not null and fuente ilike '%demostraci%' from public.fichas_obra
            where obra_id = 'e0000000-0000-4000-8000-000000000011'),
  'FR-004: la ficha de demostración trae datos_al y su fuente');
select is((select count(*)::int from public.fichas_obra
            where obra_id = 'e0000000-0000-4000-8000-000000000012'), 0,
  'FR-004: la obra B no tiene ficha');
select ok((select count(*) >= 3 from public.canales_oficiales
            where municipalidad_id = 'e0000000-0000-4000-8000-000000000001'
              and tipo in ('denuncia', 'general') and activo)
          and exists (select 1 from public.canales_oficiales
            where municipalidad_id = 'e0000000-0000-4000-8000-000000000001'
              and tipo = 'emergencia' and nombre_es ilike '%serenazgo%'),
  'demo casos: hay canales de denuncia, general y serenazgo');
select is((select count(*)::int from public.palabras_clave
            where municipalidad_id = 'e0000000-0000-4000-8000-000000000001' and retirado_en is null),
  2, 'demo casos: hay dos palabras clave agregadas');
select is((select count(distinct c.estado)::int from public.casos c
            join public.obras o on o.id = c.obra_id
            where o.municipalidad_id = 'e0000000-0000-4000-8000-000000000001'),
  6, 'demo casos: hay un caso de cada uno de los seis estados');
select is((select count(*)::int from public.casos c join public.obras o on o.id = c.obra_id
            where o.municipalidad_id = 'e0000000-0000-4000-8000-000000000001'), 8,
  'demo casos: ocho casos en total');
select ok(exists (select 1 from public.casos where via = 'denuncia'),
  'demo casos: hay un caso de denuncia');
select ok(exists (select 1 from public.casos where marca = 'peligro'),
  'demo casos: hay un caso con peligro');
select ok((select count(*) = 2
              and count(*) filter (where texto_en_estado = 'aprobada') = 1
              and count(*) filter (where texto_en_estado = 'ausente') = 1
             from public.preguntas_frecuentes),
  'FR-004: dos preguntas frecuentes, una con inglés aprobado y otra sin él');
select is((select count(distinct codigo_hash)::int from public.casos), (select count(*)::int from public.casos),
  'demo casos: los códigos de las semillas son distintos');

select * from finish();
rollback;

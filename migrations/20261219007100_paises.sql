-- Generado por tools/parametros/generar-migracion.ts desde el catálogo de parámetros.
-- No editar a mano (principio XIII; 001/research.md D-17).

-- 009 D-141: perfiles de país. Los datos son públicos (ley, política, emergencias, detector) y no
-- llevan datos personales: anon y authenticated los leen; nadie los escribe por la Data API,
-- porque las filas llegan con esta migración generada desde config/paises/*.json.
-- Sin SECURITY DEFINER.
create table if not exists public.paises (
  codigo             text primary key check (codigo ~ '^[a-z]{2}$'),
  ley_datos          text not null check (char_length(ley_datos) between 3 and 120),
  politica_url       text not null check (politica_url ~ '^https://'),
  emergencias        jsonb not null
    check (jsonb_typeof(emergencias) = 'array' and jsonb_array_length(emergencias) >= 1),
  identificador_obra jsonb not null
    check (jsonb_typeof(identificador_obra) = 'object'
           and identificador_obra ? 'nombre' and identificador_obra ? 'patron'),
  zona_horaria       text not null check (char_length(zona_horaria) between 3 and 60),
  idioma             text not null check (idioma in ('es', 'en')),
  detector_placas    jsonb not null
    check (jsonb_typeof(detector_placas) = 'object'
           and detector_placas ? 'id' and detector_placas ? 'version' and detector_placas ? 'sha256')
);

-- El valor que el país fija para una clave del catálogo, con el rango que deja a los de abajo.
create table if not exists public.valores_pais (
  pais       text not null references public.paises (codigo),
  clave      text not null references public.parametros_defecto (clave),
  valor      jsonb not null check (jsonb_typeof(valor) in ('number', 'string')),
  rango_min  numeric,
  rango_max  numeric,
  primary key (pais, clave),
  check ((rango_min is null) = (rango_max is null)),
  check (rango_min is null or rango_min <= rango_max)
);

create index if not exists valores_pais_clave_idx on public.valores_pais (clave);

alter table public.paises enable row level security;
alter table public.valores_pais enable row level security;

drop policy if exists "paises_select_anon" on public.paises;
create policy "paises_select_anon" on public.paises for select to anon using (true);
drop policy if exists "paises_select_authenticated" on public.paises;
create policy "paises_select_authenticated" on public.paises for select to authenticated using (true);
drop policy if exists "paises_insert_anon" on public.paises;
create policy "paises_insert_anon" on public.paises for insert
  to anon with check ((select auth.uid()) is not null and false);
drop policy if exists "paises_insert_authenticated" on public.paises;
create policy "paises_insert_authenticated" on public.paises for insert
  to authenticated with check ((select auth.uid()) is not null and false);
drop policy if exists "paises_update_anon" on public.paises;
create policy "paises_update_anon" on public.paises for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
drop policy if exists "paises_update_authenticated" on public.paises;
create policy "paises_update_authenticated" on public.paises for update
  to authenticated using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
drop policy if exists "paises_delete_anon" on public.paises;
create policy "paises_delete_anon" on public.paises for delete
  to anon using ((select auth.uid()) is not null and false);
drop policy if exists "paises_delete_authenticated" on public.paises;
create policy "paises_delete_authenticated" on public.paises for delete
  to authenticated using ((select auth.uid()) is not null and false);

drop policy if exists "valores_pais_select_anon" on public.valores_pais;
create policy "valores_pais_select_anon" on public.valores_pais for select to anon using (true);
drop policy if exists "valores_pais_select_authenticated" on public.valores_pais;
create policy "valores_pais_select_authenticated" on public.valores_pais for select
  to authenticated using (true);
drop policy if exists "valores_pais_insert_anon" on public.valores_pais;
create policy "valores_pais_insert_anon" on public.valores_pais for insert
  to anon with check ((select auth.uid()) is not null and false);
drop policy if exists "valores_pais_insert_authenticated" on public.valores_pais;
create policy "valores_pais_insert_authenticated" on public.valores_pais for insert
  to authenticated with check ((select auth.uid()) is not null and false);
drop policy if exists "valores_pais_update_anon" on public.valores_pais;
create policy "valores_pais_update_anon" on public.valores_pais for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
drop policy if exists "valores_pais_update_authenticated" on public.valores_pais;
create policy "valores_pais_update_authenticated" on public.valores_pais for update
  to authenticated using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
drop policy if exists "valores_pais_delete_anon" on public.valores_pais;
create policy "valores_pais_delete_anon" on public.valores_pais for delete
  to anon using ((select auth.uid()) is not null and false);
drop policy if exists "valores_pais_delete_authenticated" on public.valores_pais;
create policy "valores_pais_delete_authenticated" on public.valores_pais for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.paises, public.valores_pais from public, anon, authenticated;
grant select on public.paises, public.valores_pais to anon, authenticated, service_role;

insert into public.paises
  (codigo, ley_datos, politica_url, emergencias, identificador_obra, zona_horaria, idioma,
   detector_placas)
values
  ('pe', 'Ley 29733', 'https://obravecina.example/privacidad', '[{"numero":"105","servicio":"paises.pe.emergencias.policia"},{"numero":"116","servicio":"paises.pe.emergencias.bomberos"},{"numero":"106","servicio":"paises.pe.emergencias.samu"}]'::jsonb, '{"nombre":"CUI","patron":"^[0-9]{7}$"}'::jsonb, 'America/Lima', 'es', '{"id":"placas","version":"2023mar","sha256":"6d4978a7b6d25514d5e24811b82bfb511d166bdd8ca3b03aa63c1623d4d039c7"}'::jsonb)
on conflict (codigo) do update set
  ley_datos = excluded.ley_datos,
  politica_url = excluded.politica_url,
  emergencias = excluded.emergencias,
  identificador_obra = excluded.identificador_obra,
  zona_horaria = excluded.zona_horaria,
  idioma = excluded.idioma,
  detector_placas = excluded.detector_placas;

-- Las municipalidades que ya existen quedan en Perú (valor por defecto) y el código anterior sigue
-- insertando sin país (D-141).
alter table public.municipalidades
  add column if not exists pais text not null default 'pe' references public.paises (codigo);
create index if not exists municipalidades_pais_idx on public.municipalidades (pais);

-- T020: municipalidades y obras (001/data-model.md; D-03). Base común: la 004 agrega los roles
-- por municipalidad y la 009 la marca de demostración fija desde la creación.
-- anon y authenticated solo leen lo público; escribe el servidor como service_role (D-04).

create table public.municipalidades (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null check (char_length(nombre) between 3 and 120),
  es_demostracion boolean not null default false
);

-- Como máximo una municipalidad de demostración por instalación (principio II; 009 FR-003).
create unique index municipalidades_una_demostracion
  on public.municipalidades (es_demostracion) where es_demostracion;

create table public.obras (
  id               uuid primary key default gen_random_uuid(),
  municipalidad_id uuid not null references public.municipalidades (id),
  cui              text not null unique,
  nombre           text not null check (char_length(nombre) between 1 and 200),
  area             jsonb check (area is null or jsonb_typeof(area) = 'object'),
  estado           text not null default 'activa'
    check (estado in ('activa', 'terminada', 'inactiva'))
);

create index obras_municipalidad_idx on public.obras (municipalidad_id);

alter table public.municipalidades enable row level security;
alter table public.obras enable row level security;

-- Lectura pública: el nombre de la municipalidad y las obras visibles no son datos privados.
create policy "municipalidades_select_anon" on public.municipalidades for select
  to anon using (true);
create policy "municipalidades_select_authenticated" on public.municipalidades for select
  to authenticated using (true);
create policy "obras_select_anon" on public.obras for select
  to anon using (estado in ('activa', 'terminada'));
create policy "obras_select_authenticated" on public.obras for select
  to authenticated using (estado in ('activa', 'terminada'));

grant select on public.municipalidades, public.obras to anon, authenticated;
grant select, insert, update, delete on public.municipalidades, public.obras to service_role;

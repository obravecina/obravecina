-- T012: detectores vigentes del difuminado (002/data-model.md `detectores`; D-36).
-- Lectura pública; un solo `vigente` por nombre. La escribe la migración que publica cada versión.
-- `cobertura_medida` y `bajo_meta` llegan con T042 (historia 1).

create table public.detectores (
  nombre  text not null check (nombre in ('caras', 'placas')),
  version text not null check (char_length(version) between 1 and 40),
  sha256  text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  estado  text not null check (estado in ('vigente', 'retirado')),
  primary key (nombre, version)
);

create unique index detectores_un_vigente_idx
  on public.detectores (nombre)
  where estado = 'vigente';

alter table public.detectores enable row level security;

create policy "detectores_select_anon" on public.detectores for select
  to anon using (true);
create policy "detectores_select_authenticated" on public.detectores for select
  to authenticated using (true);

grant select on public.detectores to anon, authenticated;
grant select, insert, update, delete on public.detectores to service_role;

-- Primeros ONNX publicados (T013). Huellas del manifiesto incluido en la app.
insert into public.detectores (nombre, version, sha256, estado) values
  ('caras', '2023mar', '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4', 'vigente'),
  ('placas', '2023mar', '6d4978a7b6d25514d5e24811b82bfb511d166bdd8ca3b03aa63c1623d4d039c7', 'vigente');

-- T027: registro de /api/cron (ADR 0009; 001/research.md D-11). Guarda cuántas llamadas lleva
-- cada ventana (límite de uso) y qué tareas ya corrieron en ella (idempotencia), también si la
-- app corre en varias instancias. No tiene datos de vecinos. Solo service_role lo lee y lo
-- escribe: RLS activado y ninguna política para anon ni para authenticated.

create table public.cron_llamadas (
  id          bigint generated always as identity primary key,
  ventana     timestamptz not null,
  llamada_en  timestamptz not null default now()
);

create index cron_llamadas_ventana_idx on public.cron_llamadas (ventana);

create table public.cron_tareas (
  tarea         text not null check (tarea ~ '^[a-z][a-z0-9_]{0,62}$'),
  ventana       timestamptz not null,
  reservada_en  timestamptz not null default now(),
  primary key (tarea, ventana)
);

create index cron_tareas_ventana_idx on public.cron_tareas (ventana);

alter table public.cron_llamadas enable row level security;
alter table public.cron_tareas enable row level security;

revoke all on public.cron_llamadas, public.cron_tareas from anon, authenticated;
grant select, insert, delete on public.cron_llamadas, public.cron_tareas to service_role;

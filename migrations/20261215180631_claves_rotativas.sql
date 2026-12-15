-- T022: claves de los identificadores anónimos que rotan (001/data-model.md `claves_rotativas`;
-- D-07). Solo service_role las lee y las escribe: RLS activado y ninguna política para anon ni
-- para authenticated. El cron borra cada clave al pasar `borrar_despues_de` (T027).

create table public.claves_rotativas (
  ambito            text not null
    check (ambito in ('captura_dia', 'opinion_semana', 'propuesta_semana', 'huella_red_dia')),
  -- Un día (2026-12-15) o una semana ISO (2026-W51).
  periodo           text not null check (periodo ~ '^[0-9]{4}-([0-9]{2}-[0-9]{2}|W[0-9]{2})$'),
  clave             bytea not null check (octet_length(clave) = 32),
  borrar_despues_de timestamptz not null,
  primary key (ambito, periodo)
);

create index claves_rotativas_vencimiento_idx on public.claves_rotativas (borrar_despues_de);

alter table public.claves_rotativas enable row level security;

revoke all on public.claves_rotativas from anon, authenticated;
grant select, insert, update, delete on public.claves_rotativas to service_role;

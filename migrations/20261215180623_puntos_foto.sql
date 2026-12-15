-- T021: puntos de foto y su vista pública (001/data-model.md `puntos_foto`; D-03, D-06, D-25).
-- anon y authenticated solo leen los puntos de obras visibles; escribe el servidor como
-- service_role (D-04). La foto de referencia apunta a `capturas`, que llega con T043: la clave
-- foránea se agrega en esa migración.

create table public.puntos_foto (
  id                 uuid primary key default gen_random_uuid(),
  obra_id            uuid not null references public.obras (id),
  -- 8 caracteres de un alfabeto sin ambigüedades: sin 0, 1, I, L ni O (D-25).
  codigo             text not null unique check (codigo ~ '^[2-9A-HJKMNP-Z]{8}$'),
  nombre_publico     text not null check (char_length(nombre_publico) between 1 and 60),
  lat                numeric(9, 6) not null check (lat between -90 and 90),
  lng                numeric(9, 6) not null check (lng between -180 and 180),
  radio_m            smallint not null,
  rumbo_ref          smallint not null check (rumbo_ref between 0 and 359),
  inclinacion_ref    smallint not null check (inclinacion_ref between -90 and 90),
  estado             text not null default 'activo' check (estado in ('activo', 'inactivo')),
  foto_referencia_id uuid
);

create index puntos_foto_obra_idx on public.puntos_foto (obra_id);

-- El radio queda dentro del rango de captura.radio_validacion_m (FR-003). El rango sale del
-- catálogo, no de un literal (principio XIII): un CHECK no puede leer otra tabla, por eso es un
-- disparador. Sin SECURITY DEFINER.
create function public.validar_radio_punto() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  rango record;
begin
  select d.minimo, d.maximo into rango
    from public.parametros_defecto d where d.clave = 'captura.radio_validacion_m';
  if new.radio_m < rango.minimo or new.radio_m > rango.maximo then
    raise exception 'radio_m fuera del rango de captura.radio_validacion_m'
      using errcode = 'check_violation';
  end if;
  return new;
end
$$;

create trigger puntos_foto_radio
  before insert or update of radio_m on public.puntos_foto
  for each row execute function public.validar_radio_punto();

alter table public.puntos_foto enable row level security;

create policy "puntos_foto_select_anon" on public.puntos_foto for select
  to anon using (
    exists (select 1 from public.obras o
             where o.id = obra_id and o.estado in ('activa', 'terminada'))
  );
create policy "puntos_foto_select_authenticated" on public.puntos_foto for select
  to authenticated using (
    exists (select 1 from public.obras o
             where o.id = obra_id and o.estado in ('activa', 'terminada'))
  );

grant select on public.puntos_foto to anon, authenticated;
grant select, insert, update, delete on public.puntos_foto to service_role;
-- El disparador lee el rango con los permisos de quien escribe.
grant select on public.parametros_defecto to service_role;

-- Lo que ve el vecino al abrir el punto (contracts/captura.openapi.yaml, GET /v1/puntos/{codigo}).
-- Incluye los puntos inactivos, para que la app pueda decirlo (spec, casos límite). La silueta se
-- guarda junto a las versiones reducidas de la foto de referencia (D-08, D-21).
create view public.v_puntos_publicos with (security_invoker = true) as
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
         end as silueta_objeto
    from public.puntos_foto p
    join public.obras o on o.id = p.obra_id
   where o.estado in ('activa', 'terminada');

grant select on public.v_puntos_publicos to anon, authenticated, service_role;

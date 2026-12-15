-- T043: capturas de los vecinos (001/data-model.md `capturas`; D-07, D-08; FR-004, FR-016 a
-- FR-018). Solo el servidor (service_role) la lee y la escribe: anon y authenticated no tienen
-- ningún privilegio. Las fotos aprobadas se publican más adelante por vistas propias (004, 007).
-- La tabla no tiene ninguna columna de ubicación del vecino (FR-004, SC-006).

create table public.capturas (
  id                  uuid primary key default gen_random_uuid(),
  punto_id            uuid not null references public.puntos_foto (id),
  -- Momento de la captura en el teléfono; el servidor rechaza una futura o vencida (FR-018).
  capturada_en        timestamptz not null,
  -- Cuándo llegó el pedido al servidor. Con capturada_en muestra cuánto esperó la foto.
  enviada_en          timestamptz not null default now(),
  modo_guia           text not null
    check (modo_guia in ('completa', 'solo_silueta', 'sin_silueta', 'manual')),
  captura_manual      boolean not null default false,
  ubicacion_imprecisa boolean not null default false,
  -- La foto esperó en la cola del teléfono (FR-018); la moderación lo ve.
  enviada_desde_cola  boolean not null default false,
  -- HMAC con la clave del día (D-07), en base64url. Nunca el token del teléfono.
  id_anonimo_dia      text not null check (id_anonimo_dia ~ '^[A-Za-z0-9_-]{43}$'),
  estado              text not null default 'reservada'
    check (estado in ('reservada', 'en_cuarentena', 'aprobada', 'rechazada', 'vencida')),
  -- Clave en el bucket (D-08); nunca el nombre original del archivo.
  objeto              text not null unique
    check (objeto ~ '^(cuarentena|revisadas|aprobadas)/[A-Za-z0-9][A-Za-z0-9._-]{0,127}$'
           and objeto !~ '\.\.')
);

-- FR-017: una captura por teléfono, punto y día en la zona horaria del país. El 1 de
-- captura.fotos_por_telefono_punto_dia (solo código) depende de esta restricción.
create unique index capturas_una_por_dia_idx on public.capturas
  (punto_id, id_anonimo_dia, ((capturada_en at time zone 'America/Lima')::date));

-- El cron busca las reservas viejas (T047).
create index capturas_reservadas_idx on public.capturas (enviada_en) where estado = 'reservada';

-- Transiciones de data-model.md. Sin SECURITY DEFINER.
create function public.validar_transicion_captura() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if new.estado is distinct from old.estado and not (
       (old.estado = 'reservada' and new.estado in ('en_cuarentena', 'vencida'))
    or (old.estado = 'en_cuarentena' and new.estado in ('aprobada', 'rechazada'))
  ) then
    raise exception 'Transición de captura no permitida: % a %', old.estado, new.estado
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger capturas_transicion
  before update of estado on public.capturas
  for each row execute function public.validar_transicion_captura();

alter table public.capturas enable row level security;

revoke all on public.capturas from anon, authenticated;
grant select, insert on public.capturas to service_role;
-- Después de reservar, el servidor solo cambia el estado y la clave del objeto (D-08).
grant update (estado, objeto) on public.capturas to service_role;

-- La foto de referencia de un punto es una captura (data-model.md `puntos_foto`).
alter table public.puntos_foto
  add constraint puntos_foto_foto_referencia_fk
  foreign key (foto_referencia_id) references public.capturas (id) on delete set null;

-- El código del punto usa el mismo alfabeto que `CodigoPunto` del contrato: sin 0, 1, I, L, O
-- ni U (D-25).
alter table public.puntos_foto drop constraint puntos_foto_codigo_check;
alter table public.puntos_foto
  add constraint puntos_foto_codigo_check check (codigo ~ '^[2-9A-HJKMNP-TV-Z]{8}$');

-- Semilla (T023): el punto de demostración K7MPQ2RX recibe su foto de referencia, aprobada. Solo
-- datos inventados (principio X); el objeto no existe en ningún bucket hasta que se suba.
insert into public.capturas
  (id, punto_id, capturada_en, enviada_en, modo_guia, id_anonimo_dia, estado, objeto)
values
  ('d0000000-0000-4000-8000-000000000031', 'd0000000-0000-4000-8000-000000000021',
   '2026-12-01 10:00:00-05', '2026-12-01 10:00:05-05', 'sin_silueta',
   'demostracion-demostracion-demostracion-demo', 'aprobada',
   'aprobadas/d0000000-0000-4000-8000-000000000031.webp');

update public.puntos_foto
   set foto_referencia_id = 'd0000000-0000-4000-8000-000000000031'
 where id = 'd0000000-0000-4000-8000-000000000021';

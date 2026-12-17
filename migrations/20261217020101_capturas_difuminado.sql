-- T020 y T042: columnas de difuminado que la reserva del teléfono registra (FR-016, FR-018).
-- El resto de la revisión del servidor llega en la historia 4. Valores por defecto para que las
-- filas anteriores sigan siendo válidas.

alter table public.capturas
  add column zonas_auto smallint not null default 0
    check (zonas_auto >= 0),
  add column zonas_vecino smallint not null default 0
    check (zonas_vecino >= 0),
  add column version_detectores_tel text
    check (version_detectores_tel is null or char_length(version_detectores_tel) between 1 and 80),
  add column placas_bajo_meta boolean not null default false;

-- 015 D-201. Se conservan la RLS y los permisos de municipalidades.
alter table public.municipalidades
  add column mapa_pmtiles_url text
    check (mapa_pmtiles_url collate "C" ~ '^/mapas/[a-z0-9][a-z0-9-]{0,62}\.pmtiles$'),
  add column mapa_bbox double precision[]
    check (mapa_bbox is null or (
      array_ndims(mapa_bbox) = 1 and array_lower(mapa_bbox, 1) = 1
      and cardinality(mapa_bbox) = 4
      and mapa_bbox[1] between -180 and 180 and mapa_bbox[3] between -180 and 180
      and mapa_bbox[2] between -90 and 90 and mapa_bbox[4] between -90 and 90
      and mapa_bbox[1] < mapa_bbox[3] and mapa_bbox[2] < mapa_bbox[4]
    ) is true),
  add column mapa_bytes bigint check (mapa_bytes > 0),
  add column mapa_version integer not null default 0 check (mapa_version >= 0),
  add constraint municipalidades_mapa_completo check (
    (mapa_pmtiles_url is null) = (mapa_bbox is null)
    and (mapa_bbox is null) = (mapa_bytes is null));

-- T042: columnas de 002/data-model.md `detectores`. No se edita la migración ya aplicada de T012.
-- Hasta T043, placas queda bajo la meta: la cobertura todavía no se midió.

alter table public.detectores
  add column cobertura_medida numeric(5, 2),
  add column bajo_meta boolean not null default false;

alter table public.detectores
  add constraint detectores_cobertura_medida_rango
  check (cobertura_medida is null or (cobertura_medida >= 0 and cobertura_medida <= 100));

update public.detectores
  set bajo_meta = true
  where nombre = 'placas' and estado = 'vigente';

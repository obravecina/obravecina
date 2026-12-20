-- BORRADOR de la verificación V-3 (009 research.md V-3, D-138). NO va en `migrations/`.
-- Se aplica a mano al stack local de Amplify para ver si `db lint` y la Data API aceptan:
--   drop constraint, drop not null, índices únicos parciales y `grant select (columnas)`.
-- Después se reinicia el stack a las migraciones del repositorio (`local reset`).
-- La migración real es 20261219007400_valores_parametro_niveles.sql (T027).

begin;

-- 1. Fuera los check de 005 (solo amplían lo aceptado: principio XI).
alter table public.valores_parametro drop constraint valores_parametro_nivel_check;
alter table public.valores_parametro drop constraint valores_parametro_clave_check;
alter table public.valores_parametro drop constraint valores_parametro_obra_con_nivel;
alter table public.valores_parametro drop constraint valores_parametro_sin_punto;

-- 2. El nivel instalación no lleva municipalidad.
alter table public.valores_parametro alter column municipalidad_id drop not null;

-- 3. Rango que cada nivel deja a los de abajo.
alter table public.valores_parametro
  add column rango_min numeric,
  add column rango_max numeric;

-- 4. Forma por nivel y FK a la clave del catálogo.
alter table public.valores_parametro
  add constraint valores_parametro_nivel_check
    check (nivel in ('instalacion', 'municipalidad', 'obra', 'punto')),
  add constraint valores_parametro_forma_nivel check (
    (nivel = 'instalacion' and municipalidad_id is null and obra_id is null and punto_id is null)
    or (nivel = 'municipalidad' and municipalidad_id is not null and obra_id is null and punto_id is null)
    or (nivel = 'obra' and municipalidad_id is not null and obra_id is not null and punto_id is null)
    or (nivel = 'punto' and municipalidad_id is not null and obra_id is null and punto_id is not null)
  ),
  add constraint valores_parametro_clave_fkey
    foreign key (clave) references public.parametros_defecto (clave);

-- 5. Índices únicos parciales (el unique (nivel, obra_id, clave) de 005 se mantiene).
create unique index valores_parametro_instalacion_uq
  on public.valores_parametro (clave) where nivel = 'instalacion';
create unique index valores_parametro_municipalidad_uq
  on public.valores_parametro (municipalidad_id, clave) where nivel = 'municipalidad';
create unique index valores_parametro_punto_uq
  on public.valores_parametro (punto_id, clave) where nivel = 'punto';

-- 6. anon lee el valor, pero no quién ni cuándo lo cambió (permiso por columna).
revoke select on public.valores_parametro from anon;
grant select (id, nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max)
  on public.valores_parametro to anon;
drop policy "valores_parametro_select_anon" on public.valores_parametro;
create policy "valores_parametro_select_anon" on public.valores_parametro for select
  to anon using (true);

-- 7. authenticated: update por columna. El `upsert` de 005 (`resolution=merge-duplicates`, que
-- manda todas las columnas del cuerpo en el `do update set`) da 42501 con los permisos de 005,
-- que solo dan update sobre (valor, cambiado_por, cambiado_en). Hallazgo de V-3: hace falta
-- update también sobre las columnas de la clave. La política `with check` sigue protegiendo la
-- pertenencia a la municipalidad.
grant update (rango_min, rango_max, nivel, municipalidad_id, obra_id, punto_id, clave)
  on public.valores_parametro to authenticated;

commit;

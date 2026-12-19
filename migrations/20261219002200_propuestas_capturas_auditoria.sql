-- 005 T013: la foto de una propuesta como captura, auditoría de propuestas y puntos, y marca del
-- área (005/data-model.md; D-59, D-68). Aditiva y compatible con la versión anterior: columnas
-- nuevas con valor por defecto, `CHECK` ampliado. Sin SECURITY DEFINER.

alter table public.capturas
  add column if not exists origen text not null default 'vecino'
    check (origen in ('vecino', 'propuesta')),
  add column if not exists propuesta_id uuid references public.propuestas_punto (id);

-- La foto de una propuesta no trae el identificador diario del teléfono (FR-014).
alter table public.capturas alter column id_anonimo_dia drop not null;
alter table public.capturas drop constraint if exists capturas_id_anonimo_o_propuesta;
alter table public.capturas
  add constraint capturas_id_anonimo_o_propuesta
  check (origen = 'propuesta' or id_anonimo_dia is not null);
alter table public.capturas drop constraint if exists capturas_propuesta_con_id;
alter table public.capturas
  add constraint capturas_propuesta_con_id
  check (origen <> 'propuesta' or propuesta_id is not null);

create index if not exists capturas_propuesta_idx on public.capturas (propuesta_id)
  where propuesta_id is not null;

-- Moderación y administración insertan la foto de una propuesta ya revisada (D-59).
drop policy if exists "capturas_insert_authenticated" on public.capturas;
create policy "capturas_insert_authenticated" on public.capturas for insert
  to authenticated with check (
    origen = 'propuesta'
    and estado = 'revisada'
    and exists (
      select 1
        from public.propuestas_punto pr
        join public.obras o on o.id = pr.obra_id
        join public.puntos_foto p on p.id = capturas.punto_id and p.obra_id = o.id
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where pr.id = capturas.propuesta_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  );
grant insert on public.capturas to authenticated;

-- La auditoría suma propuestas y puntos (FR-015).
alter table public.auditoria drop constraint if exists auditoria_elemento_tipo_check;
alter table public.auditoria
  add constraint auditoria_elemento_tipo_check
  check (
    elemento_tipo in (
      'foto', 'comentario', 'grupo', 'respuesta', 'rol', 'funcionario', 'configuracion',
      'propuesta', 'punto'
    )
  );

-- D-68: cuando cambia el área de la obra, las propuestas en revisión quedan marcadas para que el
-- dominio las recalcule. El disparador no calcula geometría (D-06).
create function public.marcar_propuestas_area() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  update public.propuestas_punto
     set area_revisar = true
   where obra_id = new.id and estado = 'en_revision';
  return new;
end;
$$;

create trigger obras_area_cambia
  after update of area on public.obras
  for each row when (old.area is distinct from new.area)
  execute function public.marcar_propuestas_area();

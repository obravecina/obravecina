-- 006 T030: cupo diario de preguntas, consumo de IA y ampliación de la auditoría (006/data-model.md;
-- D-74, D-79). Aditiva: solo amplía `check` y agrega tablas; no edita migraciones aplicadas.
-- Sin SECURITY DEFINER.

-- Cupo diario por teléfono (D-74). Sin hora, sin caso y sin correlativo: nada une el cupo con
-- ninguna pregunta (FR-014, SC-005). Solo service_role. El cron borra los días anteriores.
create table public.cupos_caso (
  id_anonimo_dia text primary key check (id_anonimo_dia ~ '^[A-Za-z0-9_-]{43}$'),
  dia            date not null,
  usados         smallint not null check (usados between 1 and 10)
);

create index cupos_caso_dia_idx on public.cupos_caso (dia);

-- Consumo estimado de IA por municipalidad y mes (D-79). Solo service_role.
create table public.consumo_ia (
  municipalidad_id uuid not null references public.municipalidades (id),
  mes              date not null check (mes = date_trunc('month', mes)::date),
  usd_estimado     numeric(10, 4) not null default 0 check (usd_estimado >= 0),
  primary key (municipalidad_id, mes)
);

alter table public.cupos_caso enable row level security;
alter table public.consumo_ia enable row level security;
revoke all on public.cupos_caso, public.consumo_ia from public, anon, authenticated;
grant select, insert, update, delete on public.cupos_caso, public.consumo_ia to service_role;

-- Toma un cupo de forma atómica: dos envíos simultáneos con un solo cupo, pasa uno.
create function public.tomar_cupo_caso(p_id text, p_dia date, p_maximo integer) returns boolean
  language sql
  set search_path = ''
as $$
  with tomado as (
    insert into public.cupos_caso as c (id_anonimo_dia, dia, usados)
    values (p_id, p_dia, 1)
    on conflict (id_anonimo_dia) do update set usados = c.usados + 1
      where c.usados < p_maximo
    returning 1
  )
  select exists (select 1 from tomado);
$$;

-- Suma el gasto estimado del mes de una municipalidad y devuelve el total.
create function public.sumar_consumo_ia(p_municipalidad uuid, p_mes date, p_usd numeric)
  returns numeric
  language sql
  set search_path = ''
as $$
  insert into public.consumo_ia as k (municipalidad_id, mes, usd_estimado)
  values (p_municipalidad, p_mes, p_usd)
  on conflict (municipalidad_id, mes) do update set usd_estimado = k.usd_estimado + excluded.usd_estimado
  returning k.usd_estimado;
$$;

revoke all on function public.tomar_cupo_caso(text, date, integer) from public, anon, authenticated;
revoke all on function public.sumar_consumo_ia(uuid, date, numeric) from public, anon, authenticated;
grant execute on function public.tomar_cupo_caso(text, date, integer) to service_role;
grant execute on function public.sumar_consumo_ia(uuid, date, numeric) to service_role;

alter table public.auditoria drop constraint if exists auditoria_elemento_tipo_check;
alter table public.auditoria
  add constraint auditoria_elemento_tipo_check
  check (
    elemento_tipo in (
      'foto', 'comentario', 'grupo', 'respuesta', 'rol', 'funcionario', 'configuracion',
      'propuesta', 'punto', 'caso', 'pregunta_frecuente', 'canal', 'palabra_clave'
    )
  );

alter table public.claves_rotativas drop constraint if exists claves_rotativas_ambito_check;
alter table public.claves_rotativas
  add constraint claves_rotativas_ambito_check
  check (ambito in ('captura_dia', 'opinion_semana', 'propuesta_semana', 'huella_red_dia', 'caso_dia'));

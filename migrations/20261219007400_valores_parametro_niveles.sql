-- 009 T027 (migración 5 de 7; data-model.md «Valor configurado» y «Funciones de configuración»;
-- research.md D-138, D-139, D-140; FR-008 a FR-014, FR-022; verificación V-3 en
-- specs/009-configuracion-instalacion/checklists/verificaciones.md). Aditiva: quitar un `check`
-- solo amplía lo aceptado, y el código de 005 (`upsert` con `onConflict: 'nivel,obra_id,clave'`)
-- sigue escribiendo filas válidas. Todas las funciones son SECURITY INVOKER, con
-- `set search_path = ''`. Sin privilegios de dueño y sin creación de roles.

-- ---------------------------------------------------------------------------------------------
-- Tabla: todos los niveles (D-138)

-- Fuera los `check` de 005 que la limitaban al nivel obra y a una sola clave.
alter table public.valores_parametro drop constraint valores_parametro_nivel_check;
alter table public.valores_parametro drop constraint valores_parametro_clave_check;
alter table public.valores_parametro drop constraint valores_parametro_obra_con_nivel;
alter table public.valores_parametro drop constraint valores_parametro_sin_punto;

-- El nivel instalación no lleva municipalidad.
alter table public.valores_parametro alter column municipalidad_id drop not null;

-- El rango que ese nivel deja a los de abajo (FR-009).
alter table public.valores_parametro
  add column rango_min numeric,
  add column rango_max numeric;

alter table public.valores_parametro
  add constraint valores_parametro_nivel_check
    check (nivel in ('instalacion', 'municipalidad', 'obra', 'punto')),
  -- Forma por nivel: el punto lleva `punto_id` y `obra_id` nulo, así no choca con el
  -- `unique (nivel, obra_id, clave)` de 005.
  add constraint valores_parametro_forma_nivel check (
    (nivel = 'instalacion' and municipalidad_id is null and obra_id is null and punto_id is null)
    or (nivel = 'municipalidad' and municipalidad_id is not null and obra_id is null and punto_id is null)
    or (nivel = 'obra' and municipalidad_id is not null and obra_id is not null and punto_id is null)
    or (nivel = 'punto' and municipalidad_id is not null and obra_id is null and punto_id is not null)
  ),
  add constraint valores_parametro_rango_par check (
    (rango_min is null) = (rango_max is null) and (rango_min is null or rango_min <= rango_max)
  ),
  add constraint valores_parametro_clave_fkey
    foreign key (clave) references public.parametros_defecto (clave);

-- Se mantiene `unique (nivel, obra_id, clave)` (005). Para los demás niveles, índices parciales.
create unique index valores_parametro_instalacion_uq
  on public.valores_parametro (clave) where nivel = 'instalacion';
create unique index valores_parametro_municipalidad_uq
  on public.valores_parametro (municipalidad_id, clave) where nivel = 'municipalidad';
create unique index valores_parametro_punto_uq
  on public.valores_parametro (punto_id, clave) where nivel = 'punto';

-- ---------------------------------------------------------------------------------------------
-- Resolver el valor vigente (D-139): del código hacia abajo, ajustando al rango que llega
--
-- `parametro_resolver` resuelve los niveles de arriba de `p_nivel` y, si `p_incluir`, también ese
-- nivel. Devuelve el valor vigente, el nivel que lo fijó, el rango que llega a `p_nivel`, si el
-- valor de ese nivel se ajustó y el valor propio de `p_nivel`. Un nivel que no puede fijar el
-- parámetro, un parámetro solo código, un texto no permitido o un valor de otro tipo se ignoran.
-- Las mismas reglas están en packages/domain/src/configuracion/resolver.ts, y los dos se prueban
-- con contracts/vectores-herencia.json.

create function public.parametro_resolver(
  p_clave text,
  p_nivel text,
  p_incluir boolean,
  p_municipalidad uuid default null,
  p_obra uuid default null,
  p_punto uuid default null
) returns table (
  vigente jsonb,
  origen text,
  rango_min numeric,
  rango_max numeric,
  valor_propio jsonb,
  ajustado boolean
)
  language plpgsql
  stable
  set search_path = ''
as $$
declare
  niveles constant text[] := array['pais', 'instalacion', 'municipalidad', 'obra', 'punto'];
  d record;
  v_muni uuid := p_municipalidad;
  v_obra uuid := p_obra;
  v_pais text;
  v_tope integer;
  v_permitido integer;
  v_texto boolean;
  i integer;
  v_hay boolean;
  v_valor jsonb;
  v_rmin numeric;
  v_rmax numeric;
  v_num numeric;
  v_n numeric;
  v_adj numeric;
  v_lo numeric;
  v_hi numeric;
  v_snap_lo numeric;
  v_snap_hi numeric;
  v_vigente jsonb;
  v_origen text := 'codigo';
  v_ajustado boolean := false;
  v_propio jsonb;
begin
  select * into d from public.parametros_defecto x where x.clave = p_clave;
  if not found then
    return;
  end if;

  if p_nivel = 'codigo' then
    v_tope := 0;
  else
    v_tope := array_position(niveles, p_nivel);
    if v_tope is null then
      raise exception 'nivel desconocido: %', p_nivel using errcode = 'invalid_parameter_value';
    end if;
  end if;

  -- El ámbito se deduce hacia arriba: punto → obra → municipalidad → país.
  if v_obra is null and p_punto is not null then
    select pf.obra_id into v_obra from public.puntos_foto pf where pf.id = p_punto;
  end if;
  if v_muni is null and v_obra is not null then
    select ob.municipalidad_id into v_muni from public.obras ob where ob.id = v_obra;
  end if;
  if v_muni is not null then
    select m.pais into v_pais from public.municipalidades m where m.id = v_muni;
  end if;
  if v_pais is null then
    -- Sin municipalidad, el país es el de la instalación: el único que tiene perfil.
    select pp.codigo into v_pais from public.paises pp
     where (select count(*) from public.paises) = 1;
  end if;

  v_permitido := case d.cambia_desde
    when 'pais' then 1
    when 'instalacion' then 2
    when 'municipalidad' then 3
    when 'obra' then 5  -- el nivel obra admite también el punto
    else 0
  end;
  v_texto := d.tipo = 'texto';
  v_vigente := d.valor;
  if not v_texto then
    v_num := (d.valor #>> '{}')::numeric;
    v_lo := d.minimo;
    v_hi := d.maximo;
  end if;
  v_snap_lo := v_lo;
  v_snap_hi := v_hi;

  for i in 1..v_tope loop
    if i = v_tope then
      v_snap_lo := v_lo;
      v_snap_hi := v_hi;
      if not p_incluir then
        exit;
      end if;
    end if;

    v_hay := false;
    v_valor := null;
    v_rmin := null;
    v_rmax := null;
    if i = 1 then
      if v_pais is not null then
        select vp.valor, vp.rango_min, vp.rango_max into v_valor, v_rmin, v_rmax
          from public.valores_pais vp where vp.pais = v_pais and vp.clave = p_clave;
        v_hay := found;
      end if;
    elsif i = 2 then
      select vv.valor, vv.rango_min, vv.rango_max into v_valor, v_rmin, v_rmax
        from public.valores_parametro vv where vv.nivel = 'instalacion' and vv.clave = p_clave;
      v_hay := found;
    elsif i = 3 then
      if v_muni is not null then
        select vv.valor, vv.rango_min, vv.rango_max into v_valor, v_rmin, v_rmax
          from public.valores_parametro vv
         where vv.nivel = 'municipalidad' and vv.municipalidad_id = v_muni and vv.clave = p_clave;
        v_hay := found;
      end if;
    elsif i = 4 then
      if v_obra is not null then
        select vv.valor, vv.rango_min, vv.rango_max into v_valor, v_rmin, v_rmax
          from public.valores_parametro vv
         where vv.nivel = 'obra' and vv.obra_id = v_obra and vv.clave = p_clave;
        v_hay := found;
      end if;
    else
      if p_punto is not null then
        select vv.valor, vv.rango_min, vv.rango_max into v_valor, v_rmin, v_rmax
          from public.valores_parametro vv
         where vv.nivel = 'punto' and vv.punto_id = p_punto and vv.clave = p_clave;
        v_hay := found;
      end if;
    end if;

    if i = v_tope then
      v_propio := v_valor;
    end if;

    if v_hay and i <= v_permitido then
      if v_texto then
        if jsonb_typeof(v_valor) = 'string' and d.permitidos ? (v_valor #>> '{}') then
          v_vigente := v_valor;
          v_origen := niveles[i];
          v_ajustado := false;
        end if;
      elsif jsonb_typeof(v_valor) = 'number' then
        v_n := (v_valor #>> '{}')::numeric;
        if d.tipo = 'decimal' or v_n = trunc(v_n) then
          -- Al rango que llega y, si protege la privacidad, al valor vigente de arriba.
          v_adj := greatest(v_lo, least(v_hi, v_n));
          if d.privacidad = 'solo_bajar' then
            v_adj := least(v_adj, v_num);
          elsif d.privacidad = 'solo_subir' then
            v_adj := greatest(v_adj, v_num);
          end if;
          v_ajustado := v_adj <> v_n;
          v_origen := niveles[i];
          v_num := v_adj;
          v_lo := greatest(v_lo, coalesce(v_rmin, v_lo));
          v_hi := least(v_hi, coalesce(v_rmax, v_hi));
        end if;
      end if;
    end if;
  end loop;

  if not v_texto and v_origen <> 'codigo' then
    v_vigente := case
      when d.tipo = 'entero' then to_jsonb(trunc(v_num)::bigint)
      else to_jsonb(v_num)
    end;
  end if;

  return query select v_vigente, v_origen, v_snap_lo, v_snap_hi, v_propio, v_ajustado;
end;
$$;

create function public.parametro_resuelto(
  p_clave text,
  p_nivel text,
  p_municipalidad uuid default null,
  p_obra uuid default null,
  p_punto uuid default null
) returns table (
  vigente jsonb,
  origen text,
  rango_min numeric,
  rango_max numeric,
  valor_propio jsonb,
  ajustado boolean
)
  language sql
  stable
  set search_path = ''
as $$
  select r.vigente, r.origen, r.rango_min, r.rango_max, r.valor_propio, r.ajustado
    from public.parametro_resolver(p_clave, p_nivel, true, p_municipalidad, p_obra, p_punto) r
$$;

-- Misma firma que desde 001: ahora con la herencia completa y el ajuste (D-139).
create or replace function public.parametro_vigente(
  p_clave text,
  p_municipalidad uuid default null,
  p_obra uuid default null,
  p_punto uuid default null
) returns jsonb
  language sql
  stable
  set search_path = ''
as $$
  select r.vigente
    from public.parametro_resolver(p_clave, 'punto', true, p_municipalidad, p_obra, p_punto) r
$$;

-- El catálogo entero de un nivel en un solo pedido, para la pantalla de configuración.
create function public.parametros_resueltos(
  p_nivel text,
  p_municipalidad uuid default null,
  p_obra uuid default null,
  p_punto uuid default null
) returns table (
  clave text,
  vigente jsonb,
  origen text,
  rango_min numeric,
  rango_max numeric,
  valor_propio jsonb,
  ajustado boolean
)
  language sql
  stable
  set search_path = ''
as $$
  select d.clave, r.vigente, r.origen, r.rango_min, r.rango_max, r.valor_propio, r.ajustado
    from public.parametros_defecto d
   cross join lateral public.parametro_resuelto(d.clave, p_nivel, p_municipalidad, p_obra, p_punto) r
   order by d.clave
$$;

revoke all on function public.parametro_resolver(text, text, boolean, uuid, uuid, uuid) from public;
revoke all on function public.parametro_resuelto(text, text, uuid, uuid, uuid) from public;
revoke all on function public.parametros_resueltos(text, uuid, uuid, uuid) from public;
grant execute on function public.parametro_resolver(text, text, boolean, uuid, uuid, uuid)
  to anon, authenticated, service_role;
grant execute on function public.parametro_resuelto(text, text, uuid, uuid, uuid)
  to anon, authenticated, service_role;
grant execute on function public.parametro_vigente(text, uuid, uuid, uuid)
  to anon, authenticated, service_role;
grant execute on function public.parametros_resueltos(text, uuid, uuid, uuid)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Validar cada escritura contra el nivel de arriba (D-140)
--
-- Los mensajes llevan un prefijo estable que traduce el adaptador: `clave_desconocida`,
-- `solo_codigo`, `nivel_no_autorizado`, `ambito_incoherente`, `tipo`, `valor_no_permitido`,
-- `fuera_de_rango`, `menos_privado` y `maximo_bajo_activos` (005: el texto «menor que los puntos
-- activos» sigue dentro del mensaje, porque `cambiarMaximoPuntos` lo reconoce).

create or replace function public.validar_valor_parametro() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare
  d record;
  arriba record;
  v_nivel integer;
  v_permitido integer;
  v_obra uuid;
  v_muni uuid;
  v_numero numeric;
  v_vigente numeric;
  v_activos integer;
begin
  select * into d from public.parametros_defecto x where x.clave = new.clave;
  if not found then
    raise exception 'clave_desconocida: %', new.clave using errcode = 'check_violation';
  end if;
  if d.cambia_desde = 'solo_codigo' then
    raise exception 'solo_codigo: % solo se cambia por pull request', new.clave
      using errcode = 'check_violation';
  end if;

  v_nivel := case new.nivel
    when 'instalacion' then 2 when 'municipalidad' then 3 when 'obra' then 4 else 5 end;
  v_permitido := case d.cambia_desde
    when 'pais' then 1 when 'instalacion' then 2 when 'municipalidad' then 3 else 5 end;
  if v_nivel > v_permitido then
    raise exception 'nivel_no_autorizado: % no se cambia desde el nivel %', new.clave, new.nivel
      using errcode = 'check_violation';
  end if;

  -- El ámbito debe ser el real: la obra y el punto pertenecen a la municipalidad de la fila.
  if new.nivel = 'obra' then
    v_obra := new.obra_id;
    select o.municipalidad_id into v_muni from public.obras o where o.id = new.obra_id;
    if v_muni is distinct from new.municipalidad_id then
      raise exception 'ambito_incoherente: la obra no es de la municipalidad'
        using errcode = 'check_violation';
    end if;
  elsif new.nivel = 'punto' then
    select p.obra_id, o.municipalidad_id into v_obra, v_muni
      from public.puntos_foto p join public.obras o on o.id = p.obra_id
     where p.id = new.punto_id;
    if v_muni is distinct from new.municipalidad_id then
      raise exception 'ambito_incoherente: el punto no es de la municipalidad'
        using errcode = 'check_violation';
    end if;
  end if;

  select * into arriba
    from public.parametro_resolver(new.clave, new.nivel, false, new.municipalidad_id, v_obra, new.punto_id);

  if d.tipo = 'texto' then
    if jsonb_typeof(new.valor) <> 'string' or not (d.permitidos ? (new.valor #>> '{}')) then
      raise exception 'valor_no_permitido: % admite solo %', new.clave, d.permitidos
        using errcode = 'check_violation';
    end if;
    if new.rango_min is not null or new.rango_max is not null then
      raise exception 'fuera_de_rango: un texto no lleva rango' using errcode = 'check_violation';
    end if;
    return new;
  end if;

  if jsonb_typeof(new.valor) <> 'number' then
    raise exception 'tipo: % es numérico', new.clave using errcode = 'check_violation';
  end if;
  v_numero := (new.valor #>> '{}')::numeric;
  if d.tipo = 'entero' and v_numero <> trunc(v_numero) then
    raise exception 'tipo: % es un entero', new.clave using errcode = 'check_violation';
  end if;
  if v_numero < d.minimo or v_numero > d.maximo
     or v_numero < arriba.rango_min or v_numero > arriba.rango_max then
    raise exception 'fuera_de_rango: % va de % a %', new.clave, arriba.rango_min, arriba.rango_max
      using errcode = 'check_violation';
  end if;

  v_vigente := (arriba.vigente #>> '{}')::numeric;
  if (d.privacidad = 'solo_bajar' and v_numero > v_vigente)
     or (d.privacidad = 'solo_subir' and v_numero < v_vigente) then
    raise exception 'menos_privado: % solo puede ir hacia más privacidad que %', new.clave, v_vigente
      using errcode = 'check_violation';
  end if;

  -- El rango propio contiene el valor y cabe dentro del que llega.
  if new.rango_min is not null then
    if new.rango_min > v_numero or new.rango_max < v_numero
       or new.rango_min < arriba.rango_min or new.rango_max > arriba.rango_max then
      raise exception 'fuera_de_rango: el rango % a % de % no cabe en % a % ni contiene el valor',
        new.rango_min, new.rango_max, new.clave, arriba.rango_min, arriba.rango_max
        using errcode = 'check_violation';
    end if;
  end if;

  -- 005 (FR-026): el máximo de una obra no baja de sus puntos activos.
  if new.nivel = 'obra' and new.clave = 'obra.puntos_max_activos' then
    select count(*) into v_activos
      from public.puntos_foto p where p.obra_id = new.obra_id and p.estado = 'activo';
    if v_numero < v_activos then
      raise exception 'maximo_bajo_activos: el máximo no puede ser menor que los puntos activos (%)',
        v_activos using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

drop trigger valores_parametro_validar on public.valores_parametro;
create trigger valores_parametro_validar
  before insert or update of valor, nivel, clave, municipalidad_id, obra_id, punto_id, rango_min, rango_max
  on public.valores_parametro
  for each row execute function public.validar_valor_parametro();

-- ---------------------------------------------------------------------------------------------
-- RLS y permisos por columna (D-138, FR-013, FR-014)

drop policy "valores_parametro_select_anon" on public.valores_parametro;
drop policy "valores_parametro_select_authenticated" on public.valores_parametro;
drop policy "valores_parametro_insert_authenticated" on public.valores_parametro;
drop policy "valores_parametro_update_authenticated" on public.valores_parametro;
drop policy "valores_parametro_delete_authenticated" on public.valores_parametro;

-- `anon` lee las filas, pero solo las columnas de valor. Tiene que poder leerlas, porque
-- `parametro_vigente` es SECURITY INVOKER y la llaman vistas públicas como `v_resultado_*`: sin el
-- valor municipal, la página pública usaría el defecto aunque la municipalidad haya subido el
-- mínimo (principio V). `cambiado_por` y `cambiado_en` no se conceden.
create policy "valores_parametro_select_anon" on public.valores_parametro for select
  to anon using (true);

-- Instalación y la municipalidad propia (cualquier rol), o todo si es operador.
create policy "valores_parametro_select_authenticated" on public.valores_parametro for select
  to authenticated using (
    nivel = 'instalacion'
    or (select public.es_operador())
    or exists (
      select 1
        from public.roles_funcionario r
       where r.municipalidad_id = valores_parametro.municipalidad_id
         and r.funcionario_id = (select auth.uid())
    )
  );

-- Quién puede escribir cada nivel: el operador, la instalación; administración de la
-- municipalidad, los niveles municipalidad, obra y punto, comprobados contra la obra o el punto
-- reales.
create policy "valores_parametro_insert_authenticated" on public.valores_parametro for insert
  to authenticated with check (
    cambiado_por = (select auth.uid())
    and (
      (nivel = 'instalacion' and (select public.es_operador()))
      or (nivel = 'municipalidad' and exists (
        select 1 from public.roles_funcionario r
         where r.municipalidad_id = valores_parametro.municipalidad_id
           and r.funcionario_id = (select auth.uid())
           and r.rol = 'administracion'
      ))
      or (nivel = 'obra' and exists (
        select 1
          from public.obras o
          join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
         where o.id = valores_parametro.obra_id
           and o.municipalidad_id = valores_parametro.municipalidad_id
           and r.funcionario_id = (select auth.uid())
           and r.rol = 'administracion'
      ))
      or (nivel = 'punto' and exists (
        select 1
          from public.puntos_foto p
          join public.obras o on o.id = p.obra_id
          join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
         where p.id = valores_parametro.punto_id
           and o.municipalidad_id = valores_parametro.municipalidad_id
           and r.funcionario_id = (select auth.uid())
           and r.rol = 'administracion'
      ))
    )
  );

create policy "valores_parametro_update_authenticated" on public.valores_parametro for update
  to authenticated using (
    (nivel = 'instalacion' and (select public.es_operador()))
    or (nivel = 'municipalidad' and exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = valores_parametro.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    ))
    or (nivel = 'obra' and exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = valores_parametro.obra_id
         and o.municipalidad_id = valores_parametro.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    ))
    or (nivel = 'punto' and exists (
      select 1
        from public.puntos_foto p
        join public.obras o on o.id = p.obra_id
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where p.id = valores_parametro.punto_id
         and o.municipalidad_id = valores_parametro.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    ))
  )
  with check (
    cambiado_por = (select auth.uid())
    and (
      (nivel = 'instalacion' and (select public.es_operador()))
      or (nivel = 'municipalidad' and exists (
        select 1 from public.roles_funcionario r
         where r.municipalidad_id = valores_parametro.municipalidad_id
           and r.funcionario_id = (select auth.uid())
           and r.rol = 'administracion'
      ))
      or (nivel = 'obra' and exists (
        select 1
          from public.obras o
          join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
         where o.id = valores_parametro.obra_id
           and o.municipalidad_id = valores_parametro.municipalidad_id
           and r.funcionario_id = (select auth.uid())
           and r.rol = 'administracion'
      ))
      or (nivel = 'punto' and exists (
        select 1
          from public.puntos_foto p
          join public.obras o on o.id = p.obra_id
          join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
         where p.id = valores_parametro.punto_id
           and o.municipalidad_id = valores_parametro.municipalidad_id
           and r.funcionario_id = (select auth.uid())
           and r.rol = 'administracion'
      ))
    )
  );

-- Volver al valor heredado: las mismas reglas que escribir.
create policy "valores_parametro_delete_authenticated" on public.valores_parametro for delete
  to authenticated using (
    (nivel = 'instalacion' and (select public.es_operador()))
    or (nivel = 'municipalidad' and exists (
      select 1 from public.roles_funcionario r
       where r.municipalidad_id = valores_parametro.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    ))
    or (nivel = 'obra' and exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = valores_parametro.obra_id
         and o.municipalidad_id = valores_parametro.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    ))
    or (nivel = 'punto' and exists (
      select 1
        from public.puntos_foto p
        join public.obras o on o.id = p.obra_id
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where p.id = valores_parametro.punto_id
         and o.municipalidad_id = valores_parametro.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    ))
  );

revoke select on public.valores_parametro from anon;
grant select (id, nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max)
  on public.valores_parametro to anon;
grant delete on public.valores_parametro to authenticated;
-- Update por columna. El `upsert` de 005 (`resolution=merge-duplicates`) manda también las columnas
-- de la clave en el `do update set`, y con los permisos de 005 daba 42501 (hallazgo de V-3). La
-- política `with check` sigue protegiendo a qué municipalidad pertenece la fila.
grant update (rango_min, rango_max, nivel, municipalidad_id, obra_id, punto_id, clave)
  on public.valores_parametro to authenticated;

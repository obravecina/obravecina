-- 008 T020 (migración 4 de 9; research.md D-113 revisada, D-122): cargar o actualizar una obra por
-- su CUI desde la API (`anon` con el contexto de una clave) o desde el panel (CSV, `authenticated`
-- con rol de administración). Donde la spec dice `obravecina_api` se lee `anon`: sus políticas
-- exigen `auth.uid() is null` (separa el tráfico de claves del de Cognito) y
-- `api_municipalidad() is not null` en INSERT y UPDATE; DELETE queda negado. Todo aditivo y sin
-- privilegios elevados: las funciones son SECURITY INVOKER y corren con los permisos de quien llama.

alter table public.obras
  add column version bigint not null default 1,
  add column hash_contenido bytea,
  add column ultima_carga_en timestamptz,
  add column origen_carga text check (origen_carga in ('api', 'csv', 'panel', 'semilla'));

-- ---------------------------------------------------------------------------------------------
-- obras: lectura (pública + la propia de la clave o de la funcionaria), escritura por rol.
-- ---------------------------------------------------------------------------------------------

drop policy "obras_select_anon" on public.obras;
create policy "obras_select_anon" on public.obras for select
  to anon using (
    estado in ('activa', 'terminada')
    or (
      (select auth.uid()) is null
      and (select public.api_municipalidad()) is not null
      and municipalidad_id = (select public.api_municipalidad())
    )
  );

drop policy "obras_select_authenticated" on public.obras;
create policy "obras_select_authenticated" on public.obras for select
  to authenticated using (
    estado in ('activa', 'terminada')
    or exists (
      select 1
        from public.roles_funcionario r
       where r.municipalidad_id = obras.municipalidad_id
         and r.funcionario_id = (select auth.uid())
    )
  );

create policy "obras_insert_anon" on public.obras for insert
  to anon with check (
    (select auth.uid()) is null
    and (select public.api_municipalidad()) is not null
    and municipalidad_id = (select public.api_municipalidad())
  );
create policy "obras_update_anon" on public.obras for update
  to anon using (
    (select auth.uid()) is null
    and (select public.api_municipalidad()) is not null
    and municipalidad_id = (select public.api_municipalidad())
  )
  with check (
    (select auth.uid()) is null
    and (select public.api_municipalidad()) is not null
    and municipalidad_id = (select public.api_municipalidad())
  );
create policy "obras_delete_anon" on public.obras for delete
  to anon using ((select auth.uid()) is not null and false);

create policy "obras_insert_authenticated" on public.obras for insert
  to authenticated with check (
    exists (
      select 1
        from public.roles_funcionario r
       where r.municipalidad_id = obras.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "obras_update_authenticated" on public.obras for update
  to authenticated using (
    exists (
      select 1
        from public.roles_funcionario r
       where r.municipalidad_id = obras.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  )
  with check (
    exists (
      select 1
        from public.roles_funcionario r
       where r.municipalidad_id = obras.municipalidad_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "obras_delete_authenticated" on public.obras for delete
  to authenticated using ((select auth.uid()) is not null and false);

-- Sin `update` de `municipalidad_id` ni de `cui`: la municipalidad de una obra no cambia nunca.
grant insert (
  id, municipalidad_id, cui, nombre, area, estado, version, hash_contenido, ultima_carga_en,
  origen_carga
) on public.obras to anon, authenticated;
grant update (nombre, area, estado, version, hash_contenido, ultima_carga_en, origen_carga)
  on public.obras to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- fichas_obra: la ficha de la obra de la clave (anon) o de su municipalidad (administración).
-- ---------------------------------------------------------------------------------------------

drop policy "fichas_obra_select_anon" on public.fichas_obra;
drop policy "fichas_obra_insert_anon" on public.fichas_obra;
drop policy "fichas_obra_update_anon" on public.fichas_obra;

create policy "fichas_obra_select_anon" on public.fichas_obra for select to anon
  using (
    (select auth.uid()) is null
    and (select public.api_municipalidad()) is not null
    and exists (
      select 1 from public.obras o
       where o.id = fichas_obra.obra_id
         and o.municipalidad_id = (select public.api_municipalidad())
    )
  );
create policy "fichas_obra_insert_anon" on public.fichas_obra for insert to anon
  with check (
    (select auth.uid()) is null
    and (select public.api_municipalidad()) is not null
    and exists (
      select 1 from public.obras o
       where o.id = fichas_obra.obra_id
         and o.municipalidad_id = (select public.api_municipalidad())
    )
  );
create policy "fichas_obra_update_anon" on public.fichas_obra for update to anon
  using (
    (select auth.uid()) is null
    and (select public.api_municipalidad()) is not null
    and exists (
      select 1 from public.obras o
       where o.id = fichas_obra.obra_id
         and o.municipalidad_id = (select public.api_municipalidad())
    )
  )
  with check (
    (select auth.uid()) is null
    and (select public.api_municipalidad()) is not null
    and exists (
      select 1 from public.obras o
       where o.id = fichas_obra.obra_id
         and o.municipalidad_id = (select public.api_municipalidad())
    )
  );

drop policy "fichas_obra_insert_authenticated" on public.fichas_obra;
drop policy "fichas_obra_update_authenticated" on public.fichas_obra;
create policy "fichas_obra_insert_authenticated" on public.fichas_obra for insert to authenticated
  with check (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = fichas_obra.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
create policy "fichas_obra_update_authenticated" on public.fichas_obra for update to authenticated
  using (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = fichas_obra.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  )
  with check (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = fichas_obra.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );

grant select (
  obra_id, que_se_construye, ejecutor, monto, moneda, plazo_inicio, plazo_fin, avance_pct, fuente,
  datos_al
) on public.fichas_obra to anon;
grant insert (
  obra_id, que_se_construye, ejecutor, monto, moneda, plazo_inicio, plazo_fin, avance_pct, fuente,
  datos_al
) on public.fichas_obra to anon, authenticated;
grant update (
  que_se_construye, ejecutor, monto, moneda, plazo_inicio, plazo_fin, avance_pct, fuente, datos_al
) on public.fichas_obra to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Efectos de un cambio con permisos de quien llama (solo funciones SECURITY INVOKER):
--   · la instantánea pública (007) queda `sucia`;
--   · si cambia el área, el disparador `obras_area_cambia` (005) marca `area_revisar` en las
--     propuestas en revisión, así que quien cambia el área necesita ese permiso mínimo.
-- ---------------------------------------------------------------------------------------------

-- instantaneas_publicas: anon (clave) y administración la ven y la marcan sucia, nada más.
drop policy "instantaneas_publicas_select_anon" on public.instantaneas_publicas;
create policy "instantaneas_publicas_select_anon" on public.instantaneas_publicas
  for select to anon
  using (
    exists (
      select 1 from public.obras o
       where o.id = instantaneas_publicas.obra_id
         and (
           o.estado in ('activa', 'terminada')
           or (
             (select auth.uid()) is null
             and (select public.api_municipalidad()) is not null
             and o.municipalidad_id = (select public.api_municipalidad())
           )
         )
    )
  );
drop policy "instantaneas_publicas_update_anon" on public.instantaneas_publicas;
create policy "instantaneas_publicas_update_anon" on public.instantaneas_publicas
  for update to anon
  using (
    (select auth.uid()) is null
    and (select public.api_municipalidad()) is not null
    and exists (
      select 1 from public.obras o
       where o.id = instantaneas_publicas.obra_id
         and o.municipalidad_id = (select public.api_municipalidad())
    )
  )
  with check (
    (select auth.uid()) is null
    and (select public.api_municipalidad()) is not null
    and exists (
      select 1 from public.obras o
       where o.id = instantaneas_publicas.obra_id
         and o.municipalidad_id = (select public.api_municipalidad())
    )
  );

drop policy "instantaneas_publicas_select_authenticated" on public.instantaneas_publicas;
create policy "instantaneas_publicas_select_authenticated" on public.instantaneas_publicas
  for select to authenticated
  using (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = instantaneas_publicas.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );
drop policy "instantaneas_publicas_update_authenticated" on public.instantaneas_publicas;
create policy "instantaneas_publicas_update_authenticated" on public.instantaneas_publicas
  for update to authenticated
  using (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = instantaneas_publicas.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  )
  with check (
    exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = instantaneas_publicas.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol = 'administracion'
    )
  );

-- Quien marca sucia (la clave de la API o administración) no puede leer `sucia_desde`, así que no
-- puede conservar la hora más antigua: lo hace este disparador (la regeneración máxima de 007 se
-- mide desde la primera marca, no desde la última).
create function public.conservar_sucia_desde() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if old.sucia and new.sucia then
    new.sucia_desde := old.sucia_desde;
  end if;
  return new;
end;
$$;

create trigger instantaneas_publicas_conserva_sucia_desde
  before update on public.instantaneas_publicas
  for each row execute function public.conservar_sucia_desde();

grant select (obra_id, sucia) on public.instantaneas_publicas to authenticated;
grant update (sucia, sucia_desde) on public.instantaneas_publicas to anon, authenticated;

-- propuestas_punto: solo la marca `area_revisar` de las propuestas en revisión de la obra.
drop policy "propuestas_select_anon" on public.propuestas_punto;
create policy "propuestas_select_anon" on public.propuestas_punto for select
  to anon using (
    (select auth.uid()) is null
    and (select public.api_municipalidad()) is not null
    and exists (
      select 1 from public.obras o
       where o.id = propuestas_punto.obra_id
         and o.municipalidad_id = (select public.api_municipalidad())
    )
  );
drop policy "propuestas_update_anon" on public.propuestas_punto;
create policy "propuestas_update_anon" on public.propuestas_punto for update
  to anon using (
    (select auth.uid()) is null
    and (select public.api_municipalidad()) is not null
    and estado = 'en_revision'
    and exists (
      select 1 from public.obras o
       where o.id = propuestas_punto.obra_id
         and o.municipalidad_id = (select public.api_municipalidad())
    )
  )
  with check (
    (select auth.uid()) is null
    and estado = 'en_revision'
    and area_revisar
  );
grant select (obra_id, estado) on public.propuestas_punto to anon;
grant update (area_revisar) on public.propuestas_punto to anon, authenticated;

-- Moderación y administración deciden (D-64, igual que antes); administración, además, puede dejar
-- la marca `area_revisar` en una propuesta en revisión cuando carga el área de una obra.
drop policy "propuestas_update_authenticated" on public.propuestas_punto;
create policy "propuestas_update_authenticated" on public.propuestas_punto for update
  to authenticated using (
    estado = 'en_revision'
    and exists (
      select 1
        from public.obras o
        join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
       where o.id = propuestas_punto.obra_id
         and r.funcionario_id = (select auth.uid())
         and r.rol in ('moderacion', 'administracion')
    )
  )
  with check (
    (
      estado in ('aprobada', 'ajustada', 'fusionada', 'rechazada')
      and decidida_por = (select auth.uid())
      and decidida_en is not null
      and exists (
        select 1
          from public.obras o
          join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
         where o.id = propuestas_punto.obra_id
           and r.funcionario_id = (select auth.uid())
           and r.rol in ('moderacion', 'administracion')
      )
    )
    or (
      estado = 'en_revision'
      and area_revisar
      and exists (
        select 1
          from public.obras o
          join public.roles_funcionario r on r.municipalidad_id = o.municipalidad_id
         where o.id = propuestas_punto.obra_id
           and r.funcionario_id = (select auth.uid())
           and r.rol = 'administracion'
      )
    )
  );

-- ---------------------------------------------------------------------------------------------
-- Funciones (security invoker, search_path vacío).
-- ---------------------------------------------------------------------------------------------

-- p_datos (ya validado por el dominio, D-122): nombre, descripcion, ejecutor, monto{valor,moneda},
-- plazo{inicio,fin}, avance_pct, area (GeoJSON o null), estado y, solo para el panel,
-- municipalidad_id. Devuelve {resultado, version?}: creada, actualizada, sin_cambios,
-- version_distinta, ajena o sin_permiso (sin contexto de clave válido). Con `auth.uid()` nulo
-- escribe como la clave (API); con uid, como la funcionaria (CSV).
create function public.guardar_obra(p_cui text, p_datos jsonb, p_version_esperada bigint)
  returns jsonb
  language plpgsql
  security invoker
  set search_path = ''
as $$
declare
  v_api boolean := (select auth.uid()) is null;
  v_muni uuid;
  v_hash bytea := sha256(convert_to((p_datos - 'municipalidad_id')::text, 'UTF8'));
  v_origen text := case when (select auth.uid()) is null then 'api' else 'csv' end;
  v_fuente text := case when (select auth.uid()) is null then 'API' else 'CSV' end;
  v_obra_id uuid;
  v_obra_muni uuid;
  v_version bigint;
  v_hash_actual bytea;
  v_area jsonb := nullif(p_datos -> 'area', 'null'::jsonb);
  v_estado text := coalesce(p_datos ->> 'estado', 'activa');
begin
  if v_api then
    v_muni := public.api_municipalidad();
  else
    v_muni := nullif(p_datos ->> 'municipalidad_id', '')::uuid;
  end if;
  if v_muni is null then
    return jsonb_build_object('resultado', 'sin_permiso');
  end if;

  select o.id, o.municipalidad_id, o.version, o.hash_contenido
    into v_obra_id, v_obra_muni, v_version, v_hash_actual
    from public.obras o
   where o.cui = p_cui;

  if v_obra_id is not null and v_obra_muni is distinct from v_muni then
    return jsonb_build_object('resultado', 'ajena');
  end if;

  if v_obra_id is null then
    if p_version_esperada is not null then
      return jsonb_build_object('resultado', 'version_distinta');
    end if;
    begin
      insert into public.obras
        (municipalidad_id, cui, nombre, area, estado, hash_contenido, ultima_carga_en, origen_carga)
      values
        (v_muni, p_cui, p_datos ->> 'nombre', v_area, v_estado, v_hash, now(), v_origen)
      returning id into v_obra_id;
    exception when unique_violation then
      -- Un CUI de otra municipalidad que esta persona no ve: no se revela que existe.
      return jsonb_build_object('resultado', 'ajena');
    end;
    v_version := 1;
    insert into public.fichas_obra
      (obra_id, que_se_construye, ejecutor, monto, moneda, plazo_inicio, plazo_fin, avance_pct,
       fuente, datos_al)
    values
      (v_obra_id, p_datos ->> 'descripcion', p_datos ->> 'ejecutor',
       (p_datos #>> '{monto,valor}')::numeric, p_datos #>> '{monto,moneda}',
       (p_datos #>> '{plazo,inicio}')::date, (p_datos #>> '{plazo,fin}')::date,
       (p_datos ->> 'avance_pct')::numeric, v_fuente, now());
    return jsonb_build_object('resultado', 'creada', 'version', v_version);
  end if;

  if p_version_esperada is not null and p_version_esperada is distinct from v_version then
    return jsonb_build_object('resultado', 'version_distinta', 'version', v_version);
  end if;
  if v_hash_actual is not null and v_hash_actual = v_hash then
    return jsonb_build_object('resultado', 'sin_cambios', 'version', v_version);
  end if;

  v_version := v_version + 1;
  update public.obras
     set nombre = p_datos ->> 'nombre',
         area = v_area,
         estado = v_estado,
         version = v_version,
         hash_contenido = v_hash,
         ultima_carga_en = now(),
         origen_carga = v_origen
   where id = v_obra_id;

  insert into public.fichas_obra
    (obra_id, que_se_construye, ejecutor, monto, moneda, plazo_inicio, plazo_fin, avance_pct,
     fuente, datos_al)
  values
    (v_obra_id, p_datos ->> 'descripcion', p_datos ->> 'ejecutor',
     (p_datos #>> '{monto,valor}')::numeric, p_datos #>> '{monto,moneda}',
     (p_datos #>> '{plazo,inicio}')::date, (p_datos #>> '{plazo,fin}')::date,
     (p_datos ->> 'avance_pct')::numeric, v_fuente, now())
  on conflict (obra_id) do update set
    que_se_construye = excluded.que_se_construye,
    ejecutor = excluded.ejecutor,
    monto = excluded.monto,
    moneda = excluded.moneda,
    plazo_inicio = excluded.plazo_inicio,
    plazo_fin = excluded.plazo_fin,
    avance_pct = excluded.avance_pct,
    fuente = excluded.fuente,
    datos_al = excluded.datos_al;

  -- La instantánea pública (007) se regenera en la próxima lectura. El disparador de 005 marca las
  -- propuestas pendientes cuando cambió el área.
  update public.instantaneas_publicas
     set sucia = true,
         sucia_desde = now()
   where obra_id = v_obra_id;

  return jsonb_build_object('resultado', 'actualizada', 'version', v_version);
end;
$$;

-- Camino de la Data API (PostgREST): recibe la clave en claro, calcula su `sha256` en SQL y fija el
-- contexto de esta transacción antes de llamar a `guardar_obra` (D-113 revisada). Recibir la clave
-- y no su hash evita que quien lea el hash guardado pueda llamar a la función.
create function public.guardar_obra_api(
  p_clave text,
  p_municipalidad_id uuid,
  p_cui text,
  p_datos jsonb,
  p_version_esperada bigint
) returns jsonb
  language plpgsql
  security invoker
  set search_path = ''
as $$
begin
  perform set_config(
    'obravecina.clave_hash', encode(sha256(convert_to(p_clave, 'UTF8')), 'hex'), true);
  perform set_config('obravecina.municipalidad_id', p_municipalidad_id::text, true);
  return public.guardar_obra(p_cui, p_datos, p_version_esperada);
end;
$$;

-- CSV (D-125): cada fila es {cui, datos, version_esperada?}. Una fila que falla (restricción de la
-- base) no detiene a las demás: devuelve su resultado `error` con el código SQLSTATE.
create function public.guardar_obras_lote(p_filas jsonb) returns jsonb
  language plpgsql
  security invoker
  set search_path = ''
as $$
declare
  v_fila jsonb;
  v_n integer := 0;
  v_res jsonb;
  v_salida jsonb := '[]'::jsonb;
begin
  for v_fila in select * from jsonb_array_elements(p_filas) loop
    v_n := v_n + 1;
    begin
      v_res := public.guardar_obra(
        v_fila ->> 'cui', v_fila -> 'datos', (v_fila ->> 'version_esperada')::bigint);
    exception when others then
      v_res := jsonb_build_object('resultado', 'error', 'codigo', sqlstate);
    end;
    v_salida := v_salida || jsonb_build_array(
      jsonb_build_object('fila', v_n, 'cui', v_fila ->> 'cui') || v_res);
  end loop;
  return v_salida;
end;
$$;

revoke all on function public.guardar_obra(text, jsonb, bigint) from public;
revoke all on function public.guardar_obra_api(text, uuid, text, jsonb, bigint) from public;
revoke all on function public.guardar_obras_lote(jsonb) from public;
grant execute on function public.guardar_obra(text, jsonb, bigint)
  to anon, authenticated, service_role;
grant execute on function public.guardar_obra_api(text, uuid, text, jsonb, bigint)
  to anon, service_role;
grant execute on function public.guardar_obras_lote(jsonb) to authenticated, service_role;

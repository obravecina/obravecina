-- 009 T020: el operador no ve ni toca contenido de vecinos (FR-005, SC-003; D-130). Entra como
-- `authenticated`, sin filas en funcionarios ni roles_funcionario.
begin;
select * from no_plan();

insert into public.operadores (id, correo, nombre, estado, factor_confirmado_en)
  values ('op-iso', 'iso@demo.example', 'Operador aislado', 'activo', now());
insert into public.funcionarios (id, municipalidad_id, correo, nombre, estado)
  values ('adm-iso', 'd0000000-0000-4000-8000-000000000001', 'adm@demo.example', 'Administradora', 'activo');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol)
  values ('adm-iso', 'd0000000-0000-4000-8000-000000000001', 'administracion');
insert into public.auditoria_instalacion (accion, anonimizar_en) values ('operador.instalado', now());
insert into public.auditoria (municipalidad_id, persona_id, persona_nombre, accion, elemento_tipo, anonimizar_en)
values ('d0000000-0000-4000-8000-000000000001', 'op-iso', 'Operador aislado', 'configuracion.cambiada', 'configuracion', now()),
       ('d0000000-0000-4000-8000-000000000001', 'adm-iso', 'Administradora', 'foto.aprobada', 'foto', now());

-- Hay contenido de vecinos en la base (semillas de demostración y de propuestas).
select cmp_ok((select count(*)::int from public.casos), '>', 0, 'hay casos sembrados');
select cmp_ok((select count(*)::int from public.propuestas_punto), '>', 0, 'hay propuestas sembradas');
select cmp_ok((select count(*)::int from public.capturas), '>', 0, 'hay capturas sembradas');

create function pg_temp.sin_filas(tabla text) returns boolean language plpgsql as $$
declare n integer;
begin
  begin
    execute format('select count(*) from public.%I', tabla) into n;
  exception when insufficient_privilege then
    return true;
  end;
  return n = 0;
end $$;

create function pg_temp.escritura_bloqueada(sentencia text) returns boolean language plpgsql as $$
declare n integer;
begin
  begin
    execute sentencia;
    get diagnostics n = row_count;
  exception when others then
    return true;
  end;
  return n = 0;
end $$;

select set_config('request.jwt.claims', '{"sub":"op-iso","role":"authenticated"}', true);
set local role authenticated;
select is(public.es_operador(), true, 'el operador activo con factor lo es');

select ok(pg_temp.sin_filas(t), 'select sin filas en ' || t)
  from unnest(array['opiniones', 'huellas_opinion', 'grupos_sospechosos', 'capturas', 'casos',
    'borradores_caso', 'respuestas_caso', 'cupos_caso', 'propuestas_punto', 'cupos_propuesta',
    'cola_moderacion', 'v_panel_cola_fotos', 'v_panel_captura', 'v_panel_grupo']) as t;

select ok(pg_temp.escritura_bloqueada(format('delete from public.%I', t)), 'delete bloqueado en ' || t)
  from unnest(array['opiniones', 'capturas', 'casos', 'respuestas_caso', 'propuestas_punto', 'cupos_propuesta']) as t;
select ok(pg_temp.escritura_bloqueada('update public.casos set estado = estado'), 'update bloqueado en casos');
select ok(pg_temp.escritura_bloqueada('update public.capturas set estado = estado'), 'update bloqueado en capturas');
select ok(pg_temp.escritura_bloqueada('update public.opiniones set obra_id = obra_id'), 'update bloqueado en opiniones');
select ok(pg_temp.escritura_bloqueada($q$insert into public.cupos_propuesta (obra_id, id_anonimo_semana, semana) select obra_id, 'x', current_date from public.propuestas_punto limit 1$q$),
  'insert bloqueado en cupos_propuesta');

-- Lo que sí ve
select cmp_ok((select count(*)::int from public.municipalidades), '>', 0, 've las municipalidades');
select cmp_ok((select count(*)::int from public.auditoria_instalacion), '>=', 1, 've la auditoría de la instalación');
select is((select count(*)::int from public.auditoria), 1, 've solo sus propias entradas de auditoria');
select is((select persona_id from public.auditoria), 'op-iso', 'la entrada es la suya');
select is((select count(*)::int from public.v_operacion_administradoras where id = 'adm-iso'), 1,
  've las administradoras por v_operacion_administradoras');
select is((select count(*)::int from public.funcionarios), 1, 'solo funcionarios que son administradoras');
select cmp_ok((select count(*)::int from public.valores_parametro), '>', 0, 've valores_parametro');
reset role;

-- Guardia: ninguna política sobre contenido de vecinos menciona operadores
select is((select count(*)::int from pg_policies
            where schemaname = 'public'
              and tablename in ('opiniones', 'huellas_opinion', 'grupos_sospechosos', 'capturas', 'casos',
                'borradores_caso', 'respuestas_caso', 'cupos_caso', 'propuestas_punto', 'cupos_propuesta')
              and (coalesce(qual, '') ~* 'operador|es_operador'
                   or coalesce(with_check, '') ~* 'operador|es_operador')),
  0, 'guardia: ninguna política de contenido de vecinos menciona operadores ni es_operador');

select * from finish();
rollback;

begin;
select plan(7);
select is((select string_agg(attname, ',' order by attnum) from pg_attribute
  where attrelid='public.v_panel_casos'::regclass and attnum>0),
  'id,obra_id,municipalidad_id,obra_cui,obra_nombre,via,pregunta,idioma,marca,barrera,requiere_persona,estado,motivo_archivo,nota_interna,creado_en,ultima_actualizacion_en,ultima_respuesta_en,cerrado_en,borrar_en,vencido,prioridad,ultimo_borrador,ultima_respuesta,vence_en,tiene_ficha',
  'FR-011 conserva las 23 columnas y agrega dos al final');
select ok((select 'security_invoker=true'=any(reloptions) from pg_class
  where oid='public.v_panel_casos'::regclass),'FR-020 permisos del invocador');
select ok(not has_table_privilege('anon','public.v_panel_casos','SELECT'),'FR-020 sin lectura anónima');
select is_empty($$select 1 from pg_proc p where pronamespace='public'::regnamespace and prosecdef
  and not exists (select from pg_depend where classid='pg_proc'::regclass and objid=p.oid and deptype='e')$$,
  'FR-020 sin funciones privilegiadas');

insert into public.municipalidades(id,nombre) values ('00000000-0000-4000-8000-000000001601','Demo triage');
insert into public.obras(id,municipalidad_id,cui,nombre,estado) values
 ('00000000-0000-4000-8000-000000001602','00000000-0000-4000-8000-000000001601','DEMO-T16','Demo triage','activa');
insert into public.casos(obra_id,codigo_hash,via,pregunta,idioma,estado,requiere_persona,creado_en,motivo_archivo)
select '00000000-0000-4000-8000-000000001602',lpad(row_number() over ()::text,43,'T'),'consulta','Demo','es',
  e,e='atencion_personal',now()-d*interval '1 day'+s*interval '1 second',case when e='archivado' then 'otro' end
from unnest(array['abierto','en_revision','atencion_personal','respondido','cerrado','archivado']) e
cross join unnest(array[3,5]) d cross join generate_series(-1,1) s;

select ok((select count(*)=18 and bool_and(vence_en is null and not vencido)
  from public.v_panel_casos where obra_cui='DEMO-T16' and estado in ('respondido','cerrado','archivado')), 'FR-011 sin plazo en estados finales');
select ok((select count(*)=18 and bool_and(vence_en is not null and vence_en=creado_en+interval '3 days'
  and vencido=(vence_en<now()) and not tiene_ficha) from public.v_panel_casos
  where obra_cui='DEMO-T16' and estado in ('abierto','en_revision','atencion_personal')),
  'FR-011 SC-003 plazo por defecto antes, en y después del límite sin ficha');

insert into public.valores_parametro(nivel,municipalidad_id,clave,valor,cambiado_por)
values ('municipalidad','00000000-0000-4000-8000-000000001601','caso.respuesta_objetivo_dias','5','demo');
insert into public.fichas_obra(obra_id,que_se_construye,ejecutor,monto,plazo_inicio,plazo_fin,avance_pct,fuente,datos_al)
values ('00000000-0000-4000-8000-000000001602','Demo','Demo',1,current_date,current_date,0,'Demo',now());
select ok((select count(*)=18 and bool_and(vence_en is not null and vence_en=creado_en+interval '5 days'
  and vencido=(vence_en<now()) and tiene_ficha) from public.v_panel_casos
  where obra_cui='DEMO-T16' and estado in ('abierto','en_revision','atencion_personal')),
  'FR-011 SC-003 plazo municipal antes, en y después del límite con ficha');
select * from finish();
rollback;

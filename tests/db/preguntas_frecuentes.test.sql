-- 006 T066: preguntas frecuentes sin vínculo con el caso (FR-023, FR-024, SC-008; D-85, D-87).
begin;
select plan(10);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000007b1', 'Municipalidad frecuentes');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-0000000007b2', '00000000-0000-4000-8000-0000000007b1', 'FREC-1', 'Obra frecuentes', 'activa');

set local role service_role;
insert into public.casos (id, obra_id, codigo_hash, via, pregunta, idioma, estado) values
  ('00000000-0000-4000-8000-0000000007c1', '00000000-0000-4000-8000-0000000007b2', repeat('c', 43), 'consulta', 'Pregunta normal', 'es', 'abierto');
insert into public.casos (id, obra_id, codigo_hash, via, pregunta, idioma, marca, barrera, requiere_persona, estado) values
  ('00000000-0000-4000-8000-0000000007c2', '00000000-0000-4000-8000-0000000007b2', repeat('d', 43), 'consulta', 'Pregunta sensible', 'es', 'sensible', 'lista', true, 'atencion_personal');
insert into public.casos (id, obra_id, codigo_hash, via, pregunta, idioma, estado) values
  ('00000000-0000-4000-8000-0000000007c3', '00000000-0000-4000-8000-0000000007b2', repeat('e', 43), 'consulta', 'Pregunta archivada', 'es', 'abierto');
update public.casos set estado = 'archivado', motivo_archivo = 'spam'
  where id = '00000000-0000-4000-8000-0000000007c3';
reset role;

-- FR-024, SC-008: ninguna columna ni llave foránea de la pregunta frecuente apunta a `casos`.
select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name = 'preguntas_frecuentes'
      and column_name ~* '(caso|codigo)'),
  0, 'FR-024: preguntas_frecuentes no tiene ninguna columna de caso ni de código');
select is(
  (select count(*)::int from pg_constraint
    where contype = 'f'
      and (conrelid = 'public.preguntas_frecuentes'::regclass
        or conrelid = 'public.auditoria'::regclass)
      and confrelid = 'public.casos'::regclass),
  0, 'SC-008: ni preguntas_frecuentes ni auditoria tienen llave foránea a casos');
select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name = 'auditoria'
      and column_name ~* 'caso'),
  0, 'SC-008: auditoria no tiene columnas de caso');

-- D-85: el disparador deja publicar desde un caso permitido y bloquea sensibles y archivados.
set local role service_role;
select throws_ok(
  $$select public.publicar_pregunta_frecuente('00000000-0000-4000-8000-0000000007c1', 'P', 'R', 'ff-mod')$$,
  '23514', null, 'FR-023: sin respuesta aprobada no se publica');
insert into public.respuestas_caso (caso_id, texto, idioma, origen, aprobada_por)
  select id, 'Respuesta aprobada', 'es', 'persona', 'ff-mod'
    from public.casos where id in (
      '00000000-0000-4000-8000-0000000007c1', '00000000-0000-4000-8000-0000000007c2',
      '00000000-0000-4000-8000-0000000007c3');
select lives_ok(
  $$select public.publicar_pregunta_frecuente('00000000-0000-4000-8000-0000000007c1', 'P', 'R', 'ff-mod')$$,
  'FR-023: con respuesta aprobada se publica desde un caso permitido');
select throws_ok(
  $$select public.publicar_pregunta_frecuente('00000000-0000-4000-8000-0000000007c2', 'P', 'R', 'ff-mod')$$,
  '23514', null, 'D-85: no se publica desde un caso sensible');
select throws_ok(
  $$select public.publicar_pregunta_frecuente('00000000-0000-4000-8000-0000000007c3', 'P', 'R', 'ff-mod')$$,
  '23514', null, 'D-85: no se publica desde un caso archivado');

-- FR-025: el inglés aprobado exige quién lo aprobó.
select throws_ok(
  $$insert into public.preguntas_frecuentes
      (obra_id, pregunta_es, respuesta_es, pregunta_en, respuesta_en, texto_en_estado, publicada_por)
    values ('00000000-0000-4000-8000-0000000007b2', 'P', 'R', 'Q', 'A', 'aprobada', 'ff-mod')$$,
  '23514', null, 'FR-025: texto_en_aprobado_por es obligatorio si el inglés está aprobado');
select lives_ok(
  $$insert into public.preguntas_frecuentes
      (obra_id, pregunta_es, respuesta_es, pregunta_en, respuesta_en, texto_en_estado,
       texto_en_aprobado_por, publicada_por)
    values ('00000000-0000-4000-8000-0000000007b2', 'P', 'R', 'Q', 'A', 'aprobada', 'ff-mod', 'ff-mod')$$,
  'FR-025: con quién lo aprobó, el inglés aprobado se guarda');
reset role;

set local role anon;
select throws_ok($$select count(*) from public.preguntas_frecuentes$$, '42501', null,
  'FR-023: anon no lee la tabla; la página pública pasa por el servidor');
reset role;

select * from finish();
rollback;

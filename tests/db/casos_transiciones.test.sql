-- 006 T009: transiciones, retención y largos de casos (FR-010, FR-012, FR-019, FR-026).
-- Debe fallar hasta T026.
begin;
select plan(18);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-000000000641', 'Municipalidad transiciones');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-000000000642', '00000000-0000-4000-8000-000000000641', 'CASO-T', 'Obra transiciones', 'activa');

set local role service_role;
insert into public.casos (id, obra_id, codigo_hash, via, pregunta, idioma, estado) values
  ('00000000-0000-4000-8000-000000000651', '00000000-0000-4000-8000-000000000642', repeat('a', 43), 'consulta', 'Pregunta uno', 'es', 'abierto'),
  ('00000000-0000-4000-8000-000000000652', '00000000-0000-4000-8000-000000000642', repeat('b', 43), 'consulta', 'Pregunta dos', 'es', 'abierto'),
  ('00000000-0000-4000-8000-000000000653', '00000000-0000-4000-8000-000000000642', repeat('c', 43), 'consulta', 'Pregunta tres', 'es', 'abierto');

-- Transiciones válidas.
select lives_ok($$update public.casos set estado = 'en_revision' where id = '00000000-0000-4000-8000-000000000651'$$,
  'FR-010: abierto pasa a en_revision');
select lives_ok($$update public.casos set estado = 'respondido' where id = '00000000-0000-4000-8000-000000000651'$$,
  'FR-010: en_revision pasa a respondido');
select lives_ok(
  $$update public.casos set estado = 'atencion_personal', requiere_persona = true
     where id = '00000000-0000-4000-8000-000000000651'$$,
  'FR-012: respondido pasa a atencion_personal con requiere_persona');
-- Transiciones inválidas.
select throws_ok($$update public.casos set estado = 'cerrado' where id = '00000000-0000-4000-8000-000000000651'$$,
  null, null, 'FR-010: atencion_personal no pasa a cerrado');
select throws_ok($$update public.casos set estado = 'cerrado' where id = '00000000-0000-4000-8000-000000000652'$$,
  null, null, 'FR-010: abierto no pasa directo a cerrado');
select throws_ok(
  $$update public.casos set requiere_persona = false where id = '00000000-0000-4000-8000-000000000651'$$,
  null, null, 'FR-019: requiere_persona nunca vuelve a false');

-- Cierre: borrar_en = cerrado_en + retención vigente al cerrar.
select lives_ok($$update public.casos set estado = 'en_revision' where id = '00000000-0000-4000-8000-000000000653'$$,
  'FR-010: tercer caso a en_revision');
select lives_ok($$update public.casos set estado = 'respondido' where id = '00000000-0000-4000-8000-000000000653'$$,
  'FR-010: tercer caso a respondido');
select lives_ok($$update public.casos set estado = 'cerrado' where id = '00000000-0000-4000-8000-000000000653'$$,
  'FR-012: respondido pasa a cerrado');
select ok(
  (select cerrado_en is not null
      and borrar_en = cerrado_en + ((public.parametro_vigente('caso.retencion_dias'))::text::int * interval '1 day')
     from public.casos where id = '00000000-0000-4000-8000-000000000653'),
  'FR-026: borrar_en = cerrado_en + caso.retencion_dias');
select throws_ok($$update public.casos set estado = 'abierto' where id = '00000000-0000-4000-8000-000000000653'$$,
  null, null, 'FR-010: cerrado es final');

-- Borradores: no para casos que requieren persona, marcados o de otra vía.
insert into public.casos (id, obra_id, codigo_hash, via, pregunta, idioma, marca, barrera, requiere_persona, estado) values
  ('00000000-0000-4000-8000-000000000654', '00000000-0000-4000-8000-000000000642', repeat('d', 43), 'consulta', 'Grietas', 'es', 'sensible', 'lista', true, 'atencion_personal'),
  ('00000000-0000-4000-8000-000000000655', '00000000-0000-4000-8000-000000000642', repeat('e', 43), 'denuncia', 'Denuncia', 'es', null, 'boton', true, 'atencion_personal');
select throws_ok(
  $$insert into public.borradores_caso (caso_id, texto, idioma, modelo, prompt_version, fuentes)
     values ('00000000-0000-4000-8000-000000000654', 'x', 'es', 'm', 'v1', '[]')$$,
  null, null, 'FR-020: no hay borrador para un caso con marca (ni como service_role)');
select throws_ok(
  $$insert into public.borradores_caso (caso_id, texto, idioma, modelo, prompt_version, fuentes)
     values ('00000000-0000-4000-8000-000000000655', 'x', 'es', 'm', 'v1', '[]')$$,
  null, null, 'FR-010: no hay borrador para una vía distinta de consulta');
select throws_ok(
  $$insert into public.borradores_caso (caso_id, texto, idioma, modelo, prompt_version, fuentes)
     values ('00000000-0000-4000-8000-000000000651', 'x', 'es', 'm', 'v1', '[]')$$,
  null, null, 'FR-019: no hay borrador si requiere_persona');
select lives_ok(
  $$insert into public.borradores_caso (caso_id, texto, idioma, modelo, prompt_version, fuentes)
     values ('00000000-0000-4000-8000-000000000652', 'Borrador', 'es', 'm', 'v1', '[]')$$,
  'FR-005: sí hay borrador para una consulta normal');

-- Largos desde el catálogo.
select throws_ok(
  $$insert into public.casos (obra_id, codigo_hash, via, pregunta, idioma)
     values ('00000000-0000-4000-8000-000000000642', repeat('f', 43), 'consulta', repeat('x', 501), 'es')$$,
  null, null, 'FR-001: la pregunta no pasa de caso.pregunta_max_caracteres');
select throws_ok(
  $$update public.casos set nota_interna = repeat('x', 501) where id = '00000000-0000-4000-8000-000000000652'$$,
  null, null, 'FR-027: la nota interna no pasa de panel.nota_rechazo_max_caracteres');
select throws_ok(
  $$insert into public.respuestas_caso (caso_id, texto, idioma, origen, aprobada_por)
     values ('00000000-0000-4000-8000-000000000652', repeat('x', 1001), 'es', 'persona', 'cs-x')$$,
  null, null, 'FR-027: la respuesta no pasa de panel.respuesta_max_caracteres');
reset role;

select * from finish();
rollback;

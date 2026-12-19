-- 006 T026/T030: funciones de casos (responder, reaccionar, cupo, consumo de IA, pregunta
-- frecuente sin vínculo). Sin SECURITY DEFINER; con los permisos de quien llama.
begin;
select plan(15);

insert into public.municipalidades (id, nombre) values
  ('00000000-0000-4000-8000-0000000006b1', 'Municipalidad funciones');
insert into public.obras (id, municipalidad_id, cui, nombre, estado) values
  ('00000000-0000-4000-8000-0000000006b2', '00000000-0000-4000-8000-0000000006b1', 'CASO-F', 'Obra funciones', 'activa');
insert into public.roles_funcionario (funcionario_id, municipalidad_id, rol) values
  ('cf-moderacion', '00000000-0000-4000-8000-0000000006b1', 'moderacion'),
  ('cf-lectura', '00000000-0000-4000-8000-0000000006b1', 'lectura');

set local role service_role;
insert into public.casos (id, obra_id, codigo_hash, via, pregunta, idioma, estado) values
  ('00000000-0000-4000-8000-0000000006c1', '00000000-0000-4000-8000-0000000006b2', repeat('a', 43), 'consulta', 'Pregunta uno', 'es', 'abierto');
insert into public.casos (id, obra_id, codigo_hash, via, pregunta, idioma, marca, barrera, requiere_persona, estado) values
  ('00000000-0000-4000-8000-0000000006c2', '00000000-0000-4000-8000-0000000006b2', repeat('b', 43), 'consulta', 'Grietas', 'es', 'sensible', 'lista', true, 'atencion_personal');
reset role;

select set_config('request.jwt.claims', '{"sub":"cf-lectura","role":"authenticated"}', true);
set local role authenticated;
select is(public.responder_caso('00000000-0000-4000-8000-0000000006c1', 'x', 'es', 'persona', null),
  'no_encontrado', 'FR-027: lectura no responde (la RLS no le deja tomar el caso)');
reset role;

select set_config('request.jwt.claims', '{"sub":"cf-moderacion","role":"authenticated"}', true);
set local role authenticated;
select is(public.responder_caso('00000000-0000-4000-8000-0000000006c1', 'Termina en marzo.', 'es', 'persona', null),
  'ok', 'FR-027: moderación responde');
select is(public.responder_caso('00000000-0000-4000-8000-0000000006c1', 'Otra.', 'es', 'persona', null),
  'estado_invalido', 'FR-010: un caso respondido no se responde otra vez');
select is(public.responder_caso('00000000-0000-4000-8000-0000000006c2', 'x', 'es', 'borrador', '00000000-0000-4000-8000-0000000006d1'),
  'no_permitido', 'FR-019: sin borrador si requiere persona');
reset role;

select is((select estado from public.casos where id = '00000000-0000-4000-8000-0000000006c1'),
  'respondido', 'FR-010: el caso quedó respondido');

set local role service_role;
select is(public.reaccionar_caso(repeat('a', 43), gen_random_uuid(), 'me_sirvio'),
  'no_encontrado', 'FR-003: reacción con otra respuesta no encuentra');
select is(public.reaccionar_caso(repeat('a', 43),
    (select id from public.respuestas_caso where caso_id = '00000000-0000-4000-8000-0000000006c1'), 'me_sirvio'),
  'ok', 'FR-012: "Me sirvió" reacciona');
select is(public.reaccionar_caso(repeat('a', 43),
    (select id from public.respuestas_caso where caso_id = '00000000-0000-4000-8000-0000000006c1'), 'me_sirvio'),
  'no_encontrado', 'FR-012: cerrado ya no admite reacción');
select is((select estado from public.casos where id = '00000000-0000-4000-8000-0000000006c1'),
  'cerrado', 'FR-012: "Me sirvió" cierra el caso');

-- Cupo: uno por vez hasta el máximo.
select is(public.tomar_cupo_caso(repeat('z', 43), date '2026-12-18', 1), true, 'FR-014: primer cupo');
select is(public.tomar_cupo_caso(repeat('z', 43), date '2026-12-18', 1), false, 'FR-014: sin más cupo');
select is(public.sumar_consumo_ia('00000000-0000-4000-8000-0000000006b1', date '2026-12-01', 0.5), 0.5000::numeric,
  'D-79: primer gasto del mes');
select is(public.sumar_consumo_ia('00000000-0000-4000-8000-0000000006b1', date '2026-12-01', 0.25), 0.7500::numeric,
  'D-79: el gasto se suma');

-- Pregunta frecuente: no sale de un caso sensible, y no guarda el vínculo.
select throws_ok(
  $$select public.publicar_pregunta_frecuente('00000000-0000-4000-8000-0000000006c2', 'P', 'R', 'cf-moderacion')$$,
  null, null, 'D-85: no hay pregunta frecuente desde un caso sensible');
select lives_ok(
  $$select public.publicar_pregunta_frecuente('00000000-0000-4000-8000-0000000006c1', 'P', 'R', 'cf-moderacion')$$,
  'FR-023: se publica desde un caso respondido');
reset role;

select * from finish();
rollback;

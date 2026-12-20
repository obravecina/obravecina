-- Generado por tools/parametros/generar-pruebas-herencia.ts desde
-- specs/009-configuracion-instalacion/contracts/vectores-herencia.json.
-- No editar a mano (research.md D-139).

begin;
select plan(60);

-- Los niveles se siembran con las comprobaciones de la tabla apagadas (réplica): el vector debe
-- poder guardar también lo que el disparador rechazaría (un valor fuera de rango, un nivel no
-- autorizado), porque la resolución lo ajusta o lo ignora.
insert into public.municipalidades (id, nombre) values ('00000000-0000-4000-8000-000000009101', 'Municipalidad de herencia');
insert into public.obras (id, municipalidad_id, cui, nombre, estado)
  values ('00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009101', 'HER-0001', 'Obra de herencia', 'activa');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
  values ('00000000-0000-4000-8000-000000009121', '00000000-0000-4000-8000-000000009111', 'HER2345A', 'Punto de herencia', -12.05, -77.04, 25, 90, 0, 'activo');
set local session_replication_role = replica;

-- V01-sin-valores
delete from public.valores_parametro where clave = 'opinion.minimo_publicar';
delete from public.valores_pais where clave = 'opinion.minimo_publicar';

select is(public.parametro_vigente('opinion.minimo_publicar', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121'), '10'::jsonb, 'V01-sin-valores: parametro_vigente');
select is((select vigente from public.parametro_resuelto('opinion.minimo_publicar', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), '10'::jsonb, 'V01-sin-valores: vigente');
select is((select origen from public.parametro_resuelto('opinion.minimo_publicar', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), 'codigo', 'V01-sin-valores: origen');
select is((select ajustado from public.parametro_resuelto('opinion.minimo_publicar', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), false, 'V01-sin-valores: ajustado');

-- V02-municipalidad-mas-privada
delete from public.valores_parametro where clave = 'opinion.minimo_publicar';
delete from public.valores_pais where clave = 'opinion.minimo_publicar';
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('municipalidad', '00000000-0000-4000-8000-000000009101', null, null, 'opinion.minimo_publicar', '20'::jsonb, null, null, 'herencia');
select is(public.parametro_vigente('opinion.minimo_publicar', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121'), '20'::jsonb, 'V02-municipalidad-mas-privada: parametro_vigente');
select is((select vigente from public.parametro_resuelto('opinion.minimo_publicar', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), '20'::jsonb, 'V02-municipalidad-mas-privada: vigente');
select is((select origen from public.parametro_resuelto('opinion.minimo_publicar', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), 'municipalidad', 'V02-municipalidad-mas-privada: origen');
select is((select ajustado from public.parametro_resuelto('opinion.minimo_publicar', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), false, 'V02-municipalidad-mas-privada: ajustado');

-- V03-fuera-del-rango-del-catalogo
delete from public.valores_parametro where clave = 'opinion.minimo_publicar';
delete from public.valores_pais where clave = 'opinion.minimo_publicar';
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('municipalidad', '00000000-0000-4000-8000-000000009101', null, null, 'opinion.minimo_publicar', '5'::jsonb, null, null, 'herencia');
select is(public.parametro_vigente('opinion.minimo_publicar', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121'), '10'::jsonb, 'V03-fuera-del-rango-del-catalogo: parametro_vigente');
select is((select vigente from public.parametro_resuelto('opinion.minimo_publicar', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), '10'::jsonb, 'V03-fuera-del-rango-del-catalogo: vigente');
select is((select origen from public.parametro_resuelto('opinion.minimo_publicar', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), 'municipalidad', 'V03-fuera-del-rango-del-catalogo: origen');
select is((select ajustado from public.parametro_resuelto('opinion.minimo_publicar', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), true, 'V03-fuera-del-rango-del-catalogo: ajustado');

-- V04-instalacion-dentro-de-rango
delete from public.valores_parametro where clave = 'opinion.huella_red_horas';
delete from public.valores_pais where clave = 'opinion.huella_red_horas';
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('instalacion', null, null, null, 'opinion.huella_red_horas', '36'::jsonb, null, null, 'herencia');
select is(public.parametro_vigente('opinion.huella_red_horas', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121'), '36'::jsonb, 'V04-instalacion-dentro-de-rango: parametro_vigente');
select is((select vigente from public.parametro_resuelto('opinion.huella_red_horas', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), '36'::jsonb, 'V04-instalacion-dentro-de-rango: vigente');
select is((select origen from public.parametro_resuelto('opinion.huella_red_horas', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), 'instalacion', 'V04-instalacion-dentro-de-rango: origen');
select is((select ajustado from public.parametro_resuelto('opinion.huella_red_horas', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), false, 'V04-instalacion-dentro-de-rango: ajustado');

-- V05-estrechamiento-ajusta-abajo
delete from public.valores_parametro where clave = 'obra.puntos_max_activos';
delete from public.valores_pais where clave = 'obra.puntos_max_activos';
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('instalacion', null, null, null, 'obra.puntos_max_activos', '12'::jsonb, 5, 15, 'herencia');
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('municipalidad', '00000000-0000-4000-8000-000000009101', null, null, 'obra.puntos_max_activos', '25'::jsonb, null, null, 'herencia');
select is(public.parametro_vigente('obra.puntos_max_activos', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121'), '15'::jsonb, 'V05-estrechamiento-ajusta-abajo: parametro_vigente');
select is((select vigente from public.parametro_resuelto('obra.puntos_max_activos', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), '15'::jsonb, 'V05-estrechamiento-ajusta-abajo: vigente');
select is((select origen from public.parametro_resuelto('obra.puntos_max_activos', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), 'municipalidad', 'V05-estrechamiento-ajusta-abajo: origen');
select is((select ajustado from public.parametro_resuelto('obra.puntos_max_activos', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), true, 'V05-estrechamiento-ajusta-abajo: ajustado');

-- V06-obra-dentro-del-rango-estrechado
delete from public.valores_parametro where clave = 'obra.puntos_max_activos';
delete from public.valores_pais where clave = 'obra.puntos_max_activos';
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('instalacion', null, null, null, 'obra.puntos_max_activos', '12'::jsonb, 5, 15, 'herencia');
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('municipalidad', '00000000-0000-4000-8000-000000009101', null, null, 'obra.puntos_max_activos', '25'::jsonb, null, null, 'herencia');
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('obra', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', null, 'obra.puntos_max_activos', '10'::jsonb, null, null, 'herencia');
select is(public.parametro_vigente('obra.puntos_max_activos', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121'), '10'::jsonb, 'V06-obra-dentro-del-rango-estrechado: parametro_vigente');
select is((select vigente from public.parametro_resuelto('obra.puntos_max_activos', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), '10'::jsonb, 'V06-obra-dentro-del-rango-estrechado: vigente');
select is((select origen from public.parametro_resuelto('obra.puntos_max_activos', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), 'obra', 'V06-obra-dentro-del-rango-estrechado: origen');
select is((select ajustado from public.parametro_resuelto('obra.puntos_max_activos', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), false, 'V06-obra-dentro-del-rango-estrechado: ajustado');

-- V07-privacidad-arriba-arrastra-abajo
delete from public.valores_parametro where clave = 'captura.envio_pendiente_max_horas';
delete from public.valores_pais where clave = 'captura.envio_pendiente_max_horas';
insert into public.valores_pais (pais, clave, valor, rango_min, rango_max) values ('pe', 'captura.envio_pendiente_max_horas', '12'::jsonb, null, null);
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('instalacion', null, null, null, 'captura.envio_pendiente_max_horas', '20'::jsonb, null, null, 'herencia');
select is(public.parametro_vigente('captura.envio_pendiente_max_horas', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121'), '12'::jsonb, 'V07-privacidad-arriba-arrastra-abajo: parametro_vigente');
select is((select vigente from public.parametro_resuelto('captura.envio_pendiente_max_horas', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), '12'::jsonb, 'V07-privacidad-arriba-arrastra-abajo: vigente');
select is((select origen from public.parametro_resuelto('captura.envio_pendiente_max_horas', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), 'instalacion', 'V07-privacidad-arriba-arrastra-abajo: origen');
select is((select ajustado from public.parametro_resuelto('captura.envio_pendiente_max_horas', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), true, 'V07-privacidad-arriba-arrastra-abajo: ajustado');

-- V08-nivel-no-autorizado-se-ignora
delete from public.valores_parametro where clave = 'difuminado.umbral_caras';
delete from public.valores_pais where clave = 'difuminado.umbral_caras';
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('instalacion', null, null, null, 'difuminado.umbral_caras', '0.3'::jsonb, null, null, 'herencia');
select is(public.parametro_vigente('difuminado.umbral_caras', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121'), '0.35'::jsonb, 'V08-nivel-no-autorizado-se-ignora: parametro_vigente');
select is((select vigente from public.parametro_resuelto('difuminado.umbral_caras', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), '0.35'::jsonb, 'V08-nivel-no-autorizado-se-ignora: vigente');
select is((select origen from public.parametro_resuelto('difuminado.umbral_caras', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), 'codigo', 'V08-nivel-no-autorizado-se-ignora: origen');
select is((select ajustado from public.parametro_resuelto('difuminado.umbral_caras', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), false, 'V08-nivel-no-autorizado-se-ignora: ajustado');

-- V09-pais-fija-umbral
delete from public.valores_parametro where clave = 'difuminado.umbral_caras';
delete from public.valores_pais where clave = 'difuminado.umbral_caras';
insert into public.valores_pais (pais, clave, valor, rango_min, rango_max) values ('pe', 'difuminado.umbral_caras', '0.3'::jsonb, null, null);
select is(public.parametro_vigente('difuminado.umbral_caras', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121'), '0.3'::jsonb, 'V09-pais-fija-umbral: parametro_vigente');
select is((select vigente from public.parametro_resuelto('difuminado.umbral_caras', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), '0.3'::jsonb, 'V09-pais-fija-umbral: vigente');
select is((select origen from public.parametro_resuelto('difuminado.umbral_caras', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), 'pais', 'V09-pais-fija-umbral: origen');
select is((select ajustado from public.parametro_resuelto('difuminado.umbral_caras', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), false, 'V09-pais-fija-umbral: ajustado');

-- V10-solo-codigo-se-ignora
delete from public.valores_parametro where clave = 'opinion.por_telefono_punto_semana';
delete from public.valores_pais where clave = 'opinion.por_telefono_punto_semana';
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('municipalidad', '00000000-0000-4000-8000-000000009101', null, null, 'opinion.por_telefono_punto_semana', '2'::jsonb, null, null, 'herencia');
select is(public.parametro_vigente('opinion.por_telefono_punto_semana', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121'), '1'::jsonb, 'V10-solo-codigo-se-ignora: parametro_vigente');
select is((select vigente from public.parametro_resuelto('opinion.por_telefono_punto_semana', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), '1'::jsonb, 'V10-solo-codigo-se-ignora: vigente');
select is((select origen from public.parametro_resuelto('opinion.por_telefono_punto_semana', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), 'codigo', 'V10-solo-codigo-se-ignora: origen');
select is((select ajustado from public.parametro_resuelto('opinion.por_telefono_punto_semana', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), false, 'V10-solo-codigo-se-ignora: ajustado');

-- V11-punto-sobre-obra
delete from public.valores_parametro where clave = 'captura.radio_validacion_m';
delete from public.valores_pais where clave = 'captura.radio_validacion_m';
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('obra', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', null, 'captura.radio_validacion_m', '28'::jsonb, null, null, 'herencia');
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('punto', '00000000-0000-4000-8000-000000009101', null, '00000000-0000-4000-8000-000000009121', 'captura.radio_validacion_m', '22'::jsonb, null, null, 'herencia');
select is(public.parametro_vigente('captura.radio_validacion_m', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121'), '22'::jsonb, 'V11-punto-sobre-obra: parametro_vigente');
select is((select vigente from public.parametro_resuelto('captura.radio_validacion_m', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), '22'::jsonb, 'V11-punto-sobre-obra: vigente');
select is((select origen from public.parametro_resuelto('captura.radio_validacion_m', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), 'punto', 'V11-punto-sobre-obra: origen');
select is((select ajustado from public.parametro_resuelto('captura.radio_validacion_m', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), false, 'V11-punto-sobre-obra: ajustado');

-- V12-texto-no-permitido-se-ignora
delete from public.valores_parametro where clave = 'ia.modelo_bedrock';
delete from public.valores_pais where clave = 'ia.modelo_bedrock';
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('instalacion', null, null, null, 'ia.modelo_bedrock', '"global.amazon.nova-2-lite-v1:0"'::jsonb, null, null, 'herencia');
select is(public.parametro_vigente('ia.modelo_bedrock', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121'), '"us.amazon.nova-2-lite-v1:0"'::jsonb, 'V12-texto-no-permitido-se-ignora: parametro_vigente');
select is((select vigente from public.parametro_resuelto('ia.modelo_bedrock', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), '"us.amazon.nova-2-lite-v1:0"'::jsonb, 'V12-texto-no-permitido-se-ignora: vigente');
select is((select origen from public.parametro_resuelto('ia.modelo_bedrock', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), 'codigo', 'V12-texto-no-permitido-se-ignora: origen');
select is((select ajustado from public.parametro_resuelto('ia.modelo_bedrock', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), false, 'V12-texto-no-permitido-se-ignora: ajustado');

-- V13-pais-estrecha-municipalidad
delete from public.valores_parametro where clave = 'opinion.ventana_semanas';
delete from public.valores_pais where clave = 'opinion.ventana_semanas';
insert into public.valores_pais (pais, clave, valor, rango_min, rango_max) values ('pe', 'opinion.ventana_semanas', '4'::jsonb, 2, 8);
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('municipalidad', '00000000-0000-4000-8000-000000009101', null, null, 'opinion.ventana_semanas', '10'::jsonb, null, null, 'herencia');
select is(public.parametro_vigente('opinion.ventana_semanas', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121'), '8'::jsonb, 'V13-pais-estrecha-municipalidad: parametro_vigente');
select is((select vigente from public.parametro_resuelto('opinion.ventana_semanas', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), '8'::jsonb, 'V13-pais-estrecha-municipalidad: vigente');
select is((select origen from public.parametro_resuelto('opinion.ventana_semanas', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), 'municipalidad', 'V13-pais-estrecha-municipalidad: origen');
select is((select ajustado from public.parametro_resuelto('opinion.ventana_semanas', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), true, 'V13-pais-estrecha-municipalidad: ajustado');

-- V14-solo-subir-bajo-el-de-arriba
delete from public.valores_parametro where clave = 'difuminado.margen_pct';
delete from public.valores_pais where clave = 'difuminado.margen_pct';
insert into public.valores_pais (pais, clave, valor, rango_min, rango_max) values ('pe', 'difuminado.margen_pct', '40'::jsonb, null, null);
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('instalacion', null, null, null, 'difuminado.margen_pct', '30'::jsonb, null, null, 'herencia');
select is(public.parametro_vigente('difuminado.margen_pct', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121'), '40'::jsonb, 'V14-solo-subir-bajo-el-de-arriba: parametro_vigente');
select is((select vigente from public.parametro_resuelto('difuminado.margen_pct', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), '40'::jsonb, 'V14-solo-subir-bajo-el-de-arriba: vigente');
select is((select origen from public.parametro_resuelto('difuminado.margen_pct', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), 'instalacion', 'V14-solo-subir-bajo-el-de-arriba: origen');
select is((select ajustado from public.parametro_resuelto('difuminado.margen_pct', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), true, 'V14-solo-subir-bajo-el-de-arriba: ajustado');

-- V15-plazo-fotos-mas-corto
delete from public.valores_parametro where clave = 'fotos.aprobadas_tras_cierre_dias';
delete from public.valores_pais where clave = 'fotos.aprobadas_tras_cierre_dias';
insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values ('municipalidad', '00000000-0000-4000-8000-000000009101', null, null, 'fotos.aprobadas_tras_cierre_dias', '730'::jsonb, null, null, 'herencia');
select is(public.parametro_vigente('fotos.aprobadas_tras_cierre_dias', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121'), '730'::jsonb, 'V15-plazo-fotos-mas-corto: parametro_vigente');
select is((select vigente from public.parametro_resuelto('fotos.aprobadas_tras_cierre_dias', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), '730'::jsonb, 'V15-plazo-fotos-mas-corto: vigente');
select is((select origen from public.parametro_resuelto('fotos.aprobadas_tras_cierre_dias', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), 'municipalidad', 'V15-plazo-fotos-mas-corto: origen');
select is((select ajustado from public.parametro_resuelto('fotos.aprobadas_tras_cierre_dias', 'punto', '00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009111', '00000000-0000-4000-8000-000000009121')), false, 'V15-plazo-fotos-mas-corto: ajustado');

set local session_replication_role = origin;

select * from finish();
rollback;

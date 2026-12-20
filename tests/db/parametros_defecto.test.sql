-- Generado por tools/parametros/generar-migracion.ts desde el catálogo de parámetros.
-- No editar a mano (principio XIII; 001/research.md D-17).

begin;
select plan(73);

select is((select count(*)::int from public.parametros_defecto), 68,
  'parametros_defecto tiene exactamente las claves del catálogo');
select is(public.parametro_vigente('no.existe'), null::jsonb, 'una clave desconocida no tiene valor');

select is(public.parametro_vigente('api.limite_con_clave_por_min'), '600'::jsonb, 'api.limite_con_clave_por_min: defecto del catálogo');
select is(public.parametro_vigente('api.limite_sin_clave_por_min'), '60'::jsonb, 'api.limite_sin_clave_por_min: defecto del catálogo');
select is(public.parametro_vigente('auditoria.conservacion_anios'), '5'::jsonb, 'auditoria.conservacion_anios: defecto del catálogo');
select is(public.parametro_vigente('captura.disparo_manual_tras_s'), '20'::jsonb, 'captura.disparo_manual_tras_s: defecto del catálogo');
select is(public.parametro_vigente('captura.envio_pendiente_max_horas'), '24'::jsonb, 'captura.envio_pendiente_max_horas: defecto del catálogo');
select is(public.parametro_vigente('captura.espera_gps_s'), '30'::jsonb, 'captura.espera_gps_s: defecto del catálogo');
select is(public.parametro_vigente('captura.fotos_por_telefono_punto_dia'), '1'::jsonb, 'captura.fotos_por_telefono_punto_dia: defecto del catálogo');
select is(public.parametro_vigente('captura.radio_validacion_m'), '25'::jsonb, 'captura.radio_validacion_m: defecto del catálogo');
select is(public.parametro_vigente('captura.tolerancia_inclinacion_grados'), '5'::jsonb, 'captura.tolerancia_inclinacion_grados: defecto del catálogo');
select is(public.parametro_vigente('captura.tolerancia_rumbo_grados'), '10'::jsonb, 'captura.tolerancia_rumbo_grados: defecto del catálogo');
select is(public.parametro_vigente('caso.cierre_sin_reaccion_dias'), '14'::jsonb, 'caso.cierre_sin_reaccion_dias: defecto del catálogo');
select is(public.parametro_vigente('caso.pregunta_max_caracteres'), '500'::jsonb, 'caso.pregunta_max_caracteres: defecto del catálogo');
select is(public.parametro_vigente('caso.preguntas_por_telefono_dia'), '3'::jsonb, 'caso.preguntas_por_telefono_dia: defecto del catálogo');
select is(public.parametro_vigente('caso.respuesta_objetivo_dias'), '3'::jsonb, 'caso.respuesta_objetivo_dias: defecto del catálogo');
select is(public.parametro_vigente('caso.retencion_dias'), '90'::jsonb, 'caso.retencion_dias: defecto del catálogo');
select is(public.parametro_vigente('cron.intervalo_horas'), '6'::jsonb, 'cron.intervalo_horas: defecto del catálogo');
select is(public.parametro_vigente('cron.llamadas_max_ventana'), '3'::jsonb, 'cron.llamadas_max_ventana: defecto del catálogo');
select is(public.parametro_vigente('demo.reinicio_horas'), '6'::jsonb, 'demo.reinicio_horas: defecto del catálogo');
select is(public.parametro_vigente('difuminado.lado_max_px'), '2048'::jsonb, 'difuminado.lado_max_px: defecto del catálogo');
select is(public.parametro_vigente('difuminado.margen_pct'), '25'::jsonb, 'difuminado.margen_pct: defecto del catálogo');
select is(public.parametro_vigente('difuminado.pendiente_max_horas'), '24'::jsonb, 'difuminado.pendiente_max_horas: defecto del catálogo');
select is(public.parametro_vigente('difuminado.peso_objetivo_kb'), '500'::jsonb, 'difuminado.peso_objetivo_kb: defecto del catálogo');
select is(public.parametro_vigente('difuminado.umbral_caras'), '0.35'::jsonb, 'difuminado.umbral_caras: defecto del catálogo');
select is(public.parametro_vigente('difuminado.umbral_placas'), '0.3'::jsonb, 'difuminado.umbral_placas: defecto del catálogo');
select is(public.parametro_vigente('fotos.aprobadas_tras_cierre_dias'), '1825'::jsonb, 'fotos.aprobadas_tras_cierre_dias: defecto del catálogo');
select is(public.parametro_vigente('fotos.aviso_por_vencer_dias'), '3'::jsonb, 'fotos.aviso_por_vencer_dias: defecto del catálogo');
select is(public.parametro_vigente('fotos.cuarentena_max_dias'), '14'::jsonb, 'fotos.cuarentena_max_dias: defecto del catálogo');
select is(public.parametro_vigente('ia.modelo_bedrock'), '"us.amazon.nova-2-lite-v1:0"'::jsonb, 'ia.modelo_bedrock: defecto del catálogo');
select is(public.parametro_vigente('ia.modelo_vertex'), '"gemini-3.1-flash-lite"'::jsonb, 'ia.modelo_vertex: defecto del catálogo');
select is(public.parametro_vigente('ia.tiempo_max_s'), '30'::jsonb, 'ia.tiempo_max_s: defecto del catálogo');
select is(public.parametro_vigente('ia.tope_mensual_usd'), '10'::jsonb, 'ia.tope_mensual_usd: defecto del catálogo');
select is(public.parametro_vigente('obra.area_max_km2'), '25'::jsonb, 'obra.area_max_km2: defecto del catálogo');
select is(public.parametro_vigente('obra.area_max_vertices'), '500'::jsonb, 'obra.area_max_vertices: defecto del catálogo');
select is(public.parametro_vigente('obra.puntos_max_activos'), '12'::jsonb, 'obra.puntos_max_activos: defecto del catálogo');
select is(public.parametro_vigente('opinion.comentario_max_caracteres'), '280'::jsonb, 'opinion.comentario_max_caracteres: defecto del catálogo');
select is(public.parametro_vigente('opinion.coordinadas_max_redes'), '3'::jsonb, 'opinion.coordinadas_max_redes: defecto del catálogo');
select is(public.parametro_vigente('opinion.coordinadas_max_telefonos'), '5'::jsonb, 'opinion.coordinadas_max_telefonos: defecto del catálogo');
select is(public.parametro_vigente('opinion.coordinadas_min_iguales'), '20'::jsonb, 'opinion.coordinadas_min_iguales: defecto del catálogo');
select is(public.parametro_vigente('opinion.huella_red_horas'), '48'::jsonb, 'opinion.huella_red_horas: defecto del catálogo');
select is(public.parametro_vigente('opinion.minimo_publicar'), '10'::jsonb, 'opinion.minimo_publicar: defecto del catálogo');
select is(public.parametro_vigente('opinion.por_telefono_punto_semana'), '1'::jsonb, 'opinion.por_telefono_punto_semana: defecto del catálogo');
select is(public.parametro_vigente('opinion.temas_max_activos'), '8'::jsonb, 'opinion.temas_max_activos: defecto del catálogo');
select is(public.parametro_vigente('opinion.temas_max_por_opinion'), '3'::jsonb, 'opinion.temas_max_por_opinion: defecto del catálogo');
select is(public.parametro_vigente('opinion.ventana_semanas'), '4'::jsonb, 'opinion.ventana_semanas: defecto del catálogo');
select is(public.parametro_vigente('panel.nota_rechazo_max_caracteres'), '280'::jsonb, 'panel.nota_rechazo_max_caracteres: defecto del catálogo');
select is(public.parametro_vigente('panel.punto_sin_fotos_dias'), '14'::jsonb, 'panel.punto_sin_fotos_dias: defecto del catálogo');
select is(public.parametro_vigente('panel.respuesta_max_caracteres'), '1000'::jsonb, 'panel.respuesta_max_caracteres: defecto del catálogo');
select is(public.parametro_vigente('panel.sesion_inactividad_min'), '30'::jsonb, 'panel.sesion_inactividad_min: defecto del catálogo');
select is(public.parametro_vigente('panel.sesion_max_horas'), '12'::jsonb, 'panel.sesion_max_horas: defecto del catálogo');
select is(public.parametro_vigente('propuesta.atrasada_dias'), '7'::jsonb, 'propuesta.atrasada_dias: defecto del catálogo');
select is(public.parametro_vigente('propuesta.codigo_consulta_dias'), '90'::jsonb, 'propuesta.codigo_consulta_dias: defecto del catálogo');
select is(public.parametro_vigente('propuesta.cupo_retencion_semanas'), '2'::jsonb, 'propuesta.cupo_retencion_semanas: defecto del catálogo');
select is(public.parametro_vigente('propuesta.distancia_max_m'), '300'::jsonb, 'propuesta.distancia_max_m: defecto del catálogo');
select is(public.parametro_vigente('propuesta.duplicado_distancia_m'), '15'::jsonb, 'propuesta.duplicado_distancia_m: defecto del catálogo');
select is(public.parametro_vigente('propuesta.duplicado_rumbo_grados'), '30'::jsonb, 'propuesta.duplicado_rumbo_grados: defecto del catálogo');
select is(public.parametro_vigente('propuesta.motivo_max_caracteres'), '200'::jsonb, 'propuesta.motivo_max_caracteres: defecto del catálogo');
select is(public.parametro_vigente('propuesta.por_telefono_obra_semana'), '1'::jsonb, 'propuesta.por_telefono_obra_semana: defecto del catálogo');
select is(public.parametro_vigente('publica.actualizacion_max_min'), '5'::jsonb, 'publica.actualizacion_max_min: defecto del catálogo');
select is(public.parametro_vigente('publica.ampliada_ancho_px'), '1280'::jsonb, 'publica.ampliada_ancho_px: defecto del catálogo');
select is(public.parametro_vigente('publica.racha_min_semanas'), '2'::jsonb, 'publica.racha_min_semanas: defecto del catálogo');
select is(public.parametro_vigente('publica.reducida_ancho_px'), '480'::jsonb, 'publica.reducida_ancho_px: defecto del catálogo');
select is(public.parametro_vigente('publica.reducidas_por_corrida'), '200'::jsonb, 'publica.reducidas_por_corrida: defecto del catálogo');
select is(public.parametro_vigente('publica.webp_calidad'), '70'::jsonb, 'publica.webp_calidad: defecto del catálogo');
select is(public.parametro_vigente('punto.nombre_max_caracteres'), '60'::jsonb, 'punto.nombre_max_caracteres: defecto del catálogo');
select is(public.parametro_vigente('webhook.reintentos_max_horas'), '24'::jsonb, 'webhook.reintentos_max_horas: defecto del catálogo');
select is(public.parametro_vigente('webhook.rotacion_secreto_horas'), '24'::jsonb, 'webhook.rotacion_secreto_horas: defecto del catálogo');
select is(public.parametro_vigente('webhook.timeout_envio_seg'), '10'::jsonb, 'webhook.timeout_envio_seg: defecto del catálogo');
select is(public.parametro_vigente('webhook.tolerancia_marca_tiempo_min'), '5'::jsonb, 'webhook.tolerancia_marca_tiempo_min: defecto del catálogo');

set local role anon;
select is(public.parametro_vigente('api.limite_con_clave_por_min'), '600'::jsonb,
  'anon lee el valor vigente');
select throws_ok(
  $$insert into public.parametros_defecto (clave, tipo, valor, cambia_desde)
    values ('x.y', 'entero', '1', 'obra')$$,
  '42501', null, 'anon no inserta parámetros');
select throws_ok(
  $$update public.parametros_defecto set valor = '0'$$,
  '42501', null, 'anon no cambia parámetros');
reset role;

select * from finish();
rollback;

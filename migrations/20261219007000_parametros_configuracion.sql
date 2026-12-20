-- Generado por tools/parametros/generar-migracion.ts desde el catálogo de parámetros.
-- No editar a mano (principio XIII; 001/research.md D-17).

-- Valores por defecto del catálogo. Son públicos (no hay datos personales): anon y authenticated
-- los leen; nadie los escribe por la Data API. Los valores por nivel llegan con la 009.
create table if not exists public.parametros_defecto (
  clave        text primary key,
  tipo         text not null check (tipo in ('entero', 'decimal', 'texto')),
  valor        jsonb not null,
  minimo       numeric,
  maximo       numeric,
  permitidos   jsonb,
  cambia_desde text not null
    check (cambia_desde in ('pais', 'instalacion', 'municipalidad', 'obra', 'solo_codigo')),
  privacidad   text check (privacidad in ('solo_bajar', 'solo_subir'))
);

alter table public.parametros_defecto enable row level security;

drop policy if exists "parametros_defecto_select_publico" on public.parametros_defecto;
create policy "parametros_defecto_select_publico" on public.parametros_defecto for select
  to anon, authenticated using (true);

grant select on public.parametros_defecto to anon, authenticated;

insert into public.parametros_defecto
  (clave, tipo, valor, minimo, maximo, permitidos, cambia_desde, privacidad)
values
  ('api.limite_con_clave_por_min', 'entero', '600'::jsonb, 60, 3000, null, 'municipalidad', null),
  ('api.limite_sin_clave_por_min', 'entero', '60'::jsonb, 10, 300, null, 'instalacion', null),
  ('auditoria.conservacion_anios', 'entero', '5'::jsonb, 2, 10, null, 'municipalidad', null),
  ('captura.disparo_manual_tras_s', 'entero', '20'::jsonb, 10, 60, null, 'municipalidad', null),
  ('captura.envio_pendiente_max_horas', 'entero', '24'::jsonb, 1, 24, null, 'instalacion', 'solo_bajar'),
  ('captura.espera_gps_s', 'entero', '30'::jsonb, 10, 60, null, 'municipalidad', null),
  ('captura.fotos_por_telefono_punto_dia', 'entero', '1'::jsonb, 1, 1, null, 'solo_codigo', null),
  ('captura.radio_validacion_m', 'entero', '25'::jsonb, 20, 30, null, 'obra', null),
  ('captura.tolerancia_inclinacion_grados', 'entero', '5'::jsonb, 2, 10, null, 'obra', null),
  ('captura.tolerancia_rumbo_grados', 'entero', '10'::jsonb, 5, 20, null, 'obra', null),
  ('caso.cierre_sin_reaccion_dias', 'entero', '14'::jsonb, 7, 30, null, 'municipalidad', null),
  ('caso.pregunta_max_caracteres', 'entero', '500'::jsonb, 200, 1000, null, 'municipalidad', 'solo_bajar'),
  ('caso.preguntas_por_telefono_dia', 'entero', '3'::jsonb, 1, 10, null, 'municipalidad', null),
  ('caso.respuesta_objetivo_dias', 'entero', '3'::jsonb, 1, 10, null, 'municipalidad', null),
  ('caso.retencion_dias', 'entero', '90'::jsonb, 30, 180, null, 'municipalidad', 'solo_bajar'),
  ('cron.intervalo_horas', 'entero', '6'::jsonb, 6, 6, null, 'solo_codigo', null),
  ('cron.llamadas_max_ventana', 'entero', '3'::jsonb, 3, 3, null, 'solo_codigo', null),
  ('demo.reinicio_horas', 'entero', '6'::jsonb, 6, 6, null, 'solo_codigo', null),
  ('difuminado.lado_max_px', 'entero', '2048'::jsonb, 1024, 2048, null, 'instalacion', 'solo_bajar'),
  ('difuminado.margen_pct', 'entero', '25'::jsonb, 25, 50, null, 'instalacion', 'solo_subir'),
  ('difuminado.pendiente_max_horas', 'entero', '24'::jsonb, 1, 24, null, 'instalacion', 'solo_bajar'),
  ('difuminado.peso_objetivo_kb', 'entero', '500'::jsonb, 200, 700, null, 'instalacion', null),
  ('difuminado.umbral_caras', 'decimal', '0.35'::jsonb, 0.2, 0.5, null, 'pais', 'solo_bajar'),
  ('difuminado.umbral_placas', 'decimal', '0.3'::jsonb, 0.2, 0.5, null, 'pais', 'solo_bajar'),
  ('fotos.aprobadas_tras_cierre_dias', 'entero', '1825'::jsonb, 365, 1825, null, 'municipalidad', 'solo_bajar'),
  ('fotos.aviso_por_vencer_dias', 'entero', '3'::jsonb, 1, 7, null, 'municipalidad', null),
  ('fotos.cuarentena_max_dias', 'entero', '14'::jsonb, 7, 14, null, 'municipalidad', 'solo_bajar'),
  ('ia.modelo_bedrock', 'texto', '"us.amazon.nova-2-lite-v1:0"'::jsonb, null, null, '["us.amazon.nova-2-lite-v1:0"]'::jsonb, 'instalacion', null),
  ('ia.modelo_vertex', 'texto', '"gemini-3.1-flash-lite"'::jsonb, null, null, '["gemini-3.1-flash-lite"]'::jsonb, 'instalacion', null),
  ('ia.tiempo_max_s', 'entero', '30'::jsonb, 10, 50, null, 'instalacion', null),
  ('ia.tope_mensual_usd', 'entero', '10'::jsonb, 0, 100, null, 'municipalidad', null),
  ('obra.area_max_km2', 'decimal', '25'::jsonb, 0.01, 500, null, 'instalacion', null),
  ('obra.area_max_vertices', 'entero', '500'::jsonb, 4, 2000, null, 'instalacion', null),
  ('obra.puntos_max_activos', 'entero', '12'::jsonb, 3, 30, null, 'obra', null),
  ('opinion.comentario_max_caracteres', 'entero', '280'::jsonb, 140, 500, null, 'municipalidad', 'solo_bajar'),
  ('opinion.coordinadas_max_redes', 'entero', '3'::jsonb, 1, 10, null, 'municipalidad', null),
  ('opinion.coordinadas_max_telefonos', 'entero', '5'::jsonb, 1, 20, null, 'municipalidad', null),
  ('opinion.coordinadas_min_iguales', 'entero', '20'::jsonb, 10, 100, null, 'municipalidad', null),
  ('opinion.huella_red_horas', 'entero', '48'::jsonb, 24, 48, null, 'instalacion', 'solo_bajar'),
  ('opinion.minimo_publicar', 'entero', '10'::jsonb, 10, 50, null, 'municipalidad', 'solo_subir'),
  ('opinion.por_telefono_punto_semana', 'entero', '1'::jsonb, 1, 1, null, 'solo_codigo', null),
  ('opinion.temas_max_activos', 'entero', '8'::jsonb, 3, 12, null, 'municipalidad', null),
  ('opinion.temas_max_por_opinion', 'entero', '3'::jsonb, 1, 5, null, 'municipalidad', null),
  ('opinion.ventana_semanas', 'entero', '4'::jsonb, 2, 12, null, 'municipalidad', null),
  ('panel.nota_rechazo_max_caracteres', 'entero', '280'::jsonb, 0, 500, null, 'municipalidad', 'solo_bajar'),
  ('panel.punto_sin_fotos_dias', 'entero', '14'::jsonb, 7, 60, null, 'municipalidad', null),
  ('panel.respuesta_max_caracteres', 'entero', '1000'::jsonb, 280, 2000, null, 'municipalidad', 'solo_bajar'),
  ('panel.sesion_inactividad_min', 'entero', '30'::jsonb, 5, 30, null, 'municipalidad', 'solo_bajar'),
  ('panel.sesion_max_horas', 'entero', '12'::jsonb, 1, 12, null, 'municipalidad', 'solo_bajar'),
  ('propuesta.atrasada_dias', 'entero', '7'::jsonb, 3, 14, null, 'municipalidad', null),
  ('propuesta.codigo_consulta_dias', 'entero', '90'::jsonb, 30, 180, null, 'municipalidad', 'solo_bajar'),
  ('propuesta.cupo_retencion_semanas', 'entero', '2'::jsonb, 1, 2, null, 'instalacion', 'solo_bajar'),
  ('propuesta.distancia_max_m', 'entero', '300'::jsonb, 100, 1000, null, 'obra', null),
  ('propuesta.duplicado_distancia_m', 'entero', '15'::jsonb, 5, 50, null, 'municipalidad', null),
  ('propuesta.duplicado_rumbo_grados', 'entero', '30'::jsonb, 10, 90, null, 'municipalidad', null),
  ('propuesta.motivo_max_caracteres', 'entero', '200'::jsonb, 100, 500, null, 'municipalidad', 'solo_bajar'),
  ('propuesta.por_telefono_obra_semana', 'entero', '1'::jsonb, 1, 3, null, 'municipalidad', null),
  ('publica.actualizacion_max_min', 'entero', '5'::jsonb, 1, 15, null, 'instalacion', null),
  ('publica.ampliada_ancho_px', 'entero', '1280'::jsonb, 1280, 1280, null, 'solo_codigo', null),
  ('publica.racha_min_semanas', 'entero', '2'::jsonb, 2, 12, null, 'municipalidad', null),
  ('publica.reducida_ancho_px', 'entero', '480'::jsonb, 480, 480, null, 'solo_codigo', null),
  ('publica.reducidas_por_corrida', 'entero', '200'::jsonb, 50, 500, null, 'instalacion', null),
  ('publica.webp_calidad', 'entero', '70'::jsonb, 70, 70, null, 'solo_codigo', null),
  ('punto.nombre_max_caracteres', 'entero', '60'::jsonb, 30, 80, null, 'solo_codigo', null),
  ('webhook.reintentos_max_horas', 'entero', '24'::jsonb, 1, 72, null, 'municipalidad', null),
  ('webhook.rotacion_secreto_horas', 'entero', '24'::jsonb, 1, 72, null, 'municipalidad', null),
  ('webhook.timeout_envio_seg', 'entero', '10'::jsonb, 2, 10, null, 'instalacion', null),
  ('webhook.tolerancia_marca_tiempo_min', 'entero', '5'::jsonb, 1, 10, null, 'instalacion', 'solo_bajar')
on conflict (clave) do update set
  tipo = excluded.tipo,
  valor = excluded.valor,
  minimo = excluded.minimo,
  maximo = excluded.maximo,
  permitidos = excluded.permitidos,
  cambia_desde = excluded.cambia_desde,
  privacidad = excluded.privacidad;

-- parametro_vigente no se vuelve a crear aquí: la última versión (20261219002100) también lee
-- valores_parametro y esta migración no debe pisarla.

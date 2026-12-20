-- 009 T029 (migración 7 de 7; data-model.md «Reinicio de la demostración», research.md D-145):
-- nueva versión de `reiniciar_demostracion()`. Es el cuerpo de 20261219006800_api_reinicio_demo.sql
-- con el borrado explícito de los `valores_parametro` de la demostración (municipalidad, obras y
-- puntos: todas llevan `municipalidad_id`) y su siembra de configuración. Nunca toca las filas del
-- nivel instalación (`municipalidad_id` nulo), `paises` ni `valores_pais`. La semilla de
-- configuración de la demostración no fija valores propios hoy: el reinicio quita los que las
-- visitas hayan puesto y rigen los heredados. Sin privilegios de dueño; `execute` solo para
-- `service_role`.

create or replace function public.reiniciar_demostracion() returns integer
  language plpgsql
  set search_path = ''
as $$
declare
  demo_id uuid;
  total integer := 0;
  borradas integer := 0;
  radio_defecto smallint;
begin
  select m.id into demo_id
    from public.municipalidades m
   where m.es_demostracion
   limit 1;

  if demo_id is null then
    return 0;
  end if;

  -- 008: envíos, suscripciones, avisos, cargas CSV y claves de API de la demostración, antes de
  -- `eventos_salida` (los envíos la referencian) y de los puntos (los avisos los referencian).
  delete from public.envios_webhook
   where municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.suscripciones_webhook
   where municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.avisos_punto_sin_fotos a
   using public.puntos_foto p, public.obras o
   where a.punto_id = p.id
     and p.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.cargas_csv
   where municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.claves_api
   where municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.eventos_salida
   where municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.respuestas re
   using public.obras o
   where re.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.huellas_opinion h
   using public.opiniones op, public.obras o
   where h.opinion_id = op.id
     and op.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.opiniones op
   using public.obras o
   where op.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.grupos_sospechosos g
   using public.puntos_foto p, public.obras o
   where g.punto_id = p.id
     and p.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  -- 007: la instantánea pública y las versiones livianas de la demostración, antes de `capturas`.
  delete from public.instantaneas_publicas ip
   using public.obras o
   where ip.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.versiones_reducidas vr
   using public.capturas c, public.puntos_foto p, public.obras o
   where vr.captura_id = c.id
     and c.punto_id = p.id
     and p.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.capturas c
   using public.puntos_foto p, public.obras o
   where c.punto_id = p.id
     and p.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  -- 005: propuestas de puntos, sus cupos semanales y el máximo por obra de la demostración.
  delete from public.cupos_propuesta cp
   using public.obras o
   where cp.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.propuestas_punto pr
   using public.obras o
   where pr.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  -- 006: casos (cascada a borradores y respuestas), preguntas frecuentes, palabras clave, fichas y
  -- consumo de IA de la demostración. Antes de las obras que referencian.
  delete from public.casos c
   using public.obras o
   where c.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.preguntas_frecuentes pf
   using public.obras o
   where pf.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.fichas_obra f
   using public.obras o
   where f.obra_id = o.id
     and o.municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.palabras_clave
   where municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.consumo_ia
   where municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  -- 009 D-145: valores de la municipalidad, sus obras y sus puntos. Nunca el nivel instalación.
  delete from public.valores_parametro
   where nivel <> 'instalacion'
     and municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.auditoria
   where municipalidad_id = demo_id;
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.roles_funcionario r
   where r.municipalidad_id = demo_id
     and not exists (
       select 1
         from public.funcionarios f
        where f.id = r.funcionario_id
          and f.municipalidad_id = demo_id
          and (f.es_cuenta_demostracion or f.es_funcionario_prueba)
     );
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.actividad_panel a
   where exists (
     select 1
       from public.funcionarios f
      where f.id = a.funcionario_id
        and f.municipalidad_id = demo_id
        and not f.es_cuenta_demostracion
        and not f.es_funcionario_prueba
   );
  get diagnostics borradas = row_count;
  total := total + borradas;

  delete from public.funcionarios
   where municipalidad_id = demo_id
     and not es_cuenta_demostracion
     and not es_funcionario_prueba;
  get diagnostics borradas = row_count;
  total := total + borradas;

  if demo_id = 'd0000000-0000-4000-8000-000000000001' then
    delete from public.puntos_foto p
     using public.obras o
     where p.obra_id = o.id
       and o.municipalidad_id = demo_id
       and p.id not in (
         'd0000000-0000-4000-8000-000000000021',
         'd0000000-0000-4000-8000-000000000022',
         'd0000000-0000-4000-8000-000000000023'
       );
    get diagnostics borradas = row_count;
    total := total + borradas;

    delete from public.obras
     where municipalidad_id = demo_id
       and id <> 'd0000000-0000-4000-8000-000000000011';
    get diagnostics borradas = row_count;
    total := total + borradas;

    delete from public.temas
     where municipalidad_id = demo_id
       and id not in (
         'd0000000-0000-4000-8000-000000000041',
         'd0000000-0000-4000-8000-000000000042',
         'd0000000-0000-4000-8000-000000000043',
         'd0000000-0000-4000-8000-000000000044',
         'd0000000-0000-4000-8000-000000000045',
         'd0000000-0000-4000-8000-000000000046',
         'd0000000-0000-4000-8000-000000000047',
         'd0000000-0000-4000-8000-000000000048'
       );
    get diagnostics borradas = row_count;
    total := total + borradas;

    update public.municipalidades
       set nombre = 'Municipalidad de Demostración',
           publicar_en_ingles = true
     where id = demo_id;

    insert into public.obras (id, municipalidad_id, cui, nombre, estado, origen_carga)
    values ('d0000000-0000-4000-8000-000000000011', demo_id, 'DEMO-0001', 'Parque de demostración', 'activa', 'semilla')
    on conflict (id) do update set
      cui = excluded.cui,
      nombre = excluded.nombre,
      estado = excluded.estado,
      version = 1,
      hash_contenido = null,
      ultima_carga_en = null,
      origen_carga = 'semilla';

    select (d.valor #>> '{}')::smallint into radio_defecto
      from public.parametros_defecto d
     where d.clave = 'captura.radio_validacion_m';

    insert into public.puntos_foto
      (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
    values
      ('d0000000-0000-4000-8000-000000000021', 'd0000000-0000-4000-8000-000000000011',
       'K7MPQ2RX', 'Entrada principal del parque', -12.100000, -77.030000, radio_defecto, 45, 0, 'activo'),
      ('d0000000-0000-4000-8000-000000000022', 'd0000000-0000-4000-8000-000000000011',
       'H4TWN8CE', 'Zona de juegos', -12.100400, -77.029600, radio_defecto, 180, -5, 'activo'),
      ('d0000000-0000-4000-8000-000000000023', 'd0000000-0000-4000-8000-000000000011',
       'Z3VFB6JY', 'Esquina del vivero', -12.100800, -77.030400, radio_defecto, 270, 0, 'inactivo')
    on conflict (id) do update set
      codigo = excluded.codigo,
      nombre_publico = excluded.nombre_publico,
      lat = excluded.lat,
      lng = excluded.lng,
      radio_m = excluded.radio_m,
      rumbo_ref = excluded.rumbo_ref,
      inclinacion_ref = excluded.inclinacion_ref,
      estado = excluded.estado;

    insert into public.capturas
      (id, punto_id, capturada_en, enviada_en, modo_guia, id_anonimo_dia, estado, objeto)
    values
      ('d0000000-0000-4000-8000-000000000031', 'd0000000-0000-4000-8000-000000000021',
       '2026-12-01 10:00:00-05', '2026-12-01 10:00:05-05', 'sin_silueta',
       'demostracion-demostracion-demostracion-demo', 'aprobada',
       'aprobadas/d0000000-0000-4000-8000-000000000031.webp')
    on conflict (id) do update set
      estado = excluded.estado,
      objeto = excluded.objeto;

    update public.puntos_foto
       set foto_referencia_id = 'd0000000-0000-4000-8000-000000000031'
     where id = 'd0000000-0000-4000-8000-000000000021';

    insert into public.temas (id, municipalidad_id, texto_es, texto_en, orden, estado) values
      ('d0000000-0000-4000-8000-000000000041', demo_id, 'Polvo', 'Dust', 1, 'activo'),
      ('d0000000-0000-4000-8000-000000000042', demo_id, 'Ruido', 'Noise', 2, 'activo'),
      ('d0000000-0000-4000-8000-000000000043', demo_id, 'Tránsito', 'Traffic', 3, 'activo'),
      ('d0000000-0000-4000-8000-000000000044', demo_id, 'Seguridad', 'Safety', 4, 'activo'),
      ('d0000000-0000-4000-8000-000000000045', demo_id, 'Limpieza', 'Cleanliness', 5, 'activo'),
      ('d0000000-0000-4000-8000-000000000046', demo_id, 'Horario de trabajo', 'Working hours', 6, 'activo'),
      ('d0000000-0000-4000-8000-000000000047', demo_id, 'Avance', 'Progress', 7, 'activo'),
      ('d0000000-0000-4000-8000-000000000048', demo_id, 'Accesibilidad', 'Accessibility', 8, 'activo')
    on conflict (id) do update set
      texto_es = excluded.texto_es,
      texto_en = excluded.texto_en,
      orden = excluded.orden,
      estado = excluded.estado;

    -- 006: ficha, casos, respuestas, palabras clave y preguntas frecuentes de demostración. Los
    -- códigos DMXA23456789 a DMXH23456789 (alfabeto del dominio) están en `tests/db/README.md`.
    insert into public.fichas_obra
      (obra_id, que_se_construye, ejecutor, monto, moneda, plazo_inicio, plazo_fin, avance_pct, fuente, datos_al)
    values
      ('d0000000-0000-4000-8000-000000000011',
       'Mejoramiento del parque de ejemplo: veredas, áreas verdes y juegos infantiles',
       'Consorcio Ejemplo S. A. (demostración)', 1250000.00, 'PEN',
       date '2026-03-01', date '2027-02-28', 42.50,
       'Datos de demostración', timestamptz '2026-12-01 12:00:00+00')
    on conflict (obra_id) do nothing;

    insert into public.palabras_clave (id, municipalidad_id, termino, idioma, tipo, creado_por)
    values
      ('d0000000-0000-4000-8000-0000000000b1', demo_id, 'zanja abierta', 'es', 'peligro', 'semilla'),
      ('d0000000-0000-4000-8000-0000000000b2', demo_id, 'pidieron plata', 'es', 'sensible', 'semilla')
    on conflict (id) do nothing;

    insert into public.casos
      (id, obra_id, codigo_hash, via, pregunta, idioma, marca, barrera, requiere_persona, estado,
       motivo_archivo, ultima_respuesta_en)
    select v.id::uuid,
           'd0000000-0000-4000-8000-000000000011',
           rtrim(translate(encode(sha256(
             convert_to('codigo-caso', 'UTF8') || '\x00'::bytea || convert_to(v.codigo, 'UTF8')
           ), 'base64'), '+/', '-_'), '='),
           v.via, v.pregunta, v.idioma, v.marca, v.barrera, v.requiere_persona, v.estado,
           v.motivo_archivo, v.ultima_respuesta_en
      from (values
        ('d0000000-0000-4000-8000-0000000000c1', 'DMXA23456789', 'consulta', '¿Cuándo terminan las obras del parque?', 'es', null, null, false, 'abierto', null, null::timestamptz),
        ('d0000000-0000-4000-8000-0000000000c2', 'DMXB23456789', 'consulta', '¿Quién es la empresa que ejecuta la obra?', 'es', null, null, false, 'en_revision', null, null),
        ('d0000000-0000-4000-8000-0000000000c3', 'DMXC23456789', 'consulta', 'When will the sidewalks be finished?', 'en', null, null, false, 'respondido', null, now() - interval '2 days'),
        ('d0000000-0000-4000-8000-0000000000c4', 'DMXD23456789', 'consulta', 'Mi pared tiene grietas desde que empezó la obra', 'es', 'sensible', 'lista', true, 'atencion_personal', null, null),
        ('d0000000-0000-4000-8000-0000000000c5', 'DMXE23456789', 'consulta', '¿Habrá juegos para niños pequeños?', 'es', null, null, false, 'cerrado', null, now() - interval '20 days'),
        ('d0000000-0000-4000-8000-0000000000c6', 'DMXF23456789', 'consulta', 'Pregunta de prueba sin relación con la obra', 'es', null, null, false, 'archivado', 'fuera_de_tema', null),
        ('d0000000-0000-4000-8000-0000000000c7', 'DMXG23456789', 'denuncia', 'Quiero denunciar un cobro indebido', 'es', null, 'boton', true, 'atencion_personal', null, null),
        ('d0000000-0000-4000-8000-0000000000c8', 'DMXH23456789', 'emergencia', 'Hay una zanja abierta sin señal', 'es', 'peligro', 'boton', true, 'atencion_personal', null, null)
      ) as v(id, codigo, via, pregunta, idioma, marca, barrera, requiere_persona, estado, motivo_archivo, ultima_respuesta_en)
    on conflict (id) do nothing;

    insert into public.respuestas_caso (id, caso_id, texto, idioma, origen, aprobada_por)
    values
      ('d0000000-0000-4000-8000-0000000000d1', 'd0000000-0000-4000-8000-0000000000c3',
       'According to the official sheet, the sidewalks are scheduled to finish before the end of the works period.',
       'en', 'persona', 'semilla'),
      ('d0000000-0000-4000-8000-0000000000d2', 'd0000000-0000-4000-8000-0000000000c5',
       'Sí: el proyecto incluye una zona de juegos para niños pequeños.',
       'es', 'persona', 'semilla')
    on conflict (id) do nothing;

    insert into public.preguntas_frecuentes
      (id, obra_id, pregunta_es, respuesta_es, pregunta_en, respuesta_en, texto_en_estado,
       texto_en_aprobado_por, estado, publicada_por)
    values
      ('d0000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-000000000011',
       '¿Cuánto dura la obra?', 'La ficha oficial indica un plazo de doce meses.',
       'How long does the work last?', 'The official sheet states a twelve-month period.',
       'aprobada', 'semilla', 'publicada', 'semilla'),
      ('d0000000-0000-4000-8000-0000000000e2', 'd0000000-0000-4000-8000-000000000011',
       '¿Dónde presento un reclamo?', 'En la mesa de partes de la municipalidad.',
       null, null, 'ausente', null, 'publicada', 'semilla')
    on conflict (id) do nothing;

    -- 007: diez semanas de fotos aprobadas con sus versiones livianas de clave fija.
    perform public.sembrar_fotos_demostracion();
  end if;

  return total;
end;
$$;

revoke all on function public.reiniciar_demostracion() from public, anon, authenticated;
grant execute on function public.reiniciar_demostracion() to service_role;

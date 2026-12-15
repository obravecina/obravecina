-- Revisión del PR #12: las secuencias de las tablas del servidor tampoco quedan al alcance de anon
-- ni de authenticated, aunque los privilegios por defecto del entorno cambien. Hoy la única es la
-- de `cron_llamadas.id`; `claves_rotativas` y `cron_tareas` no tienen secuencia. Una tabla nueva
-- solo de service_role con identidad revoca su secuencia en su propia migración, y
-- tests/db/registro_cron.test.sql verifica que ninguna secuencia de public quede abierta.

revoke all on sequence public.cron_llamadas_id_seq from public, anon, authenticated;
grant usage, select on sequence public.cron_llamadas_id_seq to service_role;

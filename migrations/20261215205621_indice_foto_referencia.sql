-- Índice de la clave foránea `puntos_foto_foto_referencia_fk` (T043), que pidió
-- `local db lint` (unindexed_foreign_keys): sin él, borrar o cambiar una captura recorre toda la
-- tabla de puntos. Parcial, porque la mayoría de los puntos no tiene foto de referencia.
create index puntos_foto_foto_referencia_idx
  on public.puntos_foto (foto_referencia_id)
  where foto_referencia_id is not null;

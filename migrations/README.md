# Migraciones

Migraciones SQL de PostgreSQL. Reglas (constitución, III y XI):

- Toda tabla tiene row-level security, con una política por operación y rol.
- Las políticas usan `(select auth.uid())`. Nada de `SECURITY DEFINER`.
- El rol anónimo nunca escribe directamente en tablas.
- Cada migración es compatible con la versión anterior.

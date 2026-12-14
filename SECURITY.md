# Política de seguridad

## Reportar una vulnerabilidad

No abras un issue público. Usa el reporte privado de GitHub:
pestaña **Security** → **Report a vulnerability**.

Incluye los pasos para reproducir el problema, el impacto que esperas y la versión o el commit.
Respondemos el reporte en un máximo de 5 días hábiles.

## Alcance

- La PWA (`apps/web`), la API (`server`), los paquetes (`packages/*`) y las migraciones.
- Las fotos de vecinos: cualquier forma de saltarse el difuminado de caras y placas, o de
  recuperar metadatos EXIF o la ubicación de quien envió la foto, es una vulnerabilidad grave.
- Las políticas de row-level security y los permisos del servidor.

## Lo que hacemos

- Meta de verificación: OWASP ASVS 5.0 nivel 2.
- Ningún secreto en el repositorio. El CI corre gitleaks y revisión de dependencias.
- Tratamiento de datos personales conforme a la Ley 29733.

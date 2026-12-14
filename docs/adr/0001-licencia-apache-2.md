# 0001. Licencia Apache-2.0

- Estado: aceptada
- Fecha: 2026-12-14

## Contexto

ObraVecina es un plug-in que cualquier municipalidad debe poder adoptar, adaptar y desplegar en su
propia nube sin pedir permiso. Quien contribuye código debe tener claro qué derechos cede, y quien
adopta el proyecto necesita protección frente a reclamos de patentes.

## Decisión

Publicamos todo el código bajo la licencia Apache-2.0. Cada paquete declara `"license":
"Apache-2.0"` y el texto oficial está en `LICENSE`.

## Consecuencias

- Incluye una concesión explícita de patentes, que las licencias MIT y BSD no tienen.
- Permite uso comercial y redistribución; los cambios no tienen que publicarse (no es copyleft).
- La revisión de dependencias del CI rechaza licencias GPL-3.0 y AGPL-3.0, que no se pueden
  redistribuir bajo Apache-2.0 sin imponer sus condiciones.

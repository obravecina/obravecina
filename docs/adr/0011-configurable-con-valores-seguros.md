# 0011. Configurable con valores seguros

- Estado: aceptada
- Fecha: 2026-12-14
- Enmienda: constitución 3.3.0, principio XIII (nuevo) y aclaraciones a los principios I y II

## Contexto

Las especificaciones 001 a 008 fijan muchos números de comportamiento: 24 horas para la foto
pendiente, 2048 píxeles, 14 días para cerrar un caso, 48 horas para la huella de red, 300 metros
de radio, 10 opiniones para publicar, 5 años de auditoría, entre otros. Cada municipalidad, y
cada país donde se instale el plug-in, puede necesitar otros valores. Si cada número queda
repartido en el código, cambiarlo exige un despliegue y nadie puede ver qué valor rige ni por qué.

Al mismo tiempo, una configuración mal puesta no puede quitar protecciones: un plazo de
conservación más largo o un umbral de publicación más bajo debilitaría los principios I a V.

## Decisión

- **Catálogo único** en `packages/domain`, sin dependencias de nube. Cada parámetro tiene clave,
  tipo, valor por defecto, rango permitido, nivel mínimo que lo puede cambiar, sentido seguro
  (si aplica) y textos en español e inglés.
- **Herencia por niveles:** código → país → instalación → municipalidad → obra o punto. Cada
  nivel solo elige dentro del rango que le deja el nivel de arriba. El valor efectivo es el del
  nivel más bajo que lo fijó.
- **Sentido seguro:** los parámetros que protegen los principios I a V tienen un sentido
  (por ejemplo, "solo bajar" para un plazo de conservación o "solo subir" para el mínimo de
  opiniones). Ningún nivel puede moverlos en contra de ese sentido respecto del valor por
  defecto del código.
- **Auditoría y aplicación:** cada cambio queda en la auditoría con quién, cuándo, valor anterior
  y nuevo. El nuevo valor se aplica desde la siguiente acción; no cambia lo ya ocurrido.
- Los perfiles de país son archivos versionados en el repositorio y cambian solo por pull
  request. Los valores de instalación, municipalidad, obra y punto viven en una tabla con RLS.

### Aclaraciones a los principios I y II

La configuración necesita un rol que la administre y perfiles de país. Para que eso no abra
huecos, la misma enmienda 3.3.0 aclara dos principios. Las dos aclaraciones solo agregan;
no quitan ni debilitan nada de los principios I a V.

- **Principio I:** la ley de datos es la del país donde se instala, que nombra su perfil de
  país. En Perú sigue siendo la Ley 29733.
- **Principio II:** además de los funcionarios, inicia sesión el rol de operación de la
  instalación, fuera de toda municipalidad, con doble factor siempre, sin la excepción de
  demostración y sin acceso a lo que escriben o fotografían los vecinos. La marca de
  demostración se pone solo al crear la municipalidad, con datos de demostración, y no se
  puede poner ni quitar después: así ningún operador puede quitarle el doble factor a una
  municipalidad real.

## Consecuencias

- Las especificaciones citan la clave del catálogo en lugar del número. El número por defecto
  sigue documentado en el catálogo.
- Las pruebas verifican el rango y el sentido seguro de cada parámetro, además de su efecto.
- Agregar un parámetro es un cambio de código revisado por pull request; cambiar su valor dentro
  del rango no lo es.
- Los detalles (roles, pantallas, inventario de parámetros) están en la especificación 009.

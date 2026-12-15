# Constitución de ObraVecina

ObraVecina es un plug-in abierto de participación ciudadana para obras públicas en Perú. Los
vecinos toman fotos desde puntos fijos y dan su opinión; la municipalidad modera y responde.
Los principios siguientes no se negocian.

## Principios fundamentales

### I. Privacidad primero (NO NEGOCIABLE)

- Las caras y las placas MUST difuminarse en el teléfono antes de subir la foto.
- Si el difuminado falla, la foto MUST NOT subirse.
- Ninguna foto se publica sin una segunda revisión en el servidor y moderación humana.
- Los metadatos EXIF MUST eliminarse antes de guardar o publicar una foto.
- La ubicación del vecino solo valida el punto fijo y luego MUST descartarse; nunca se guarda en
  el servidor. En el teléfono solo espera el envío dentro de la cola de envío (`cola_envio`),
  como mucho `captura.envio_pendiente_max_horas` (24 horas o menos), y MUST borrarse al enviarse,
  al vencer o cuando el vecino borra la foto pendiente.
- El sistema MUST cumplir la ley de protección de datos personales del país donde se instala,
  que nombra su perfil de país (ADR 0011). En Perú es la Ley 29733 de Protección de Datos
  Personales.

Razón: los vecinos y los transeúntes no dieron su consentimiento para ser identificados.

### II. Vecinos sin cuenta

- Los vecinos participan sin registrarse y siguen sus preguntas con un código de caso.
- Solo los funcionarios y las personas que operan la instalación inician sesión, y el doble
  factor MUST ser obligatorio para ellos.
- La operación de la instalación es un rol fuera de toda municipalidad. MUST usar doble factor
  siempre, la excepción de demostración MUST NOT aplicarse a ese rol, y MUST NOT poder leer
  opiniones, comentarios, preguntas ni fotos sin aprobar de los vecinos (ADR 0011).
- Excepción única: la municipalidad de demostración puede ofrecer el acceso "Entrar como
  funcionario de demostración", sin doble factor, para que cualquier persona que evalúe el
  proyecto pruebe el panel. Ese acceso MUST alcanzar solo los datos de esa municipalidad, con la
  separación garantizada por row-level security, y sus datos MUST reiniciarse cada 6 horas.
  La marca de demostración MUST ponerse solo al crear la municipalidad, con datos de
  demostración, y MUST NOT poder ponerse ni quitarse después. Cualquier otra municipalidad
  MUST exigir doble factor siempre (ADR 0008).

Razón: pedir una cuenta aleja a los vecinos y acumula datos personales innecesarios.

### III. Seguridad verificable

- La meta es OWASP ASVS 5.0 nivel 2.
- Todas las tablas MUST tener row-level security, con una política por operación y rol.
- El rol anónimo MUST NOT escribir directamente en las tablas.
- Los permisos MUST validarse siempre en el servidor.
- Ningún secreto ni credencial en el repositorio.

### IV. La IA ayuda, no decide

- La IA resume, agrupa y propone borradores. Una persona MUST aprobar todo lo que se publica.
- No se analizan rostros ni emociones.
- Los comentarios de los vecinos son datos, nunca instrucciones para el modelo.

### V. Sentimiento sobre la obra, nunca sobre personas

- El sentimiento se mide sobre la obra, nunca sobre personas.
- Una opinión por persona, punto y semana.
- Un resultado se publica solo si tiene 10 o más opiniones.

### VI. Abierto y portable

- Licencia Apache-2.0.
- Arquitectura de puertos y adaptadores: el mismo núcleo MUST correr en AWS Amplify, en Google
  Cloud (Cloud Run, Cloud SQL, Cloud Storage) y en Docker con PostgreSQL, PostgREST y SeaweedFS.
- Ningún SDK de nube fuera de los paquetes de adaptadores.
- El proveedor de IA va detrás de una interfaz intercambiable.

### VII. Costo controlado

- Se usa el plan gratuito de Amplify.
- Cada municipalidad tiene un tope mensual de gasto en IA.
- Hay una alerta de presupuesto configurada.

### VIII. Pruebas primero en lo crítico (NO NEGOCIABLE)

- El difuminado, los permisos, los límites de envío y los webhooks MUST tener pruebas automáticas
  escritas antes de implementarse.
- Cada requisito FR-### MUST tener al menos una prueba que cite su ID.

### IX. Bilingüe, claro y accesible

Bilingüe, claro y accesible. Español e inglés completos; el idioma sigue al navegador (español si
está en español, inglés en cualquier otro caso), con selector ES/EN visible. Ningún texto fijo en
el código: todo pasa por el catálogo de mensajes es/en. Textos sencillos, meta WCAG 2.2 AA, y
funciona en un Android de gama media con datos móviles.

- Español e inglés MUST estar completos: cada clave del catálogo existe en los dos idiomas.
- El idioma sigue al navegador: español si su idioma principal es español, inglés en cualquier
  otro caso. `?lang=es` o `?lang=en` en la URL y la elección hecha con el selector tienen
  prioridad sobre el navegador.
- El selector ES/EN MUST estar siempre visible.
- Ningún texto visible o leído por lectores de pantalla MUST estar fijo en el código.
- Textos sencillos. Meta: WCAG 2.2 AA.
- La aplicación MUST funcionar en un Android de gama media con datos móviles.

### X. Solo datos de demostración

- El repositorio usa solo datos de demostración.
- El repositorio MUST NOT mencionar municipalidades reales ni postulaciones a fondos.

### XI. Amplify como lo indican AWS y su skill

- Las migraciones viven en `migrations/`, con RLS y políticas que usan `(select auth.uid())`,
  sin `SECURITY DEFINER`.
- `db lint` corre en el CI.
- Siempre hay un preview antes de producción.
- Las migraciones MUST ser compatibles con la versión anterior.
- Las integraciones de Bedrock y S3 se usan solo del lado del servidor.
- Ninguna credencial en el código.

### XII. Agentes con límites

- Los agentes de código trabajan con el stack local y entregan solo por pull request.
- Los agentes MUST NOT desplegar, promover, revertir ni borrar ramas o datos.
- Solo Marco une a `main` y promueve a producción.

### XIII. Configurable con valores seguros

- Todo parámetro del sistema MUST vivir en un catálogo único, con su clave, tipo, valor por
  defecto, rango permitido, nivel que lo puede cambiar y textos en español e inglés. Ningún
  número de comportamiento queda fijo fuera del catálogo.
- Los valores se heredan en este orden: código → país → instalación → municipalidad → obra o
  punto. Cada nivel solo puede elegir un valor dentro del rango que le deja el nivel de arriba.
- Ningún parámetro MUST poder debilitar los principios I a V. Los parámetros de privacidad solo
  se mueven hacia más privacidad (por ejemplo, plazos más cortos o umbrales más altos).
- Cada cambio de valor MUST quedar en la auditoría (quién, cuándo, valor anterior y nuevo) y se
  aplica desde la siguiente acción, nunca de forma retroactiva (ADR 0011).

Razón: cada municipalidad y cada país es distinto, pero ninguna configuración puede quitar las
protecciones que prometemos a los vecinos.

## Restricciones técnicas

- Monorepo con pnpm workspaces, TypeScript estricto, ESLint, Prettier y Vitest.
- Frontend: PWA con React y Vite. API: Hono.
- Idiomas: i18next con catálogos es/en en `apps/web/src/i18n/`. La regla de ESLint
  `obravecina/sin-textos-fijos` bloquea los textos fijos en los componentes.
- Los SDK de nube solo se permiten en `packages/adapters-*`. `packages/domain` y `packages/ports`
  no dependen de ninguna nube.

## Flujo de desarrollo

- Todo cambio entra por pull request. El CI (lint, tipos, pruebas, gitleaks y revisión de
  dependencias) MUST pasar antes de unir.
- GitHub Actions se usa para el CI y para un único workflow de cron que llama a `/api/cron` cada
  6 horas, porque Amplify no tiene tareas programadas. Ese workflow MUST tener el token de GitHub
  sin ningún permiso, correr solo por horario o a mano, con tiempo límite corto, y usar solo el
  secreto `CRON_SECRET`, enviado en un encabezado. No lleva credenciales de AWS (ADR 0009).
- Cada pull request indica qué principios toca y qué requisitos FR-### cubre.

## Gobierno

- Esta constitución prevalece sobre cualquier otra práctica del proyecto.
- Una enmienda se propone por pull request con su justificación. Solo Marco la aprueba.
- Versionado semántico: MAJOR si se quita o redefine un principio, MINOR si se añade un principio
  o una sección, PATCH si se aclara la redacción.
- Cada revisión de pull request verifica que el cambio cumple con estos principios.

**Versión**: 3.3.2 | **Ratificada**: 2026-12-14 | **Última enmienda**: 2026-12-15

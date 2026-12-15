# 0010. Bedrock con el perfil de inferencia geográfico de EE. UU.

- Estado: aceptada
- Fecha: 2026-12-14
- Relacionada: especificación 001, research.md D-10

## Contexto

La IA de ObraVecina (borradores de respuesta, traducción y agrupación) usa Amazon Nova en Amazon
Bedrock, detrás del puerto `LlmProvider`. El proyecto vive en `us-east-2`, y las reglas del
proyecto prohíben las acciones entre regiones.

En `us-east-2`, Amazon Nova 2 Lite solo se puede llamar por un perfil de inferencia entre
regiones, no bajo demanda en la región. Hay dos tipos de perfil:

- **Geográfico de EE. UU.** (`us.amazon.nova-2-lite-v1:0`): la llamada se hace en `us-east-2` y
  Bedrock puede procesarla en otra región de EE. UU.
- **Global** (`global.*`): Bedrock puede procesarla en cualquier región comercial del mundo.

## Decisión

- **Permitido:** el perfil geográfico de EE. UU. `us.amazon.nova-2-lite-v1:0`, llamado siempre
  desde `us-east-2`. La integración `bedrock` de Amplify se fija a ese perfil (`--arn` del perfil
  de inferencia en `us-east-2`).
- **Prohibido:** cualquier perfil `global.*`, y crear recursos de Bedrock en otra región.
- La regla queda en `CLAUDE.md`, en "Preferencias de AWS", fuera del bloque de reglas del
  Toolkit, como excepción acotada a la regla general de no hacer acciones entre regiones.
- El adaptador `adapters-aws` rechaza al arrancar un identificador de modelo que empiece con
  `global.`, con una prueba que lo verifica.

## Consecuencias

- Los textos que se envían a la IA pueden procesarse en otra región de EE. UU., pero nunca fuera
  de EE. UU. Bedrock no guarda esos textos ni los usa para entrenar. Los datos guardados
  (base de datos y fotos) siguen solo en `us-east-2`.
- A la IA solo llegan textos ya filtrados de nombres, DNI y teléfonos (principio IV y
  especificación 003), nunca fotos ni ubicaciones.
- Esto se menciona en el aviso de privacidad (transferencia a EE. UU. para el procesamiento).
- Si Nova 2 Lite pasa a estar disponible bajo demanda en `us-east-2`, se cambia al modelo de la
  región y se actualiza este ADR.
- Antes de conectar la integración se confirma, sin crear recursos, que el perfil existe en
  `us-east-2` (`aws bedrock list-inference-profiles --region us-east-2`).

# 0008. Acceso de demostración al panel sin doble factor

- Estado: aceptada
- Fecha: 2026-12-14
- Enmienda: constitución 3.1.0, principio II

## Contexto

El principio II exige doble factor para todo funcionario que inicia sesión. Quien evalúa el
proyecto necesita probar el panel municipal completo (moderar, responder, ver la auditoría) en
pocos segundos, sin crear una cuenta ni configurar una aplicación de autenticación. Sin un acceso
de demostración, el panel, que es la mitad del producto, no se puede probar sin ayuda.

## Decisión

- **Un botón "Entrar como funcionario de demostración"** en la pantalla de inicio de sesión. Abre
  sin contraseña ni doble factor el panel de la municipalidad marcada como demostración, y solo
  de ella. El panel muestra siempre el aviso "Modo demostración: los datos se reinician cada 6
  horas".
- **Aislamiento por row-level security.** La sesión de demostración solo puede leer y escribir
  filas de la municipalidad de demostración. La separación no depende del código de la app: la
  garantizan las políticas de la base de datos, y se prueba con pgTAP.
- **Permisos recortados.** La sesión de demostración puede moderar, publicar respuestas y
  consultar la auditoría de su municipalidad. No puede invitar, dar de baja ni cambiar roles, ni
  enviar correos.
- **Reinicio cada 6 horas.** La tarea programada devuelve la municipalidad de demostración (y su
  auditoría) a su estado inicial. No toca ninguna otra municipalidad.
- **La marca de demostración** solo la pone la persona que opera la instalación, y el cambio queda
  en la auditoría.
- **Toda otra municipalidad exige doble factor siempre**, sin excepción ni configuración que lo
  desactive.

## Consecuencias

- Cualquier persona puede probar el panel en segundos.
- Cualquiera puede escribir en la demostración: lo que se escriba ahí puede ser inapropiado
  durante, como máximo, 6 horas. Se acepta, porque son solo datos de demostración y solo
  aparecen en el panel y en las páginas públicas de la municipalidad de demostración.
- El riesgo principal es que un error en las políticas abra datos de otra municipalidad. Las
  pruebas de aislamiento de la sesión de demostración se escriben primero (principio VIII) y
  bloquean el CI.
- Si alguna vez la excepción deja de hacer falta, se quita el botón y se retira la marca; la
  constitución vuelve a la regla sin excepción.

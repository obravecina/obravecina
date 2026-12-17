# Procedencia de las imágenes de prueba

Ninguna imagen de esta carpeta es una foto de una persona real (research.md D-39, principio X).

## `cara-sintetica.jpg`

- Qué es: retrato de una persona adulta generada. No corresponde a nadie real.
- Origen: `face.jpg` del repositorio público
  [freepik-company/ai-platform-e2e-fixtures](https://github.com/freepik-company/ai-platform-e2e-fixtures).
- SHA-256 del archivo original: `06ea0290f7d554b3661e9d5d5684cc2c6ade0557121af45ec20c879a2f7d091d`.
- Licencia declarada por ese repositorio: CC0. El retrato se generó con FLUX.1 [schnell]
  (Apache-2.0). Aquí solo se usa para comprobar que el detector cubre una cara.
- El archivo de esta carpeta es el mismo JPEG, sin cambios.

## Escenas compuestas

`escena-caras-y-placa.png`, `cara-25px-en-4000.png` y `entrada-con-exif.jpg` se arman con ese
retrato, un fondo plano y una placa dibujada (`京A D1234`). No hay fotos de calle ni de personas
reales. `entrada-con-exif.jpg` lleva metadatos EXIF de demostración para comprobar que la salida
no los conserva.

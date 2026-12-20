# Perfiles de país

Cada país es un archivo `config/paises/<código>.json` (ISO 3166-1 alfa-2, en minúsculas). Su forma
la fija `perfil-pais.schema.json`. Solo cambian por pull request. Perú (`pe.json`) viene incluido.

## Agregar un país

1. Crea `config/paises/<código>.json` con la ley de datos y el enlace a la política, los
   teléfonos de emergencia, el nombre y el patrón del identificador de obra, la zona horaria, el
   idioma, el detector de placas vigente y, si el país fija alguno, los valores de `parametros`.
2. Agrega los nombres de sus servicios de emergencia, en español y en inglés, bajo
   `paises.<código>.emergencias.<servicio>` en `apps/web/src/i18n/es.ts` y `en.ts`, y en
   `servicios` de `server/src/i18n/es.ts` y `en.ts`.
3. Corre `pnpm paises:validar`. Falla si un valor sale del rango del catálogo, si un parámetro de
   privacidad se mueve hacia menos privacidad o si el detector no es el vigente.
4. Corre `pnpm parametros:generar`. Reescribe la migración de `paises` y `valores_pais`, su prueba
   y el registro `packages/domain/src/datos/paises.json`. Como una migración aplicada no se edita,
   cambia `ARCHIVOS.paises` de `tools/parametros/generar-migracion.ts` por una migración nueva
   (`aws amplifygen3 local migration create`) antes de generar. `pnpm parametros:generar --check`
   corre en el CI.

No hace falta tocar `packages/`, `server/` ni `apps/` más allá de los textos del paso 2. La prueba
`tests/paises/perfil-nuevo.test.ts` agrega un país de demostración (`zz`) y lo comprueba de punta a punta.

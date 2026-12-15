# AWS

ObraVecina corre en AWS con el AWS Amplify nuevo (Gen 3), en `us-east-2` (principio XI).

- La infraestructura se describe en `amplify.jsonc`, en la raíz del repositorio, porque el CLI
  `aws amplifygen3` lo lee ahí. Esta carpeta no repite nada.
- El esquema de la base vive en `migrations/`, igual para todas las plataformas.
- El CLI de Amplify no crea buckets. El bucket de fotos y las integraciones se preparan con dos
  scripts que solo corre Marco. La guía completa está en
  [docs/despliegue-aws.md](../../docs/despliegue-aws.md).
  - `crear-bucket.sh <entorno> <perfil> [--verificar]`: crea o corrige el bucket privado del
    entorno con las plantillas de `politicas/` y las reglas de `s3-ciclo-de-vida.json`. Con
    `--verificar` solo lee y avisa de lo que no coincide.
  - `conectar-integraciones.sh <entorno> <perfil>`: conecta s3 y bedrock (ADR 0010).
  - `comun.sh`: funciones que usan los dos.
  - Los nombres de los recursos quedan en `.aws-local.env`, fuera de git.
- `s3-ciclo-de-vida.json`: reglas de respaldo del bucket de fotos (001/research.md D-08). Es la
  única fuente: `crear-bucket.sh` las aplica desde este archivo, sin copiarlas.
- Sin Terraform por ahora: Gen 3 solo tiene recursos de CloudFormation, y quitar el backend
  borra sus datos (ADR 0012).
- Ningún agente despliega, promueve, revierte ni borra (principio XII). Esas acciones las hace
  Marco.

Ver [docs/adaptadores.md](../../docs/adaptadores.md).

## Nube y tareas programadas (T078)

El servidor elige sus adaptadores con `OBRAVECINA_NUBE` (001/research.md D-05) y monta
`POST /api/cron` solo si tiene `CRON_SECRET` (ADR 0009). Sin `OBRAVECINA_NUBE` solo sirve
`/api/salud`. Si falta una variable que exige la nube, no monta `/api/v1` ni `/api/cron` y lo
avisa en el registro con el nombre de la variable, nunca con su valor. Los pasos son de Marco y se
aplican en el próximo despliegue de `preview`.

1. Revisar que el entorno ya tenga las variables de las integraciones (`AMPLIFY_BACKEND_URL`,
   `AMPLIFY_BACKEND_PUBLISHABLE_KEY`, `BUCKET_NAME`, `BUCKET_REGION`, `BEDROCK_REGION` y
   `BEDROCK_MODEL_ID`):

   ```bash
   aws amplifygen3 var list --all -e preview --profile obravecina
   ```

2. Elegir la nube `aws` y guardar el secreto del cron en el entorno y en GitHub Secrets, con el
   mismo valor y sin escribirlo en ningún archivo:

   ```bash
   aws amplifygen3 var set OBRAVECINA_NUBE aws -e preview --profile obravecina
   CRON_SECRET_VALOR="$(openssl rand -base64 32 | tr -d '\n')"
   printf %s "$CRON_SECRET_VALOR" | aws amplifygen3 var set CRON_SECRET --secret -e preview --profile obravecina
   printf %s "$CRON_SECRET_VALOR" | gh secret set CRON_SECRET --repo obravecina/obravecina
   unset CRON_SECRET_VALOR
   ```

3. Desplegar `preview` y comprobar que `/api/cron` responde 401 sin el secreto.
4. Solo después definir la variable `OBRAVECINA_URL` del repositorio: si `cron.yml` llama antes de
   que la ruta exista, cada corrida falla con 404.

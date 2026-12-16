# Adaptadores

ObraVecina usa puertos y adaptadores (constitución, principio VI; ADR 0002). El núcleo
(`packages/domain` y `packages/ports`) no conoce ninguna nube. Cada nube implementa los puertos en
su paquete `packages/adapters-*`, y `server/src/contenedor.ts` elige qué adaptador usa cada
puerto.

Esta guía explica cómo se elige un adaptador, cómo se agrega uno nuevo y cómo se describe la
infraestructura de cada plataforma. Las decisiones completas están en
[001/research.md](../specs/001-captura-guiada/research.md), D-05, D-10, D-14, D-18 y D-19.

## Elegir los adaptadores

`OBRAVECINA_NUBE` (`aws`, `gcp` o `local`) da el valor por defecto de todos los puertos. Cada
puerto puede elegir el suyo con su propia variable:

| Puerto                  | Variable               | Con `aws` | Con `gcp`     | Con `local`   | Otros valores  |
| ----------------------- | ---------------------- | --------- | ------------- | ------------- | -------------- |
| Repositorios (datos)    | `OBRAVECINA_DATOS`     | `amplify` | `postgrest`   | `postgrest`   |                |
| `AlmacenFotos`          | `OBRAVECINA_ARCHIVOS`  | `s3`      | `gcs`         | `seaweedfs`   |                |
| `LlmProvider`           | `OBRAVECINA_IA`        | `bedrock` | `vertex`      | `fija`        | `xai`          |
| `IdentidadFuncionarios` | `OBRAVECINA_IDENTIDAD` | `amplify` | `better-auth` | `better-auth` |                |
| `Notificador`           | `OBRAVECINA_CORREO`    | `nulo`    | `nulo`        | `consola`     | `ses` (piloto) |

Los repositorios incluyen `ProveedorClaves` (claves rotativas, D-07) y `RegistroCron` (llamadas y
tareas de `/api/cron`, ADR 0009): los da el mismo adaptador de datos.

Por ejemplo, datos, fotos e identidad en AWS y la IA en Vertex:

```bash
OBRAVECINA_NUBE=aws
OBRAVECINA_IA=vertex
```

Al arrancar, el contenedor revisa la combinación y no arranca si:

- un valor no existe;
- falta una variable que el adaptador necesita (el mensaje dice cuál, sin mostrar su valor);
- la identidad y los datos no comparten `auth.uid()`: `amplify` va con `amplify`, y
  `better-auth` va con `postgrest`.

Hay tres tipos de valores, y cada uno vive en un lugar distinto:

- **Qué adaptador usa cada puerto**: variables `OBRAVECINA_*` del entorno.
- **Cómo se comporta**, por ejemplo el modelo de cada proveedor de IA (`ia.modelo_bedrock`,
  `ia.modelo_vertex`): parámetros de instalación del catálogo (principio XIII; inventario de la
  especificación 009).
- **Credenciales**: secretos del entorno, por ejemplo la cuenta de servicio de Vertex o
  `XAI_API_KEY`. Nunca van en el catálogo, en el repositorio ni en el código.

## Qué hace el adaptador y qué hace el núcleo

El adaptador solo traduce entre el puerto y el servicio. Todo lo que define el comportamiento
vive en el núcleo, para que cambiar de nube no lo cambie.

En la IA, por ejemplo:

- **El núcleo** (`packages/domain/src/ia/`) tiene los prompts, la validación de cada respuesta
  con su esquema, los precios por modelo, el cálculo del gasto por municipalidad y el tope
  mensual (principios IV y VII).
- **El adaptador** recibe un `PedidoLlm` (modelo, instrucciones, datos aparte, esquema opcional,
  tope de tokens y tiempo límite) y devuelve un `RespuestaLlm` (texto, tokens de entrada y de
  salida, y modelo). No guarda ni registra el contenido.

## Agregar un adaptador

Los pasos son los mismos para cualquier puerto. El ejemplo es el `LlmProvider` de Vertex AI.

### 1. Implementar el puerto

Crea el adaptador en el paquete de su nube. Es el único lugar donde se puede importar el SDK;
ESLint lo bloquea en cualquier otro.

```ts
// packages/adapters-gcp/src/ia-vertex.ts
import { generateText } from 'ai';
import { createVertex } from '@ai-sdk/google-vertex';
import type { LlmProvider, PedidoLlm, RespuestaLlm } from '@obravecina/ports';

export function crearIaVertex(config: { proyecto: string; ubicacion: string }): LlmProvider {
  const vertex = createVertex({ project: config.proyecto, location: config.ubicacion });
  return {
    async completar(pedido: PedidoLlm): Promise<RespuestaLlm> {
      // Traduce el pedido a generateText, con pedido.limiteMs como tiempo límite, y
      // convierte los errores del proveedor en ErrorLlm ('tiempo', 'cuota', 'rechazo' o
      // 'proveedor'). Nada de prompts, validación ni gasto: eso es del núcleo.
    },
  };
}
```

Reglas:

- El modelo llega en el pedido, desde el parámetro `ia.modelo_vertex`. No lo fijes en el
  adaptador.
- La credencial la toma el SDK del entorno (cuenta de servicio). No la leas de un archivo del
  repositorio.
- Si el adaptador necesita algo nuevo del catálogo, agrega el parámetro al catálogo y al
  inventario de la especificación 009, en el mismo pull request.

### 2. Registrarlo en el contenedor

En `server/src/contenedor.ts`, agrega el valor a la lista del puerto y las variables que exige:

```ts
ia: {
  bedrock: () => crearIaBedrock(/* ... */),
  vertex: () =>
    crearIaVertex({
      proyecto: requerida('GOOGLE_VERTEX_PROJECT'),
      ubicacion: requerida('GOOGLE_VERTEX_LOCATION'),
    }),
  fija: () => crearIaFija(),
},
```

Agrega también un caso a `server/src/contenedor.test.ts`: con `OBRAVECINA_IA=vertex` y sin
`GOOGLE_VERTEX_PROJECT`, el contenedor no arranca.

### 3. Pasar la batería de contrato

Cada puerto tiene una sola batería en `tests/contrato/`, que recibe una fábrica de adaptador. El
adaptador nuevo la corre igual que los demás:

```ts
// packages/adapters-gcp/src/ia-vertex.contrato.test.ts
import { numeroVigente, valorVigente } from '@obravecina/domain';
import { probarLlmProvider } from '../../../tests/contrato/llm.js';
import { LlmVertex } from './ia-vertex.js';

const proyecto = process.env['GOOGLE_VERTEX_PROJECT'];
const modelo = String(valorVigente('ia.modelo_vertex'));
const limiteMs = numeroVigente('ia.tiempo_max_s') * 1000;

probarLlmProvider(
  'Vertex AI',
  async () => ({
    proveedor: new LlmVertex({ proyecto: proyecto ?? '', modelo }),
    modelo,
    modeloInexistente: 'gemini-modelo-inexistente',
    limiteMs,
  }),
  { saltar: !proyecto, tiempoMs: limiteMs * 2 },
);
```

Las baterías están en `tests/contrato/puertos.ts` (`probarRepositorioPuntos`,
`probarRepositorioCapturas`, `probarAlmacenFotos`, `probarProveedorClaves`,
`probarRegistroCron`) y en `tests/contrato/llm.ts` (`probarLlmProvider`). Cada una escribe
datos de prueba únicos por corrida, así que se puede repetir sobre el mismo entorno.

- Los adaptadores en memoria, `fija` y Docker corren su batería en el CI. Los de Docker, con
  `pnpm test:docker`: levanta PostgreSQL, PostgREST y SeaweedFS con credenciales de un solo uso,
  corre `packages/adapters-local/src/docker.test.ts` y los borra al terminar. Cubre el almacén de
  fotos, los repositorios, `ProveedorClaves` y `RegistroCron` sobre PostgREST.
- Los que llaman a una nube (AWS en `preview` y Vertex) corren a mano, con
  `pnpm test:contrato:aws` o `pnpm test:contrato:vertex`. Se saltan solos si faltan sus
  variables, y nunca corren en el CI ni con credenciales del repositorio.

#### Correr la batería de AWS a mano

La corre Marco, en su máquina, contra `preview`. Hace unas pocas llamadas cortas a Bedrock, que
cuestan, y escribe datos de prueba en `preview`: capturas y claves en la base, y archivos en
`cuarentena/`, que el ciclo de vida del bucket borra en un día.

1. Baja las variables del entorno a un archivo fuera de git:
   `aws amplifygen3 var download .env.contrato -e preview --profile obravecina`.
2. Agrega `AWS_REGION=us-east-2` y `AWS_PROFILE=obravecina`, y en `OBRAVECINA_CONTRATO_PUNTO` el
   código de un punto de demostración de `preview`.
3. Corre `set -a; source .env.contrato; set +a; pnpm test:contrato:aws`.

Cada archivo se salta si falta lo suyo:

- la base, sin `AMPLIFY_BACKEND_URL` o `OBRAVECINA_CONTRATO_PUNTO`;
- las fotos, sin `BUCKET_NAME` o `BUCKET_REGION`;
- Bedrock, sin `BEDROCK_REGION`.

La batería de la base necesita las tablas `puntos_foto`, `capturas` y `claves_rotativas` en
`preview` (migraciones de T021, T022 y T043).

### 4. Documentarlo

- Agrega la fila o el valor a la tabla de [Elegir los adaptadores](#elegir-los-adaptadores).
- Si el servicio necesita infraestructura, descríbela en la carpeta de su plataforma (ver la
  sección siguiente).

## Infraestructura como código

Cada plataforma usa la herramienta que su proveedor recomienda (ADR 0012):

| Plataforma   | Herramienta                                               | Dónde                                                               |
| ------------ | --------------------------------------------------------- | ------------------------------------------------------------------- |
| AWS          | `amplify.jsonc` y el CLI `aws amplifygen3` (principio XI) | Raíz del repositorio; ver [platform/aws](../platform/aws/README.md) |
| Google Cloud | HCL compatible con Terraform y OpenTofu                   | [platform/gcp](../platform/gcp/README.md)                           |
| Docker       | `docker compose`                                          | [platform/docker](../platform/docker/README.md)                     |

- **AWS**: sin Terraform por ahora. Gen 3 solo tiene recursos de CloudFormation, y quitar el
  backend borra sus datos.
- **Google Cloud**: Cloud Run, Cloud SQL, Cloud Storage, Vertex AI y Secret Manager. El HCL llega
  después del 20 de diciembre de 2026. El estado y los `*.tfvars` nunca entran al repositorio.
- **Docker**: PostgreSQL, PostgREST, SeaweedFS y Better Auth propio, más `auth.sql` (el `auth.uid()`
  que usa RLS fuera de Amplify) e `identidad.sql` (las tablas de Better Auth).

Ningún agente aplica ni destruye infraestructura. `terraform apply`, `terraform destroy`,
`tofu apply` y `tofu destroy` están bloqueados en `.claude/settings.json`, igual que los
despliegues de Amplify (principio XII).

## Alcance hasta el 20 de diciembre de 2026

- Local y AWS: todos los puertos.
- Google Cloud: solo el `LlmProvider` de Vertex, con su prueba de contrato, que corre a mano
  cuando haya un proyecto de GCP.
- Después: `postgrest` sobre Cloud SQL, `gcs`, Better Auth en Cloud Run, el HCL de
  `platform/gcp` y el adaptador `xai`.

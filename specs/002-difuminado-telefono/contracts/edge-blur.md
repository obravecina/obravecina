# Contrato de `@obravecina/edge-blur`

Interfaz del paquete que comparten el teléfono y el servidor (D-30). Es un contrato de módulo,
no de red: lo usan `apps/web` (dentro del Worker) y `server`.

## Puertos que necesita

```ts
type TipoZona = 'cara' | 'placa';

interface Caja { x: number; y: number; ancho: number; alto: number; confianza: number; tipo: TipoZona }

interface Detector {
  readonly version: string;                       // va a version_detectores_* (FR-016)
  detectar(imagen: ImagenRGBA, tipo: TipoZona): Promise<readonly Caja[]>;
}

interface Lienzo {
  pixelar(imagen: ImagenRGBA, zona: Rect, bloque: number): void;
  desenfocar(imagen: ImagenRGBA, zona: Rect, radio: number): void;
  reducir(imagen: ImagenRGBA, ladoMayor: number): ImagenRGBA;
  codificar(imagen: ImagenRGBA, formato: 'webp' | 'jpeg', calidad: number): Promise<Uint8Array>;
}
```

## Funciones públicas

```ts
// Detecta en la foto completa y en mosaicos con traslape (D-32); devuelve las cajas unidas.
detectarZonas(imagen: ImagenRGBA, detector: Detector): Promise<readonly Caja[]>;

// Aplica el margen (parametros.margenPct) y el tratamiento irreversible (D-33) a todas las zonas.
difuminar(imagen: ImagenRGBA, zonas: readonly Rect[], lienzo: Lienzo, parametros: ParametrosDifuminado): ImagenRGBA;

// Proceso completo; nunca lanza: devuelve un resultado.
procesarFoto(entrada: ImagenRGBA, deps: { detector: Detector; lienzo: Lienzo; parametros: ParametrosDifuminado; zonasVecino?: readonly Rect[] })
  : Promise<ResultadoDifuminado>;

type ResultadoDifuminado =
  | { estado: 'ok'; archivo: Uint8Array; tipoMime: 'image/webp' | 'image/jpeg';
      zonasAuto: number; zonasVecino: number; versionDetectores: string }
  | { estado: 'error'; motivo: 'modelo_no_carga' | 'huella_invalida' | 'fallo_deteccion' | 'fallo_codificacion' };

// Valores vigentes del catálogo (001/research.md D-17); edge-blur no lee configuración por su cuenta.
type ParametrosDifuminado = {
  margenPct: number;        // difuminado.margen_pct
  ladoMaxPx: number;        // difuminado.lado_max_px
  pesoObjetivoKb: number;   // difuminado.peso_objetivo_kb
  umbralCaras: number;      // difuminado.umbral_caras
  umbralPlacas: number;     // difuminado.umbral_placas
};

// Ya existe: solo un resultado 'ok' con archivo no vacío puede subirse (principio I).
puedeSubirse(r: ResultadoDifuminado): boolean;
```

## Garantías que prueban las pruebas de contrato

1. Si `detector.detectar` lanza o devuelve un error, `procesarFoto` devuelve `estado: 'error'` y
   ningún archivo (FR-007).
2. El `archivo` de un resultado `ok` no contiene metadatos EXIF, XMP ni IPTC (FR-006).
3. El lado mayor del `archivo` es `parametros.ladoMaxPx` o menos (FR-006).
4. Cada zona difuminada cubre su caja agrandada `parametros.margenPct` por lado, recortada a la
   imagen (FR-002).
5. La detección corre antes de reducir (FR-017): una cara de 25 px en la foto original se cubre
   aunque mida menos de 13 px después de reducir.
6. El mismo `detector` y la misma imagen dan las mismas cajas en el teléfono y en el servidor.

## Mensajes al vecino

Los `motivo` de error se traducen con las claves `errores.difuminado.<motivo>` del catálogo es/en
(FR-013).

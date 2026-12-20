# Guía para integradores

Cómo conectar otro sistema (un gestor de expedientes, un portal de transparencia) con ObraVecina:
cargar obras, leer su resumen y recibir avisos firmados. Todos los ejemplos usan datos de
demostración (`DEMO-0001`, `ovk_demo_…`, `whsec_demo_…`).

- Contrato completo: `GET /api/v1/openapi.json` (OpenAPI 3.1) y, en el repositorio,
  [`server/src/contrato/`](../../server/src/contrato/) (`openapi.v1.json`, `eventos.v1.schema.json`).
- Errores: RFC 9457 (`application/problem+json`), con `errors[]` y punteros JSON por campo.
- La versión `/v1` no cambia de forma incompatible. Ignore los campos que no conozca.

## 1. Crear una clave

En el panel: **Integración → Claves**. Elija los alcances que necesita (`obras:escribir`,
`webhooks:suscribir`) y copie la clave: se muestra una sola vez (`ovk_…`). Solo viaja en la cabecera
`Authorization: Bearer`; en la URL (`?api_key=`) se rechaza con `400 clave_en_url`. Si se filtra,
revóquela en el mismo lugar. Cada clave pertenece a una municipalidad y solo toca sus obras.

## 2. Primer `PUT`

```bash
curl -X PUT "$BASE/api/v1/obras/DEMO-0002" \
  -H "Authorization: Bearer $CLAVE" -H "Content-Type: application/json" \
  -d @obra.json
```

`obra.json` sigue el esquema `ObraEntrada` del contrato (nombre, estado, área como polígono GeoJSON
cerrado, avance, monto, etc.). Es idempotente: el mismo contenido responde `200` con
`resultado: sin_cambios`; una obra nueva, `201`. La respuesta trae `ETag`; envíe `If-Match` para no
pisar un cambio ajeno (`412 version_distinta`). No hay borrado: retire una obra con
`estado: inactiva`. Un CUI de otra municipalidad responde `404`, igual que uno inexistente.

Para muchas obras use la carga CSV del panel (plantilla en **Integración → Cargas CSV**; se procesa
en tramos de 100 filas y repetirla no duplica nada).

Lectura, sin clave: `GET /api/v1/obras/{cui}/resumen` y
`GET /api/v1/obras/{cui}/puntos/{codigo}/time-lapse`. Devuelven lo mismo que la página pública.

## 3. Suscribirse a eventos

```bash
curl -X POST "$BASE/api/v1/suscripciones" \
  -H "Authorization: Bearer $CLAVE" -H "Content-Type: application/json" \
  -d '{"url":"https://integrador.example/receptor","tipos":["captura.aprobada","resumen.semanal"]}'
```

La URL debe ser `https:` y resolver a una IP pública (si no, `422 destino_no_permitido`). La
respuesta trae el secreto `whsec_…` una sola vez. Tipos: `captura.aprobada`, `punto.actualizado`,
`resumen.semanal`, `respuesta.publicada`, `punto.sin_fotos`. Los cuerpos nunca llevan comentarios,
contactos, códigos de caso ni datos de funcionarios. Para cambiar el secreto:
`POST /api/v1/suscripciones/{id}/rotar-secreto`; durante la rotación (24 h por defecto) cada envío
lleva dos firmas `v1` y sirve cualquiera.

## 4. Verificar la firma

Cada envío trae `ObraVecina-Firma: t=<segundos>,v1=<hex>[,v1=<hex>]`, con
`v1 = hex(HMAC-SHA256(secreto, "<t>.<cuerpo exacto>"))`. La clave HMAC es el texto completo del
secreto, `whsec_…` incluido.

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';

export function firmaValida(
  encabezado: string,
  cuerpo: Buffer, // los bytes tal como llegaron, antes de parsear el JSON
  secretos: string[], // el vigente y, en rotación, el anterior
  toleranciaSeg = 300,
): boolean {
  const partes = encabezado.split(',').map((p) => p.split('=') as [string, string]);
  const t = Number(partes.find(([k]) => k === 't')?.[1]);
  const recibidas = partes.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!Number.isInteger(t) || recibidas.length === 0) return false;
  if (Math.abs(Date.now() / 1000 - t) > toleranciaSeg) return false; // posible repetición
  let ok = false;
  for (const secreto of secretos) {
    const esperada = createHmac('sha256', secreto).update(`${t}.`).update(cuerpo).digest();
    for (const hex of recibidas) {
      const r = Buffer.from(hex, 'hex');
      if (r.length === esperada.length && timingSafeEqual(r, esperada)) ok = true;
    }
  }
  return ok;
}
```

Vector de prueba: secreto `whsec_demo_0000000000000000000000000000`, `t=1766145600`, cuerpo
`{"id":"00000000-0000-4000-8000-000000000000"}` →
`v1=d529e52a11aba893ffdd282a8dbc6aca80de842e2370f373f1e9b53d6f9c5c49`.

## 5. Reintentos, orden y límites

- Responda `2xx` en menos de 10 s. Otro código, una redirección (no se sigue) o un tiempo vencido
  cuentan como fallo y se reintenta con esperas crecientes hasta 24 h (ajustable por la
  municipalidad); después el envío queda `fallido` en el panel y una administradora puede
  reintentarlo.
- Cada reintento repite la misma cabecera `Idempotency-Key`: si ya la procesó, responda `2xx` sin
  repetir el trabajo. El orden no está garantizado: use `creado_en`.
- Cada envío lleva `ObraVecina-Evento` y `ObraVecina-Evento-Id`; el cuerpo, `schema_version: 1`.
- Límites por minuto: 60 sin clave y 600 con clave (por defecto); al pasarlos, `429` con
  `Retry-After`. Las cabeceras `RateLimit-Policy` y `RateLimit` informan el estado.

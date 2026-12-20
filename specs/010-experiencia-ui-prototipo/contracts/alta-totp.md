# Contrato: alta del doble factor compartida (FR-010 a FR-014)

## Servidor (sin cambios de forma)

`POST /api/v1/panel/sesion` (004) y `POST /api/v1/operacion/sesion` (009) siguen respondiendo, en
el primer ingreso o tras un reinicio de factor:

```http
HTTP/1.1 202 Accepted
Cache-Control: no-store
Content-Type: application/json

{ "paso": "configurar", "secreto": "<base32>" }
```

- `Cache-Control: no-store` ya lo pone el middleware de cada router; la 010 agrega la prueba de
  `operacion` (la de `panel` existe en `panel.sesion.test.ts`) y una prueba de que la `202` con
  `paso: 'codigo'` también lo lleva. Ninguna `202` lleva `Set-Cookie`.
- El service worker no intercepta `/api/` en navegación y no tiene ruta para `*/sesion`; la prueba
  T024 lo fija.

## Cliente: `AltaTotp`

Archivo `apps/web/src/componentes/AltaTotp.tsx`. Lo usan `panel/Entrar.tsx` y
`operacion/Entrar.tsx` cuando `paso === 'configurar'`.

```ts
interface PropsAltaTotp {
  readonly correo: string;   // el que la persona escribió en el formulario
  readonly secreto: string;  // el de la respuesta 202
  readonly prefijoTextos: 'panel.altaTotp' | 'operacion.altaTotp'; // o claves comunes `altaTotp.*`
}
```

### URI

```ts
const etiqueta = `ObraVecina:${encodeURIComponent(correo.trim())}`;
const uri = `otpauth://totp/${etiqueta}?secret=${secreto}&issuer=ObraVecina`;
```

- `secreto` va tal cual (base32 sin relleno, como lo entrega la identidad).
- `issuer` y el prefijo de la etiqueta son el nombre del producto fijo del protocolo, no un texto
  visible; quedan en una constante `EMISOR_TOTP = 'ObraVecina'` con comentario (la regla
  `sin-textos-fijos` no aplica a valores de protocolo; si la regla lo marca, se agrega a su lista
  de excepciones con motivo).
- No se agregan `algorithm`, `digits` ni `period`: los valores por defecto (SHA1, 6, 30 s) son los
  de la identidad actual. La prueba T021 verifica la URI exacta.

### QR

- Librería `uqr` (MIT, sin dependencias), cargada con `import('uqr')` dentro de un `useEffect`.
  Se usa `encode(uri, { ecc: 'M', border: 4 })` y la matriz se dibuja como un único `<path>` SVG
  en React (sin `dangerouslySetInnerHTML`, compatible con la CSP).
- `<svg role="img" aria-label={t('altaTotp.qr')} width="200" height="200" class="qr">` con un
  `<rect class="qr-fondo">` (`fill: var(--s1)`, blanco) y el `<path class="qr-modulos">`
  (`fill: var(--noche)`), definidos en CSS: ningún color literal en el `.tsx`. El margen de 4
  módulos queda blanco también sobre fondos oscuros.
- Si `import('uqr')` falla, no se muestra el QR y `<details>` se abre solo (borde: sin conexión
  en el primer ingreso).

### «¿No puedes escanear?»

```html
<details>
  <summary>{t('altaTotp.noPuedes')}</summary>
  <p>{t('altaTotp.instruccionesClave')}</p>
  <code class="clave-agrupada" aria-label={t('altaTotp.claveLeida')}>ABCD EFGH IJKL …</code>
  <BotonCopiar valor={secreto} … />
</details>
```

- Agrupado: `secreto.replace(/(.{4})/g, '$1 ').trim()`. El botón copia `secreto` sin espacios.
- Para lectores de pantalla, `aria-label` lee la clave carácter por carácter en grupos (T022).
- Debajo, con `margin-top: var(--esp-6)`, sigue el campo de 6 dígitos que ya existe en cada
  pantalla (`inputMode="numeric"`, `autoComplete="one-time-code"`).

### Privacidad

- La clave y la URI viven solo en el estado de React del componente: nunca en `localStorage`,
  `sessionStorage`, IndexedDB, la URL, `console` ni registros. Al salir del paso se descartan
  (`volver()` ya limpia `secreto`).
- Ningún pedido de red sale con la clave (T023 espía `fetch` durante el alta).

### Textos nuevos (es / en)

| Clave | es | en |
|---|---|---|
| `altaTotp.titulo` | Configura tu doble factor | Set up two-step verification |
| `altaTotp.escanea` | Escanea este código con tu app autenticadora. | Scan this code with your authenticator app. |
| `altaTotp.qr` | Código QR para tu app autenticadora | QR code for your authenticator app |
| `altaTotp.noPuedes` | ¿No puedes escanear? | Can't scan it? |
| `altaTotp.instruccionesClave` | Escribe esta clave en tu app, en «ingresar clave». | Type this key in your app, under "enter a setup key". |
| `altaTotp.claveLeida` | Clave de configuración: {{clave}} | Setup key: {{clave}} |
| `altaTotp.copiar` | Copiar clave | Copy key |
| `altaTotp.copiada` | Clave copiada | Key copied |
| `altaTotp.noCopiada` | No se pudo copiar. Cópiala a mano. | Couldn't copy. Copy it by hand. |
| `altaTotp.despues` | Luego escribe el código de 6 dígitos que muestra la app. | Then type the 6-digit code the app shows. |

Las claves actuales `panel.configurar` y `operacion.entrar.configurar` se retiran cuando
`AltaTotp` las reemplace (los catálogos deben quedar con las mismas claves en es y en).

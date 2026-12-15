# Quickstart: validar la captura guiada

Guía para comprobar de punta a punta que la especificación 001 funciona. No contiene la
implementación: los detalles están en [data-model.md](./data-model.md), en
[contracts/](./contracts/) y, más adelante, en `tasks.md`.


Los escenarios usan los valores por defecto del catálogo de parámetros (especificación 009,
principio XIII). Una prueba que cambia un valor lo dice de forma explícita.

## Requisitos

- Node 24 y pnpm 12 (corepack).
- Docker, para el stack local de Amplify Gen 3 y para el PostgreSQL de las pruebas pgTAP.
- AWS CLI con `aws amplifygen3`. **Solo el stack local**: esta guía no despliega nada ni usa
  credenciales de AWS.

## Preparar

```bash
pnpm install
aws amplifygen3 local run          # backend local: aplica migrations/ y semillas de demostración
pnpm --filter @obravecina/server dev
pnpm --filter @obravecina/web dev
```

La municipalidad de demostración trae una obra con tres puntos: uno con foto aprobada, uno sin
foto aprobada (FR-010) y uno inactivo.

## Escenarios

| # | Qué probar | Cómo | Resultado esperado |
|---|---|---|---|
| 1 | Captura completa desde el QR (historia 1) | `pnpm test:e2e --grep "FR-001\|FR-005\|FR-007"` | El punto se abre sin cuenta; el aviso "No ingreses a la obra" aparece antes de la cámara; la foto se dispara sola con la cámara falsa alineada. |
| 2 | Aviso de privacidad (FR-019) | `pnpm test:e2e --grep FR-019` | Sin aceptar, no se abre la cámara; con otra versión del aviso, vuelve a mostrarse. |
| 3 | Fuera del radio y GPS impreciso (FR-003) | `pnpm test:e2e --grep FR-003` | A 40 m no se habilita; con precisión de 60 m, después de 30 s se habilita si el margen alcanza y la captura sale marcada "ubicación imprecisa". |
| 4 | Solo silueta (historia 2, FR-008) | `pnpm test:e2e --grep FR-008` | Con el permiso de orientación denegado, la foto se dispara sola por la silueta. |
| 5 | Disparo manual (FR-009) | `pnpm test:e2e --grep FR-009` | A los 20 s aparece el botón; la captura sale marcada "captura manual". |
| 6 | Una por día (FR-017) | `pnpm test --grep FR-017` y `pnpm test:e2e --grep FR-017` | La segunda captura del día se avisa antes de abrir la cámara; el servidor responde 409. |
| 7 | Sin conexión (FR-018) | `pnpm test:e2e --grep FR-018` | La foto difuminada queda en "Pendientes", se envía al volver la red y se borra a las 24 h con aviso. |
| 8 | La ubicación no se guarda (FR-004, SC-006) | `pnpm test:db` (pgTAP) y `pnpm test --grep FR-004` | Ninguna tabla tiene columnas de ubicación del vecino; los registros del servidor no contienen el cuerpo del pedido de captura. |
| 9 | Bilingüe y accesible (FR-014, FR-015) | `pnpm test --grep "catalogos\|sin-textos-fijos"` y `pnpm test:e2e --grep a11y` | Catálogos completos; axe sin errores críticos en es y en en. |

## Comprobación final

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm test:db && pnpm test:e2e
```

Todo pasa sin desplegar nada. Probar en `preview` lo hace Marco, después de conectar el bucket
(D-08).

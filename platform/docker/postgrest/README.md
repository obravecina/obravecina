# PostgREST

Configuración de PostgREST para el despliegue con Docker y, más adelante, en Cloud Run. Valida el
JWT de Better Auth con sus claves públicas (JWKS) y deja los datos del token en
`request.jwt.claims` para `auth.uid()` (001/research.md D-18).

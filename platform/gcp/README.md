# Google Cloud

Infraestructura de ObraVecina en Google Cloud, en HCL compatible con Terraform y con OpenTofu
(ADR 0012): Cloud Run (la API y la PWA), Cloud SQL (PostgreSQL), Cloud Storage (fotos),
Vertex AI (IA) y Secret Manager (secretos).

Por ahora esta carpeta solo tiene la estructura. El HCL llega después del
20 de diciembre de 2026. Hasta entonces, de Google Cloud solo se usa el adaptador de Vertex AI,
con su prueba de contrato manual.

Reglas:

- Los secretos viven en Secret Manager, nunca en el HCL ni en los `*.tfvars`.
- El estado no se guarda en el repositorio; `.gitignore` excluye `*.tfstate*`, `*.tfvars` y
  `.terraform/`.
- Ningún agente corre `terraform apply`, `terraform destroy`, `tofu apply` ni `tofu destroy`
  (principio XII); están bloqueados en `.claude/settings.json`.

Ver [docs/adaptadores.md](../../docs/adaptadores.md).

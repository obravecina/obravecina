# PostgreSQL 17 con pgTAP y pg_prove, para las pruebas de RLS y grants (001/research.md D-14).
FROM public.ecr.aws/docker/library/postgres:17-bookworm
RUN apt-get update \
  && apt-get install -y --no-install-recommends postgresql-17-pgtap libtap-parser-sourcehandler-pgtap-perl \
  && rm -rf /var/lib/apt/lists/*

#!/bin/bash
set -euo pipefail
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v pw="$MONITORING_PASSWORD" <<'SQL'
ALTER ROLE monitoring PASSWORD :'pw';
SQL

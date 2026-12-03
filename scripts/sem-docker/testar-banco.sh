#!/usr/bin/env bash
# Roda migrations + seed + testes pgTAP num Postgres puro, sem Docker.
# O CI roda os mesmos testes com o Supabase de verdade (supabase start + supabase test db).
# Uso: PGHOST=/tmp PGPORT=54329 PGUSER=postgres scripts/sem-docker/testar-banco.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=${DB:-crm_teste}
psql_q() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

psql_q -d postgres -c "drop database if exists $DB" -c "create database $DB"
psql_q -d "$DB" -f scripts/sem-docker/supabase_shim.sql
for f in supabase/migrations/*.sql; do
  echo "migration: $f"
  psql_q -d "$DB" -f "$f"
done
echo "seed: supabase/seed.sql"
psql_q -d "$DB" -f supabase/seed.sql >/dev/null
psql_q -d "$DB" -f scripts/sem-docker/pgtap_minimo.sql

falhas=0
for t in supabase/tests/*.sql; do
  echo "== $t"
  saida=$(sed -E '/create extension if not exists pgtap/d' "$t" | psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" 2>&1) || { echo "$saida"; falhas=1; continue; }
  echo "$saida" | grep -v '^$' || true
  if echo "$saida" | grep -q -E '^not ok|FALHARAM'; then falhas=1; fi
done
exit $falhas

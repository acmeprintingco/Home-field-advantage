#!/usr/bin/env bash
# Runs the database tests on a throwaway local Postgres 15+. Usage: supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}
D=$(mktemp -d); trap '"$BIN/pg_ctl" -D "$D/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
"$BIN/initdb" -D "$D/db" -U postgres -A trust >/dev/null
"$BIN/pg_ctl" -D "$D/db" -o "-k $D -c listen_addresses=''" -w -l "$D/log" start >/dev/null
P="psql -h $D -U postgres -q -v ON_ERROR_STOP=1"
$P -f tests/local_auth_stub.sql
for f in migrations/*.sql; do $P -f "$f"; done
$P -f tests/core_test.sql | grep -E '^(===|FAILED)'

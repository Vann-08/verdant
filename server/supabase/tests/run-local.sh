#!/usr/bin/env bash
# Builds a throwaway local database, applies the Supabase stand-in and every
# migration, then runs the row-level security tests.
# Usage: PGUSER=postgres ./run-local.sh   (needs a local PostgreSQL 15+)
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
db="${TEST_DB:-verdant_rls_test}"

dropdb --if-exists "$db"
createdb "$db"
psql -v ON_ERROR_STOP=1 -q -d "$db" -f "$here/local/00_supabase_stub.sql"
for f in "$here"/migrations/*.sql; do
  psql -v ON_ERROR_STOP=1 -q -d "$db" -f "$f"
done
psql -v ON_ERROR_STOP=1 -q -o /dev/null -d "$db" -f "$here/tests/rls_test.sql" 2>&1 | sed -e 's/^psql:[^ ]* NOTICE:  /  /'
dropdb "$db"
echo "ALL RLS TESTS PASSED"

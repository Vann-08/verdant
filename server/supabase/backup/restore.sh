#!/usr/bin/env bash
# Decrypts a VERDANT backup and, optionally, loads it into an EMPTY Supabase project.
#
#   ./restore.sh verdant-db-2026-12-08_0200.tar.gz.gpg
#       -> asks for the passphrase, unpacks schema.sql, data.sql, manifest.tsv, info.txt
#   ./restore.sh verdant-db-2026-12-08_0200.tar.gz.gpg "postgresql://postgres.<ref>:<pw>@...:5432/postgres"
#       -> also loads schema + data into that database (refuses if it already has app tables)
#
# BACKUP_PASSPHRASE can be set in the environment to skip the prompt.
set -euo pipefail

file="${1:?usage: restore.sh <backup.tar.gz.gpg> [target_database_url]}"
target="${2:-}"
out="${file%.tar.gz.gpg}"

if [ -n "${BACKUP_PASSPHRASE:-}" ]; then
  gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt "$file" 3<<<"$BACKUP_PASSPHRASE" | tar -xz
else
  gpg --quiet --decrypt "$file" | tar -xz
fi
echo "Unpacked to $out/"
cat "$out/info.txt"

[ -z "$target" ] && exit 0

existing="$(psql "$target" -X -A -t -v ON_ERROR_STOP=1 -c \
  "select count(*) from pg_tables where schemaname = 'public'")"
if [ "$existing" != "0" ]; then
  echo "Target already has $existing tables in public. Restore only into a new, empty project." >&2
  exit 1
fi

echo "Loading schema..."
psql "$target" -X -q -v ON_ERROR_STOP=1 --single-transaction -f "$out/schema.sql" >/dev/null
echo "Loading data..."
# replica mode skips triggers and foreign-key checks while rows go in, in any order.
psql "$target" -X -q -v ON_ERROR_STOP=1 --single-transaction \
  -c 'set session_replication_role = replica' -f "$out/data.sql" >/dev/null

echo "Row counts (backup -> restored):"
while IFS=$'\t' read -r table count; do
  now="$(psql "$target" -X -A -t -c "select count(*) from $table" 2>/dev/null || echo '?')"
  flag=""; [ "$now" != "$count" ] && flag="  <-- differs"
  printf '  %-40s %8s -> %8s%s\n' "$table" "$count" "$now" "$flag"
done < "$out/manifest.tsv"

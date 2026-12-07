#!/usr/bin/env bash
# Dumps the VERDANT database (schema + data) and writes ONE encrypted file.
# Nothing readable is left on disk and nothing about the data is printed,
# because the logs of a public repository are public.
#
# Usage: DATABASE_URL=... BACKUP_PASSPHRASE=... ./dump.sh [out_dir]
# Output: <out_dir>/verdant-db-<YYYY-MM-DD_HHMM WIB>.tar.gz.gpg
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is not set (Supabase session pooler connection string)}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is not set}"
out_dir="${1:-backup-out}"
stamp="$(TZ=Asia/Jakarta date +%Y-%m-%d_%H%M)"
name="verdant-db-$stamp"

mkdir -p "$out_dir"
out_dir="$(cd "$out_dir" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/$name"
cd "$work/$name"

# 1. Schema of the app (tables, functions, RLS policies, grants). Supabase's own
#    schemas (auth, storage, ...) are recreated by Supabase in any new project.
pg_dump "$DATABASE_URL" --schema-only --schema=public --no-owner --quote-all-identifiers \
  --file=schema.sql
# Every Supabase project already has the public schema; drop the line that recreates it.
sed -i -E '/^CREATE SCHEMA "?public"?;$/d; /^COMMENT ON SCHEMA "?public"? IS/d' schema.sql

# The app's own triggers on Supabase tables (e.g. on_auth_user_created, which makes
# a profile and a personal workspace for each new account) live outside public,
# so pg_dump --schema=public misses them. Append them.
psql "$DATABASE_URL" -X -q -A -t -v ON_ERROR_STOP=1 -c "set search_path = ''" -c "
  select pg_get_triggerdef(t.oid) || ';'
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  join pg_proc p on p.oid = t.tgfoid join pg_namespace pn on pn.oid = p.pronamespace
  where not t.tgisinternal and n.nspname <> 'public' and pn.nspname = 'public'
  order by 1" > app_triggers.sql
if [ -s app_triggers.sql ]; then
  { echo; echo '-- App triggers on Supabase-managed tables'; cat app_triggers.sql; } >> schema.sql
fi
rm app_triggers.sql

# 2. Data: every app table, plus the accounts in auth.users / auth.identities
#    that the app's tables point to (sign-in works again after a restore).
#    (-t and -n can't be combined in one pg_dump, so this is two dumps in one file.)
pg_dump "$DATABASE_URL" --data-only --table=auth.users --table=auth.identities \
  --no-owner --quote-all-identifiers > data.sql
pg_dump "$DATABASE_URL" --data-only --schema=public \
  --no-owner --quote-all-identifiers >> data.sql

# 3. Row counts, to check a restore against.
psql "$DATABASE_URL" -X -q -A -t -F $'\t' -v ON_ERROR_STOP=1 -o manifest.tsv -c "
  select n.nspname || '.' || c.relname as table_name,
         (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint as row_count
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r','p') and (n.nspname = 'public' or (n.nspname = 'auth' and c.relname in ('users','identities')))
  order by 1"
{
  echo "created_wib=$stamp"
  echo "pg_dump=$(pg_dump --version)"
  echo "server=$(psql "$DATABASE_URL" -X -A -t -c 'show server_version')"
} > info.txt

cd "$work"
tar -czf "$name.tar.gz" "$name"
gpg --batch --yes --quiet --pinentry-mode loopback \
  --passphrase-fd 3 --symmetric --cipher-algo AES256 \
  --output "$out_dir/$name.tar.gz.gpg" "$name.tar.gz" 3<<<"$BACKUP_PASSPHRASE"

echo "Encrypted backup: $out_dir/$name.tar.gz.gpg ($(du -h "$out_dir/$name.tar.gz.gpg" | cut -f1))"

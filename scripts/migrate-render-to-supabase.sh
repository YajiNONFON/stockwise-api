#!/usr/bin/env bash
# Copie la base de données Render vers Supabase (structure + données).
#
# Usage :
#   RENDER_DATABASE_URL='postgresql://...render.com/...' \
#   SUPABASE_DATABASE_URL='postgresql://postgres.xxxx:MOT_DE_PASSE@...pooler.supabase.com:5432/postgres' \
#   ./scripts/migrate-render-to-supabase.sh
#
# Prérequis : pg_dump / pg_restore / psql (PostgreSQL client) dont la version
# est au moins égale à celle du serveur Render.
# Ce script LIT la base Render sans la modifier. Il REMPLACE les tables
# « public » de la base Supabase : à lancer sur un projet Supabase neuf.
set -euo pipefail

: "${RENDER_DATABASE_URL:?Définissez RENDER_DATABASE_URL (URL externe de la base Render)}"
: "${SUPABASE_DATABASE_URL:?Définissez SUPABASE_DATABASE_URL (URL « Session pooler » de Supabase)}"

for cmd in pg_dump pg_restore psql; do
  command -v "$cmd" >/dev/null || { echo "❌ $cmd introuvable (installez le client PostgreSQL)"; exit 1; }
done

DUMP="stockwise-$(date +%Y%m%d-%H%M%S).dump"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "1/4  Export de la base Render → $DUMP"
pg_dump "$RENDER_DATABASE_URL" --format=custom --no-owner --no-acl --schema=public --file "$DUMP"

echo "2/4  Import dans Supabase"
pg_restore --no-owner --no-acl --clean --if-exists --single-transaction \
  --dbname "$SUPABASE_DATABASE_URL" "$DUMP"

echo "3/4  Sécurité : activation de la RLS sur les tables"
psql "$SUPABASE_DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$HERE/supabase-enable-rls.sql"

echo "4/4  Vérification : nombre de lignes par table"
FAIL=0
printf "%-26s %10s %10s\n" "TABLE" "RENDER" "SUPABASE"
for t in $(psql "$RENDER_DATABASE_URL" -At -c "select tablename from pg_tables where schemaname='public' order by 1"); do
  a=$(psql "$RENDER_DATABASE_URL"   -At -c "select count(*) from public.\"$t\"")
  b=$(psql "$SUPABASE_DATABASE_URL" -At -c "select count(*) from public.\"$t\"")
  mark="✓"; [ "$a" = "$b" ] || { mark="✗"; FAIL=1; }
  printf "%-26s %10s %10s  %s\n" "$t" "$a" "$b" "$mark"
done

if [ "$FAIL" = "0" ]; then
  echo "✅ Copie terminée et vérifiée. Gardez le fichier $DUMP comme sauvegarde."
else
  echo "⚠️  Des différences existent : ne basculez pas encore Render sur Supabase."
  exit 2
fi

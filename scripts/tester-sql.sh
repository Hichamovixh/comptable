#!/usr/bin/env bash
# Applique toutes les migrations sur un Postgres vierge (avec une simulation minimale de Supabase),
# exécute chaque scénario et compare ses erreurs à l'attendu (garde-fous qui DOIVENT refuser).
# Usage : PGHOST=… PGUSER=postgres PGPASSWORD=… bash scripts/tester-sql.sh [--maj]
set -euo pipefail
# Sans les NOTICE (ex. « extension pgcrypto already exists » : préinstallée comme sur Supabase)
export PGOPTIONS="${PGOPTIONS:-} -c client_min_messages=warning"
RACINE="$(cd "$(dirname "$0")/.." && pwd)"
TESTS="$RACINE/supabase/tests"
ATTENDU="$TESTS/attendu"
mkdir -p "$ATTENDU"
MIGRATIONS=$(ls "$RACINE"/supabase/migrations/*.sql | sort)
STATUT=0
# COMPTA_TEST_DB : nom de la base jetable (défaut compta_test), pour lancer plusieurs exécutions en parallèle
BASE="${COMPTA_TEST_DB:-compta_test}"
DIFFS=$(mktemp -d)
trap 'rm -rf "$DIFFS"' EXIT
for scenario in "$TESTS"/[1-9]*_scenario_*.sql; do
  nom=$(basename "$scenario" .sql)
  psql -q -v ON_ERROR_STOP=1 -v base="$BASE" -d postgres -f "$TESTS/00_stub_supabase_local.sql" >/dev/null 2>&1
  for m in $MIGRATIONS; do psql -q -v ON_ERROR_STOP=1 -d "$BASE" -f "$m" >/dev/null; done
  obtenu=$(psql -d "$BASE" -f "$scenario" 2>&1 | grep -E "ERROR" | sed -E 's/^psql:[^:]+:([0-9]+): /ligne \1: /' || true)
  if [ "${1:-}" = "--maj" ]; then
    printf '%s\n' "$obtenu" > "$ATTENDU/$nom.txt"
    echo "attendu mis à jour : $nom"
  elif diff -u "$ATTENDU/$nom.txt" <(printf '%s\n' "$obtenu") >"$DIFFS/$nom.txt"; then
    echo "OK      $nom ($(printf '%s\n' "$obtenu" | grep -c . || true) refus attendus)"
  else
    echo "ÉCHEC   $nom"; cat "$DIFFS/$nom.txt"; STATUT=1
  fi
done
exit $STATUT

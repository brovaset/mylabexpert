#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
TOKEN_FILE=.vercel-token
if [[ ! -f "$TOKEN_FILE" ]]; then
  echo "Missing .vercel-token — create a token at https://vercel.com/account/tokens"
  exit 1
fi
export VERCEL_TOKEN
VERCEL_TOKEN="$(tr -d '[:space:]' < "$TOKEN_FILE")"
set -a; source .env; set +a
npx --yes vercel@68.2.0 deploy --prod --yes --token "$VERCEL_TOKEN" \
  --build-env "VITE_SUPABASE_URL=${VITE_SUPABASE_URL}" \
  --build-env "VITE_SUPABASE_PUBLISHABLE_KEY=${VITE_SUPABASE_PUBLISHABLE_KEY}" \
  --build-env "VITE_SUPABASE_PROJECT_ID=${VITE_SUPABASE_PROJECT_ID}"

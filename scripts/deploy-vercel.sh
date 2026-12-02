#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
LOG="$(pwd)/.vercel-deploy.log"
exec > >(tee "$LOG") 2>&1

echo "Starting Vercel production deploy..."
TOKEN=$(python3 -c "import json,os; print(json.load(open(os.path.expanduser('~/Library/Application Support/com.vercel.cli/auth.json')))['token'])")
export VERCEL_TOKEN="$TOKEN"

# Load frontend env for build
set -a
# shellcheck disable=SC1091
source .env
set +a

npx --yes vercel@68.2.0 pull --yes --environment=production --token "$VERCEL_TOKEN" || true

npx --yes vercel@68.2.0 deploy --prod --yes \
  --token "$VERCEL_TOKEN" \
  --name mylex \
  --build-env "VITE_SUPABASE_URL=${VITE_SUPABASE_URL}" \
  --build-env "VITE_SUPABASE_PUBLISHABLE_KEY=${VITE_SUPABASE_PUBLISHABLE_KEY}" \
  --build-env "VITE_SUPABASE_PROJECT_ID=${VITE_SUPABASE_PROJECT_ID}"

echo "DONE_EXIT:$?"

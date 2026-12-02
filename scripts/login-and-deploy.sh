#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
echo "Logging into Vercel (browser will open)..."
npx --yes vercel@68.2.0 login
set -a; source .env; set +a
npx --yes vercel@68.2.0 deploy --prod --yes \
  --build-env "VITE_SUPABASE_URL=${VITE_SUPABASE_URL}" \
  --build-env "VITE_SUPABASE_PUBLISHABLE_KEY=${VITE_SUPABASE_PUBLISHABLE_KEY}" \
  --build-env "VITE_SUPABASE_PROJECT_ID=${VITE_SUPABASE_PROJECT_ID}"

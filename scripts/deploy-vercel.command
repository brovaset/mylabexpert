#!/usr/bin/env bash
cd "$(dirname "$0")/.."
./scripts/deploy-vercel.sh
echo
echo "Press Return to close..."
read -r _

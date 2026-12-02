# MyLEx – My Lab Expert

Upload lab reports and get plain-language explanations, doctor discussion questions, and trend tracking over time.

## Stack

- **Frontend:** Vite + React + TypeScript + Tailwind (PWA)
- **Backend:** Supabase (Auth, Database, Storage, Edge Functions)
- **AI:** Lab analysis runs in Supabase Edge Functions. The AI gateway key (`LOVABLE_API_KEY`) is a **server-side Supabase secret only** — it is never shipped in the frontend bundle.

## Scripts

```bash
npm install
npm run dev      # local development
npm run build    # production build
npm run preview  # preview production build
npm run test     # unit tests
```

## Environment

Create a `.env` (frontend only):

```
VITE_SUPABASE_URL=...
VITE_SUPABASE_PUBLISHABLE_KEY=...
VITE_SUPABASE_PROJECT_ID=...
```

Do **not** put `LOVABLE_API_KEY` in `.env` or any client code. Set it with Supabase secrets for edge functions if it is missing.

## Auth

Email/password uses Supabase Auth. Google sign-in uses `supabase.auth.signInWithOAuth` — enable the Google provider in the Supabase dashboard and add your production URL to Auth redirect allow-list.

## Deploy

### GitHub Pages (live)
- App URL: https://brovaset.github.io/mylabexpert/
- Workflow: `.github/workflows/deploy-pages.yml` (builds on push to `main`)
- After first deploy, add that URL to Supabase Auth → Redirect URLs

### Vercel
- `vercel.json` SPA rewrites are ready
- Fastest path from this machine:
  1. Put a token from https://vercel.com/account/tokens into `.vercel-token` (gitignored)
  2. Run `./scripts/deploy-with-token.sh` in **Terminal.app** (not the Cursor sandbox)
- Or: grant the Vercel GitHub App access to `brovaset/mylabexpert`, then Import at https://vercel.com/new
- Set build env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID`
- Add the production URL to Supabase Auth → Redirect URLs
- Installable PWA: open the live site on your phone → Share/Add to Home Screen

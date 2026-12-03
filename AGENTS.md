
- External callers authenticate to analyze-lab with per-user keys (`x-api-key`, format `mylex_` + 40 chars); only SHA-256 hashes live in `public.api_keys`, and rate limiting is per key. Why: LOVABLE_API_KEY is managed/internal and can't be shared.

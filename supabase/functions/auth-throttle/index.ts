import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { z } from "https://esm.sh/zod@3.23.8";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// --- Config ---
// Strict policy: 5 failures within 15 min => locked for the rest of the window.
const WINDOW_SECONDS = 15 * 60; // 15 min
const MAX_ATTEMPTS = 5;

const ACTIONS = ["login", "reset", "signup"] as const;
type Action = typeof ACTIONS[number];

const BodySchema = z.object({
  action: z.enum(ACTIONS),
  email: z.string().trim().toLowerCase().email().max(255),
  // "check": just read current state. "fail": record a failure.
  mode: z.enum(["check", "fail"]),
});

function jsonResponse(body: Record<string, unknown>, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extraHeaders },
  });
}

function endpointFor(action: Action, scope: "ip" | "email") {
  return `auth-throttle:${action}:${scope}`;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch (_) {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return jsonResponse(
      { error: "Invalid payload", issues: parsed.error.flatten() },
      400,
    );
  }
  const { action, email, mode } = parsed.data;

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

  const serviceClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Helper: read current count for a (key, endpoint) pair WITHOUT incrementing.
  // We do this by reading the most recent rate_limits row in this window.
  async function currentCount(key: string, endpoint: string): Promise<{ count: number; retryAfter: number }> {
    const since = new Date(Date.now() - WINDOW_SECONDS * 1000).toISOString();
    const { data, error } = await serviceClient
      .from("rate_limits")
      .select("count, window_start")
      .eq("key", key)
      .eq("endpoint", endpoint)
      .gte("window_start", since)
      .order("window_start", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return { count: 0, retryAfter: 0 };
    const elapsed = Math.floor((Date.now() - new Date(data.window_start).getTime()) / 1000);
    const retryAfter = Math.max(1, WINDOW_SECONDS - elapsed);
    return { count: data.count ?? 0, retryAfter };
  }

  // Helper: record a failed attempt (increments via the existing RPC).
  async function recordFailure(key: string, endpoint: string): Promise<{ count: number; retryAfter: number; allowed: boolean }> {
    const { data, error } = await serviceClient.rpc("check_and_increment_rate_limit", {
      _key: key,
      _endpoint: endpoint,
      _max_requests: MAX_ATTEMPTS,
      _window_seconds: WINDOW_SECONDS,
    });
    if (error) {
      console.error("auth-throttle: RPC error, failing open:", error.message);
      return { count: 0, retryAfter: 0, allowed: true };
    }
    const row = Array.isArray(data) ? data[0] : data;
    return {
      count: row?.current_count ?? 0,
      retryAfter: row?.retry_after_seconds ?? 0,
      allowed: row?.allowed ?? true,
    };
  }

  const ipKey = `ip:${ip}`;
  const emailKey = `email:${email}`;
  const ipEndpoint = endpointFor(action, "ip");
  const emailEndpoint = endpointFor(action, "email");

  if (mode === "check") {
    const [ipState, emailState] = await Promise.all([
      currentCount(ipKey, ipEndpoint),
      currentCount(emailKey, emailEndpoint),
    ]);
    const ipBlocked = ipState.count >= MAX_ATTEMPTS;
    const emailBlocked = emailState.count >= MAX_ATTEMPTS;
    const blocked = ipBlocked || emailBlocked;
    const retryAfter = blocked ? Math.max(ipState.retryAfter, emailState.retryAfter) : 0;

    const log = {
      event: "auth_throttle_check",
      action,
      ip,
      email_hash: hashEmail(email),
      ip_count: ipState.count,
      email_count: emailState.count,
      blocked,
      retry_after_seconds: retryAfter,
      timestamp: new Date().toISOString(),
    };
    if (blocked) console.warn(JSON.stringify({ ...log, level: "warn", reason: "blocked" }));
    else console.log(JSON.stringify({ ...log, level: "info", reason: "allowed" }));

    return jsonResponse(
      {
        allowed: !blocked,
        retry_after_seconds: retryAfter,
        max_attempts: MAX_ATTEMPTS,
        attempts_ip: ipState.count,
        attempts_email: emailState.count,
      },
      blocked ? 429 : 200,
      blocked ? { "Retry-After": String(retryAfter) } : {},
    );
  }

  // mode === "fail" — record a failure on both scopes.
  const [ipState, emailState] = await Promise.all([
    recordFailure(ipKey, ipEndpoint),
    recordFailure(emailKey, emailEndpoint),
  ]);
  const blocked = !ipState.allowed || !emailState.allowed;
  const retryAfter = blocked ? Math.max(ipState.retryAfter, emailState.retryAfter) : 0;

  const log = {
    event: "auth_throttle_fail_recorded",
    action,
    ip,
    email_hash: hashEmail(email),
    ip_count: ipState.count,
    email_count: emailState.count,
    blocked,
    retry_after_seconds: retryAfter,
    timestamp: new Date().toISOString(),
  };
  console.warn(JSON.stringify({ ...log, level: "warn" }));

  return jsonResponse({
    allowed: !blocked,
    retry_after_seconds: retryAfter,
    max_attempts: MAX_ATTEMPTS,
    attempts_ip: ipState.count,
    attempts_email: emailState.count,
  });
});

// Lightweight non-cryptographic hash so we don't log raw emails.
function hashEmail(email: string): string {
  let h = 0;
  for (let i = 0; i < email.length; i++) h = (h * 31 + email.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16);
}

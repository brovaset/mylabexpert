import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { z } from "https://esm.sh/zod@3.23.8";

// --- Request body schema ---
const LabResultSchema = z.object({
  test_name: z.string().trim().min(1).max(200),
  value: z.union([z.string(), z.number()]).transform((v) => String(v)).pipe(z.string().max(100)),
  unit: z.string().trim().max(50).optional().default(""),
  normal_range: z.string().trim().max(200).optional().default(""),
  status: z.string().trim().max(50).optional().default(""),
}).passthrough();

const QuestionNoteSchema = z.object({
  question: z.string().trim().min(1).max(1000),
  answer: z.string().max(5000).optional().default(""),
}).passthrough();

const BiometricsSchema = z.object({
  age: z.number().int().min(0).max(130).optional(),
  sex: z.string().trim().max(50).optional(),
  height_cm: z.number().positive().max(300).optional(),
  weight_kg: z.number().positive().max(700).optional(),
  daily_water_liters: z.number().nonnegative().max(20).optional(),
  blood_pressure: z.string().trim().max(50).optional(),
  smoking_status: z.string().trim().max(50).optional(),
  diabetic_status: z.string().trim().max(50).optional(),
  chronic_medications: z.string().max(2000).optional(),
  allergies: z.string().max(2000).optional(),
}).passthrough().nullable().optional();

const RequestBodySchema = z.object({
  lab_results: z.array(LabResultSchema).min(1, "At least one lab result is required").max(200),
  doctor_questions: z.array(z.string().max(1000)).max(50).optional().default([]),
  question_notes: z.array(QuestionNoteSchema).max(50).optional().default([]),
  general_notes: z.string().max(10000).optional().default(""),
  biometrics: BiometricsSchema,
});

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// --- Rate limiting (DB-backed, cross-isolate) ---
const RATE_LIMIT_WINDOW_SECONDS = 60; // 1 minute
const RATE_LIMIT_MAX = 5; // max 5 requests per minute per user/IP
const ENDPOINT = "visit-followup";

async function checkRateLimit(
  serviceClient: ReturnType<typeof createClient>,
  key: string,
): Promise<{ allowed: boolean; retryAfter: number }> {
  try {
    const { data, error } = await serviceClient.rpc("check_and_increment_rate_limit", {
      _key: key,
      _endpoint: ENDPOINT,
      _max_requests: RATE_LIMIT_MAX,
      _window_seconds: RATE_LIMIT_WINDOW_SECONDS,
    });

    if (error) {
      console.error("Rate limit check failed, failing open:", error.message);
      return { allowed: true, retryAfter: 0 };
    }

    const row = Array.isArray(data) ? data[0] : data;
    return {
      allowed: row?.allowed ?? true,
      retryAfter: row?.retry_after_seconds ?? 0,
    };
  } catch (err) {
    console.error("Rate limit RPC threw, failing open:", err);
    return { allowed: true, retryAfter: 0 };
  }
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // --- Authenticate user (optional) for rate limit key ---
    const authHeader = req.headers.get("authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    let userId: string | null = null;
    if (token) {
      try {
        const userClient = createClient(supabaseUrl, supabaseAnonKey, {
          global: { headers: { Authorization: `Bearer ${token}` } },
        });
        const { data: { user } } = await userClient.auth.getUser(token);
        userId = user?.id ?? null;
      } catch (_) {
        // ignore — treat as unauthenticated
      }
    }

    const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const rateLimitKey = userId ?? `ip:${clientIp}`;

    const serviceClient = createClient(
      supabaseUrl,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const { allowed, retryAfter } = await checkRateLimit(serviceClient, rateLimitKey);
    const keyType = userId ? "user" : "ip";
    const logBase = {
      event: "rate_limit_decision",
      endpoint: ENDPOINT,
      key_type: keyType,
      key: rateLimitKey,
      user_id: userId,
      ip: clientIp,
      allowed,
      retry_after_seconds: retryAfter,
      window_seconds: RATE_LIMIT_WINDOW_SECONDS,
      max_requests: RATE_LIMIT_MAX,
      timestamp: new Date().toISOString(),
    };
    if (!allowed) {
      console.warn(JSON.stringify({ ...logBase, level: "warn", reason: "blocked" }));
      return new Response(
        JSON.stringify({
          error: `Too many requests. Please wait ${retryAfter} seconds before trying again.`,
        }),
        {
          status: 429,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
            "Retry-After": String(retryAfter),
          },
        },
      );
    }
    console.log(JSON.stringify({ ...logBase, level: "info", reason: "allowed" }));

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch (_) {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    const parsed = RequestBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse(
        {
          error: "Invalid request payload",
          issues: parsed.error.flatten(),
        },
        400,
      );
    }
    const { lab_results, doctor_questions, question_notes, general_notes, biometrics } = parsed.data;

    // Server-side only: never expose LOVABLE_API_KEY to the Vite client / .env frontend bundle.
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    // Build context from lab results
    const labSummary = lab_results
      .map((r: any) => `- ${r.test_name}: ${r.value} ${r.unit} (range: ${r.normal_range}, status: ${r.status})`)
      .join("\n");

    // Build notes context
    const notesSummary = (question_notes || [])
      .filter((qn: any) => qn.answer?.trim())
      .map((qn: any) => `Q: ${qn.question}\nDoctor said: ${qn.answer}`)
      .join("\n\n");

    const generalNotesText = general_notes?.trim() || "No additional notes provided.";

    // Build biometric context
    const bioParts: string[] = [];
    if (biometrics?.age) bioParts.push(`Age: ${biometrics.age} years`);
    if (biometrics?.sex) bioParts.push(`Sex: ${biometrics.sex}`);
    if (biometrics?.height_cm) bioParts.push(`Height: ${biometrics.height_cm} cm`);
    if (biometrics?.weight_kg) bioParts.push(`Weight: ${biometrics.weight_kg} kg`);
    if (biometrics?.height_cm && biometrics?.weight_kg) {
      const bmi = (biometrics.weight_kg / ((biometrics.height_cm / 100) ** 2)).toFixed(1);
      bioParts.push(`BMI: ${bmi} kg/m²`);
    }
    if (biometrics?.daily_water_liters) bioParts.push(`Daily water intake: ${biometrics.daily_water_liters} liters`);
    if (biometrics?.blood_pressure) bioParts.push(`Blood pressure: ${biometrics.blood_pressure} mmHg`);
    if (biometrics?.smoking_status && biometrics.smoking_status !== "never") bioParts.push(`Smoking/vaping: ${biometrics.smoking_status.replace(/_/g, " ")}`);
    if (biometrics?.diabetic_status && biometrics.diabetic_status !== "none") bioParts.push(`Diabetic status: ${biometrics.diabetic_status.replace(/_/g, " ")}`);
    if (biometrics?.chronic_medications) bioParts.push(`Medications: ${biometrics.chronic_medications}`);
    if (biometrics?.allergies) bioParts.push(`Known allergies: ${biometrics.allergies}`);
    const bioContext = bioParts.length > 0
      ? `\n\nPatient biometrics: ${bioParts.join(", ")}. Use these to personalize lifestyle advice (e.g., hydration goals based on weight, exercise suggestions appropriate for BMI, caloric context). If the patient is on medications, ensure lifestyle tips don't conflict with them. If they smoke, include cessation encouragement. If diabetic, tailor dietary advice accordingly. If the patient has known allergies, ensure no suggestions involve allergens.`
      : "";

    const systemPrompt = `You are a caring health coach and patient advocate. Based on a patient's lab results and notes from their doctor visit, generate a personalized "Care Plan Summary" with actionable follow-up tips.${bioContext}

Be warm, encouraging, and specific. Reference the patient's actual values and what their doctor said.

RULES:
- Never diagnose or contradict the doctor's advice
- Always frame suggestions as supporting the doctor's recommendations
- Be specific and actionable, not vague
- Include timeframes when relevant
- Keep language simple and empowering
- When biometrics are available, tailor hydration, exercise, and dietary tips to the patient's body (e.g., water intake goal = ~0.033 × weight in kg liters/day)`;

    const userPrompt = `Here are the patient's lab results:
${labSummary}

${doctor_questions?.length ? `Original questions for the doctor:\n${doctor_questions.map((q: string, i: number) => `${i + 1}. ${q}`).join("\n")}` : ""}

${notesSummary ? `What the doctor said:\n${notesSummary}` : "No specific responses to questions were recorded."}

Additional patient notes: ${generalNotesText}

Please generate a follow-up care plan.`;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-pro",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "return_care_plan",
              description: "Return the structured care plan with action items, lifestyle advice, and red flags",
              parameters: {
                type: "object",
                properties: {
                  summary: {
                    type: "string",
                    description: "A brief 1-2 sentence personalized summary of the visit outcome",
                  },
                  action_items: {
                    type: "array",
                    description: "Specific next steps for the patient, with timeframes",
                    items: {
                      type: "object",
                      properties: {
                        title: { type: "string", description: "Short action title" },
                        detail: { type: "string", description: "Explanation with specifics" },
                        timeframe: { type: "string", description: "When to do this, e.g. 'Tomorrow morning', 'Within 2 weeks'" },
                      },
                      required: ["title", "detail", "timeframe"],
                      additionalProperties: false,
                    },
                  },
                  lifestyle_tips: {
                    type: "array",
                    description: "Practical lifestyle changes tied to doctor's advice and lab results",
                    items: {
                      type: "object",
                      properties: {
                        tip: { type: "string", description: "The lifestyle suggestion" },
                        context: { type: "string", description: "Why this helps, referencing the lab results or doctor's advice" },
                      },
                      required: ["tip", "context"],
                      additionalProperties: false,
                    },
                  },
                  red_flags: {
                    type: "array",
                    description: "Symptoms or situations that should prompt contacting the doctor immediately",
                    items: {
                      type: "object",
                      properties: {
                        symptom: { type: "string", description: "What to watch for" },
                        action: { type: "string", description: "What to do if this occurs" },
                      },
                      required: ["symptom", "action"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["summary", "action_items", "lifestyle_tips", "red_flags"],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "return_care_plan" } },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("AI gateway error:", response.status, errorText);
      if (response.status === 429) {
        return jsonResponse({ error: "Rate limit exceeded. Please try again in a moment." }, 429);
      }
      if (response.status === 402) {
        return jsonResponse({ error: "AI credits exhausted. Please add funds." }, 402);
      }
      return jsonResponse({ error: "Failed to generate follow-up tips." }, 500);
    }

    const data = await response.json();
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];

    if (!toolCall?.function?.arguments) {
      console.error("No tool call in response:", JSON.stringify(data));
      return jsonResponse({ error: "Could not generate care plan. Please try again." }, 422);
    }

    const parsed = JSON.parse(toolCall.function.arguments);
    return jsonResponse({ care_plan: parsed });
  } catch (e) {
    console.error("visit-followup error:", e);
    return jsonResponse(
      { error: e instanceof Error ? e.message : "Unknown error" },
      500,
    );
  }
});

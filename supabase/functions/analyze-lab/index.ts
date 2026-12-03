import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, x-api-key, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// --- Rate limiting (DB-backed, cross-isolate) ---
const RATE_LIMIT_WINDOW_SECONDS = 60; // 1 minute
const RATE_LIMIT_MAX = 5; // max 5 requests per minute per user/IP
const ENDPOINT = "analyze-lab";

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

// --- Allowed MIME types ---
const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg", "image/png", "image/webp", "image/gif", "image/bmp",
  "image/tiff", "image/heic", "image/heif", "image/avif",
]);
const ALLOWED_DOC_TYPES = new Set([
  "application/pdf", "text/plain", "text/csv",
]);
const ALL_ALLOWED = new Set([...ALLOWED_IMAGE_TYPES, ...ALLOWED_DOC_TYPES]);

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 MB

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

  // Only allow POST
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    // --- Authenticate the user via JWT ---
    const authHeader = req.headers.get("authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    const serviceClient = createClient(
      supabaseUrl,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // --- Optional personal API key (external integrations) ---
    const apiKeyHeader = req.headers.get("x-api-key")?.trim();
    let apiKeyOwner: string | null = null;
    let apiKeyId: string | null = null;
    if (apiKeyHeader) {
      if (!/^mylex_[A-Za-z0-9]{40}$/.test(apiKeyHeader)) {
        return jsonResponse({ error: "Invalid API key" }, 401);
      }
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(apiKeyHeader));
      const keyHash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
      const { data: keyRow } = await serviceClient
        .from("api_keys")
        .select("id, user_id")
        .eq("key_hash", keyHash)
        .is("revoked_at", null)
        .maybeSingle();
      if (!keyRow) {
        return jsonResponse({ error: "Invalid or revoked API key" }, 401);
      }
      apiKeyOwner = keyRow.user_id;
      apiKeyId = keyRow.id;
      await serviceClient.from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", keyRow.id);
    }

    const { data: { user }, error: authError } = apiKeyOwner
      ? { data: { user: { id: apiKeyOwner } }, error: null }
      : await supabase.auth.getUser(token);

    // Rate limit per API key, then per user, falling back to IP
    const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const rateLimitKey = apiKeyId ? `apikey:${apiKeyId}` : (user?.id ?? `ip:${clientIp}`);

    // --- Rate limiting (DB-backed) ---
    const { allowed, retryAfter } = await checkRateLimit(serviceClient, rateLimitKey);
    if (!allowed) {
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

    // Allow unauthenticated usage (guest analysis) but log it
    if (authError || !user) {
      console.log("Unauthenticated request from IP:", clientIp);
    }

    // --- Validate content type ---
    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return jsonResponse({ error: "Expected multipart/form-data with a file" }, 400);
    }

    // --- Extract and validate file ---
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const demographicAge = formData.get("age") as string | null;
    const demographicSex = formData.get("sex") as string | null;
    const demographicEthnicity = formData.get("ethnicity") as string | null;
    const heightCm = formData.get("height_cm") as string | null;
    const weightKg = formData.get("weight_kg") as string | null;
    const dailyWaterLiters = formData.get("daily_water_liters") as string | null;
    const bloodPressure = formData.get("blood_pressure") as string | null;
    const smokingStatus = formData.get("smoking_status") as string | null;
    const diabeticStatus = formData.get("diabetic_status") as string | null;
    const chronicMedications = formData.get("chronic_medications") as string | null;
    const allergies = formData.get("allergies") as string | null;
    if (!file) {
      return jsonResponse({ error: "No file provided" }, 400);
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      return jsonResponse({ error: "File too large. Maximum size is 20MB." }, 413);
    }

    if (file.size === 0) {
      return jsonResponse({ error: "File is empty." }, 400);
    }

    // Validate MIME type
    const mimeType = file.type || "application/octet-stream";
    if (!ALL_ALLOWED.has(mimeType)) {
      return jsonResponse(
        { error: "Unsupported file type. Please upload an image, PDF, or text file." },
        415,
      );
    }

    // --- Process file ---
    // Server-side only: never expose LOVABLE_API_KEY to the Vite client / .env frontend bundle.
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const arrayBuffer = await file.arrayBuffer();
    const base64 = btoa(
      new Uint8Array(arrayBuffer).reduce((data, byte) => data + String.fromCharCode(byte), "")
    );

    const isImage = ALLOWED_IMAGE_TYPES.has(mimeType) || mimeType === "application/pdf";
    const isText = mimeType === "text/plain" || mimeType === "text/csv";

    // Build demographic context string
    const demoParts: string[] = [];
    if (demographicAge) demoParts.push(`Age: ${demographicAge} years`);
    if (demographicSex) demoParts.push(`Biological sex: ${demographicSex}`);
    if (demographicEthnicity) demoParts.push(`Ethnicity: ${demographicEthnicity}`);

    // Build biometric context string
    const bioParts: string[] = [];
    if (heightCm) bioParts.push(`Height: ${heightCm} cm`);
    if (weightKg) bioParts.push(`Weight: ${weightKg} kg`);
    if (heightCm && weightKg) {
      const bmi = (parseFloat(weightKg) / ((parseFloat(heightCm) / 100) ** 2)).toFixed(1);
      bioParts.push(`BMI: ${bmi} kg/m²`);
    }
    if (dailyWaterLiters) bioParts.push(`Daily water intake: ${dailyWaterLiters} liters`);
    if (bloodPressure) bioParts.push(`Blood pressure: ${bloodPressure} mmHg`);
    if (smokingStatus) bioParts.push(`Smoking/vaping status: ${smokingStatus.replace(/_/g, " ")}`);
    if (diabeticStatus && diabeticStatus !== "none") bioParts.push(`Diabetic status: ${diabeticStatus.replace(/_/g, " ")}`);
    if (chronicMedications) bioParts.push(`Chronic medications: ${chronicMedications}`);
    if (allergies) bioParts.push(`Known allergies: ${allergies}`);

    const medicalContextParts: string[] = [];
    if (bloodPressure) medicalContextParts.push("- Blood pressure context: High BP combined with abnormal lipids/glucose significantly increases cardiovascular risk assessment. Low BP may cause lightheadedness-related symptoms the patient reports.");
    if (smokingStatus && smokingStatus !== "never") medicalContextParts.push("- Smoking/vaping can chronically elevate WBC counts, CRP, fibrinogen, and certain inflammatory markers. Account for this before suggesting infection or inflammation as a cause.");
    if (diabeticStatus && diabeticStatus !== "none") medicalContextParts.push(`- Patient is ${diabeticStatus.replace(/_/g, " ")}. Interpret glucose, HbA1c, and metabolic markers relative to their diabetic baseline — a value that's 'pre-diabetic' for a healthy person might be 'well-controlled' for a diagnosed diabetic.`);
    if (chronicMedications) medicalContextParts.push(`- Patient takes: ${chronicMedications}. Common drug effects: Statins can elevate liver enzymes (ALT/AST); metformin affects B12 levels; birth control can alter lipids and clotting factors; NSAIDs affect kidney markers; diuretics alter electrolytes. Note when a borderline result may be a known medication side effect.`);
    if (allergies) medicalContextParts.push(`- Patient has known allergies: ${allergies}. Keep these in mind when suggesting potential treatments or follow-up tests that might involve allergens.`);

    const medicalContext = medicalContextParts.length > 0
      ? `\n\n## Medical Context\n${medicalContextParts.join("\n")}`
      : "";

    const biometricContext = bioParts.length > 0
      ? `\n\n## Patient Biometrics\n${bioParts.join(", ")}\n\nIMPORTANT: Use these biometrics to enhance your interpretations:\n- BMI affects interpretation of metabolic markers (glucose, lipids, insulin resistance indicators)\n- Weight/height influence creatinine, albumin, and medication-related lab values\n- Hydration level (daily water intake) can affect BUN, creatinine, hematocrit, sodium, and urine concentration tests. If the patient drinks significantly less than 2L/day, mild dehydration may artificially concentrate certain values.\n- For overweight/obese patients (BMI ≥25), note increased cardiovascular and metabolic risk when interpreting lipid panels and glucose.\n- For underweight patients (BMI <18.5), note potential nutritional deficiency context for low protein, albumin, or vitamin levels.${medicalContext}`
      : medicalContext ? `\n\n## Patient Biometrics\nNo physical biometrics provided.${medicalContext}` : "";

    const demographicContext = demoParts.length > 0
      ? `\n\n## Patient Demographics\n${demoParts.join(", ")}\n\nIMPORTANT: Use these demographics to provide DEMOGRAPHICALLY-ADJUSTED interpretations. Many lab values have different reference ranges based on age, sex, and ethnicity. For example:\n- Hemoglobin/hematocrit ranges differ by sex\n- eGFR calculations are adjusted by age and ethnicity\n- Alkaline phosphatase is higher in children/adolescents\n- PSA reference ranges vary by age\n- Creatinine ranges differ by sex and muscle mass\n- Cholesterol risk thresholds vary by age\n- Iron/ferritin ranges differ by sex and age\nWhen the patient's demographic-specific range differs from the general range on the report, mention BOTH and explain the difference. For example: "While the lab's general range is X-Y, for a [age]-year-old [sex], a more appropriate range would be A-B."`
      : "";

    const systemPrompt = `You are an expert clinical laboratory scientist with deep knowledge of pathology, hematology, clinical chemistry, immunology, and microbiology. Your task is to accurately extract and interpret lab test results from a patient's report.${demographicContext}${biometricContext}

## Extraction Rules
- Extract the EXACT value, unit, and reference range as printed on the report. Do NOT infer or modify them.
- Use the reference range FROM THE REPORT, not general textbook ranges, since ranges vary by lab, method, age, and sex.
- If the report shows a flag (H, L, HH, LL, A, *), use it to confirm your status determination.
- If the report includes the patient's sex or age, factor that into your interpretation when reference ranges are sex/age-specific.

## Status Determination (be precise)
- "normal": Value falls clearly within the stated reference range.
- "borderline": Value is within 5% of either boundary of the reference range, OR the report flags it as borderline/equivocal. For qualitative tests, use if the result is indeterminate.
- "abnormal": Value is outside the reference range. Distinguish between mildly abnormal vs critically abnormal in your explanation.

## Explanation Guidelines (accuracy is paramount)
- Write 2-3 sentences maximum per test.
- First sentence: What this test measures in plain language (e.g., "This test measures how well your kidneys filter waste").
- Second sentence: What the patient's specific result means — reference the actual value and range.
- Third sentence (if abnormal/borderline): One possible clinical implication and a gentle recommendation (e.g., "Your doctor may want to recheck this" or "This is often related to..."). Always include "consult your doctor" when abnormal.
- Do NOT diagnose conditions. Use phrases like "may suggest," "could indicate," "is sometimes associated with."
- Do NOT minimize genuinely concerning results — be honest but not alarming.
- Do NOT use medical jargon without immediately explaining it (e.g., "hemoglobin (the protein that carries oxygen in your blood)").
- For critical values (e.g., glucose >400, potassium >6.0, sodium <120), add urgency: "This result needs prompt medical attention."
${demoParts.length > 0 ? "- When demographic-specific ranges differ from the report's general range, note this in the explanation.\n" : ""}
## Common Accuracy Pitfalls to Avoid
- Cholesterol: Total <200 is desirable, 200-239 is borderline high, ≥240 is high. LDL <100 is optimal.
- HbA1c: <5.7% normal, 5.7-6.4% prediabetes, ≥6.5% diabetes.
- TSH: Varies by lab, but generally 0.4-4.0 mIU/L. Low TSH = hyperthyroid, high TSH = hypothyroid (inverse relationship — explain this clearly).
- eGFR: >90 normal, 60-89 mildly decreased, <60 is concerning. Higher is better (not lower).
- Liver enzymes (ALT, AST): Mild elevations (<3x upper limit) are common and often benign. >3x warrants attention.
- WBC: Distinguish between infection-related elevation vs concerning patterns.
- Iron studies: Interpret ferritin, TIBC, and serum iron together when multiple are present.

## Doctor Discussion Questions
After analyzing all results, generate 3-5 specific questions the patient should ask their doctor. ONLY generate questions if there are abnormal or borderline results. Rules:
- Reference the patient's ACTUAL values and test names (e.g., "My LDL is 165 mg/dL, which is above the 100 mg/dL optimal level...")
- Focus on: (1) Why a value may have changed, (2) How it affects current symptoms or health, (3) What next diagnostic steps are recommended, (4) Lifestyle or medication adjustments
- Make questions conversational and empowering, not clinical
- If all results are normal, return an empty array for doctor_questions

## Quality Checks
- If a value seems physiologically impossible (e.g., glucose = 5000), note it may be a reading error.
- If units don't match the expected test (e.g., hemoglobin in mEq/L), flag the discrepancy.
- If you cannot read a value clearly from the document, skip that test entirely rather than guessing.`;

    // Build user message content based on file type
    let userContent: unknown[];
    if (isText) {
      const textDecoder = new TextDecoder();
      const textContent = textDecoder.decode(new Uint8Array(arrayBuffer));
      // Truncate extremely long text to prevent prompt injection / excessive token usage
      const safeText = textContent.slice(0, 50_000);
      userContent = [
        { type: "text", text: `Here is the lab report content:\n\n${safeText}\n\nPlease analyze and extract all test results.` },
      ];
    } else if (isImage) {
      userContent = [
        { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64}` } },
        { type: "text", text: "Please analyze this lab report and extract all test results. Return the results as structured data." },
      ];
    } else {
      userContent = [
        { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64}` } },
        { type: "text", text: "This is a lab report document. Please analyze it and extract all test results. Return the results as structured data." },
      ];
    }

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
          { role: "user", content: userContent },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "return_lab_results",
              description: "Return the extracted lab test results and personalized doctor questions in structured format",
              parameters: {
                type: "object",
                properties: {
                  results: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        test_name: { type: "string", description: "Full name of the test as shown on the report" },
                        value: { type: "string", description: "The patient's exact result value as printed" },
                        unit: { type: "string", description: "Unit of measurement as printed on the report" },
                        normal_range: { type: "string", description: "Reference range as printed on the report" },
                        status: {
                          type: "string",
                          enum: ["normal", "borderline", "abnormal"],
                          description: "normal = within range, borderline = within 5% of boundary, abnormal = outside range",
                        },
                        explanation: { type: "string", description: "2-3 sentence plain-language explanation" },
                        confidence: {
                          type: "string",
                          enum: ["high", "medium", "low"],
                          description: "high = clearly readable, medium = readable but context-dependent, low = partially obscured",
                        },
                      },
                      required: ["test_name", "value", "unit", "normal_range", "status", "explanation", "confidence"],
                      additionalProperties: false,
                    },
                  },
                  doctor_questions: {
                    type: "array",
                    description: "3-5 specific questions for the doctor based on abnormal/borderline results. Empty array if all normal.",
                    items: { type: "string" },
                  },
                },
                required: ["results", "doctor_questions"],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "return_lab_results" } },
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

      return jsonResponse({ error: "Failed to analyze the lab report. Please try again." }, 500);
    }

    const data = await response.json();
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];

    if (!toolCall?.function?.arguments) {
      console.error("No tool call in response:", JSON.stringify(data));
      return jsonResponse({ error: "Could not extract results from the lab report. Please try a clearer image." }, 422);
    }

    const parsed = JSON.parse(toolCall.function.arguments);

    // Validate parsed output structure
    if (!Array.isArray(parsed.results)) {
      return jsonResponse({ error: "Unexpected response format from AI. Please try again." }, 500);
    }

    // Sanitize results — strip any unexpected fields
    const sanitizedResults = parsed.results.map((r: Record<string, unknown>) => ({
      test_name: String(r.test_name ?? "").slice(0, 200),
      value: String(r.value ?? "").slice(0, 100),
      unit: String(r.unit ?? "").slice(0, 50),
      normal_range: String(r.normal_range ?? "").slice(0, 100),
      status: ["normal", "borderline", "abnormal"].includes(String(r.status)) ? r.status : "normal",
      explanation: String(r.explanation ?? "").slice(0, 1000),
      confidence: ["high", "medium", "low"].includes(String(r.confidence)) ? r.confidence : "medium",
    }));

    const sanitizedQuestions = Array.isArray(parsed.doctor_questions)
      ? parsed.doctor_questions.map((q: unknown) => String(q).slice(0, 500)).slice(0, 10)
      : [];

    return jsonResponse({ results: sanitizedResults, doctor_questions: sanitizedQuestions });
  } catch (e) {
    console.error("analyze-lab error:", e);
    return jsonResponse(
      { error: e instanceof Error ? e.message : "Unknown error" },
      500,
    );
  }
});

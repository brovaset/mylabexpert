import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return new Response(JSON.stringify({ error: "Expected multipart/form-data with a file" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return new Response(JSON.stringify({ error: "No file provided" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Convert file to base64
    const arrayBuffer = await file.arrayBuffer();
    const base64 = btoa(
      new Uint8Array(arrayBuffer).reduce((data, byte) => data + String.fromCharCode(byte), "")
    );

    const mimeType = file.type || "application/octet-stream";
    const isImage = mimeType.startsWith("image/") || mimeType === "application/pdf";
    const isText = ["text/plain", "text/csv"].includes(mimeType);

    const systemPrompt = `You are an expert clinical laboratory scientist with deep knowledge of pathology, hematology, clinical chemistry, immunology, and microbiology. Your task is to accurately extract and interpret lab test results from a patient's report.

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
    let userContent: any[];
    if (isText) {
      // For text/CSV files, decode and send as text
      const textDecoder = new TextDecoder();
      const textContent = textDecoder.decode(new Uint8Array(arrayBuffer));
      userContent = [
        { type: "text", text: `Here is the lab report content:\n\n${textContent}\n\nPlease analyze and extract all test results.` },
      ];
    } else if (isImage) {
      // For images and PDFs, send as base64 image
      userContent = [
        { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64}` } },
        { type: "text", text: "Please analyze this lab report and extract all test results. Return the results as structured data." },
      ];
    } else {
      // For Word, Excel, and other binary docs, send as base64 and let the model try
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
                        explanation: { type: "string", description: "2-3 sentence plain-language explanation: what the test measures, what the result means, and next steps if abnormal" },
                        confidence: {
                          type: "string",
                          enum: ["high", "medium", "low"],
                          description: "high = value clearly readable and interpretation certain, medium = value readable but context may affect interpretation, low = value partially obscured or unusual",
                        },
                      },
                      required: ["test_name", "value", "unit", "normal_range", "status", "explanation", "confidence"],
                      additionalProperties: false,
                    },
                  },
                  doctor_questions: {
                    type: "array",
                    description: "3-5 specific, high-value questions the patient should ask their doctor based on the lab results. Focus on: why values changed, how results affect current health, what next diagnostic steps are, and lifestyle modifications. Make questions conversational and personalized to the actual values found. Only generate questions if there are abnormal or borderline results.",
                    items: {
                      type: "string",
                      description: "A specific question referencing actual test values and findings",
                    },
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
        return new Response(JSON.stringify({ error: "Rate limit exceeded. Please try again in a moment." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "AI credits exhausted. Please add funds." }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ error: "Failed to analyze the lab report. Please try again." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await response.json();
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];

    if (!toolCall?.function?.arguments) {
      console.error("No tool call in response:", JSON.stringify(data));
      return new Response(JSON.stringify({ error: "Could not extract results from the lab report. Please try a clearer image." }), {
        status: 422,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const parsed = JSON.parse(toolCall.function.arguments);

    return new Response(JSON.stringify({ results: parsed.results, doctor_questions: parsed.doctor_questions || [] }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("analyze-lab error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});

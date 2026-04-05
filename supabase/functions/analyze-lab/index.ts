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

    const systemPrompt = `You are a medical lab result analyzer. You will receive a lab report (as an image, PDF, or text). Extract every lab test value you can find and return structured data.

For each test found, provide:
- test_name: The full name of the test
- value: The patient's result value (as a string)
- unit: The unit of measurement
- normal_range: The reference/normal range shown on the report
- status: One of "normal", "borderline", or "abnormal" based on whether the value is within, near the edge, or outside the normal range
- explanation: A 1-2 sentence plain-language explanation of what this result means for the patient's health, written for someone with no medical background

Important rules:
- Be accurate with the values you extract
- If a value is right at the boundary of normal range, mark it as "borderline"
- Write explanations in warm, reassuring language when possible
- If you cannot read a value clearly, skip it rather than guessing`;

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
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "return_lab_results",
              description: "Return the extracted lab test results in structured format",
              parameters: {
                type: "object",
                properties: {
                  results: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        test_name: { type: "string" },
                        value: { type: "string" },
                        unit: { type: "string" },
                        normal_range: { type: "string" },
                        status: {
                          type: "string",
                          enum: ["normal", "borderline", "abnormal"],
                        },
                        explanation: { type: "string" },
                      },
                      required: ["test_name", "value", "unit", "normal_range", "status", "explanation"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["results"],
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

    return new Response(JSON.stringify({ results: parsed.results }), {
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

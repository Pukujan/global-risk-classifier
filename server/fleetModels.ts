import "dotenv/config";
export const fleetModels = [
  "mistral-vibe",
  "vibe/glm-5.3",
  "vibe/glm-5.3-flash",
  "vibe/deepseek-v4.1-flash",
];
export const fleetBase = process.env.GRC_LITELLM_URL || "http://lite-llm/v1";
export async function fleetBlueprint(
  model: string,
  messages: Array<{ role: "system" | "user"; content: string }>,
  timeoutMs = 15000,
) {
  const response = await fetch(fleetBase + "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.2,
      reasoning_effort: "low",
      max_tokens: 2800,
      response_format: { type: "json_object" },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const json = await response.json();
  const choice = json.choices?.[0];
  if (!choice?.message?.content || choice.finish_reason === "length")
    throw new Error(choice?.finish_reason || "empty");
  return String(choice.message.content);
}

// Server-only configuration. An explicit empty value keeps the existing vault provider.
export const chatRoute = process.env.GRC_CHAT_MODEL ?? "vibe/glm-5.3";
export const blueprintRoute = process.env.GRC_BLUEPRINT_MODEL ?? "vibe/glm-5.3";

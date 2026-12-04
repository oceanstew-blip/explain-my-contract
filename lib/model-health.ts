import { getGeminiModelCandidates } from "./gemini-retry";

const PROMPT = "Reply with the single word OK.";
const TIMEOUT_MS = 20_000;

export type ModelCheck = { provider: string; model: string; ok: boolean; detail: string };

async function check(
  provider: string,
  model: string,
  call: () => Promise<Response>,
): Promise<ModelCheck> {
  try {
    const response = await call();
    await response.body?.cancel();
    return { provider, model, ok: response.ok, detail: `HTTP ${response.status}` };
  } catch (error) {
    return { provider, model, ok: false, detail: error instanceof Error ? error.name : "error" };
  }
}

/** Sends a tiny prompt to the primary (OpenAI) and backup (Gemini) models.
 * Emails an alert only when one fails. */
export async function runModelHealthCheck(
  env: Record<string, string | undefined>,
  fetchImplementation: typeof fetch = fetch,
): Promise<{ checks: ModelCheck[]; alerted: boolean }> {
  const openAIModel = env.OPENAI_MODEL || "gpt-6-luna";
  const geminiModel = getGeminiModelCandidates(env.GEMINI_MODEL)[0];
  const signal = () => AbortSignal.timeout(TIMEOUT_MS);

  const checks = await Promise.all([
    check("OpenAI (primary)", openAIModel, () =>
      fetchImplementation("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: openAIModel, input: PROMPT, reasoning: { effort: "low" }, store: false }),
        signal: signal(),
      }),
    ),
    check("Gemini (backup)", geminiModel, () =>
      fetchImplementation(
        `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent`,
        {
          method: "POST",
          headers: { "x-goog-api-key": env.GEMINI_API_KEY ?? "", "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: PROMPT }] }] }),
          signal: signal(),
        },
      ),
    ),
  ]);

  const failed = checks.filter((c) => !c.ok);
  if (failed.length === 0) return { checks, alerted: false };

  const lines = checks.map((c) => `${c.ok ? "OK    " : "FAILED"}  ${c.provider}: ${c.model} (${c.detail})`);
  const response = await fetchImplementation("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.REPORT_EMAIL_FROM,
      to: ["tamistewartconsults@gmail.com"],
      subject: `Explain My Contract: ${failed.map((c) => c.provider).join(" and ")} failed the daily check`,
      text: [
        "The daily model check on explainmycontractnow.com found a problem.",
        "",
        ...lines,
        "",
        failed.length === checks.length
          ? "Both models failed: customers cannot get reports right now."
          : "Customers still get reports from the working model, but there is no backup until this is fixed.",
        "",
        "Netlify project explain-my-contract-review, function model-health.",
      ].join("\n"),
    }),
  });
  if (!response.ok) throw new Error(`Alert email failed with HTTP ${response.status}.`);
  return { checks, alerted: true };
}

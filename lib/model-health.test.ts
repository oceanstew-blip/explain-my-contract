import { describe, expect, it } from "vitest";

import { runModelHealthCheck } from "./model-health";

function fakeFetch(failHost?: string) {
  const calls: string[] = [];
  const impl = (async (url: string | URL | Request) => {
    const href = String(url);
    calls.push(href);
    return new Response("{}", { status: failHost && href.includes(failHost) ? 503 : 200 });
  }) as typeof fetch;
  return { calls, impl };
}

const env = { OPENAI_API_KEY: "k", OPENAI_MODEL: "gpt-6-luna", GEMINI_API_KEY: "k", GEMINI_MODEL: "gemini-3.5-flash", RESEND_API_KEY: "k", REPORT_EMAIL_FROM: "a@b.c" };

describe("model health check", () => {
  it("checks the primary and the backup and sends nothing when both answer", async () => {
    const { calls, impl } = fakeFetch();
    const result = await runModelHealthCheck(env, impl);
    expect(result.alerted).toBe(false);
    expect(result.checks.map((c) => c.model)).toEqual(["gpt-6-luna", "gemini-3.5-flash"]);
    expect(calls.some((u) => u.includes("resend"))).toBe(false);
  });

  it("emails an alert when the backup fails", async () => {
    const { calls, impl } = fakeFetch("generativelanguage");
    const result = await runModelHealthCheck(env, impl);
    expect(result.alerted).toBe(true);
    expect(calls.filter((u) => u.includes("api.resend.com"))).toHaveLength(1);
  });
});

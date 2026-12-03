import { describe, expect, it, vi } from "vitest";
import { analyzeWithFallback } from "./analysis-providers";

const base = () => ({ requestSignal: new AbortController().signal, primaryTimeoutMs: 1_000, onFallback: vi.fn() });

describe("analyzeWithFallback", () => {
  it("uses the primary and never calls the fallback", async () => {
    const fallback = vi.fn();
    await expect(analyzeWithFallback({ ...base(), primary: async () => "openai", fallback })).resolves.toBe("openai");
    expect(fallback).not.toHaveBeenCalled();
  });

  it("falls back when the primary fails", async () => {
    const options = base();
    const failure = new Error("down");
    await expect(analyzeWithFallback({ ...options, primary: async () => { throw failure; }, fallback: async () => "gemini" })).resolves.toBe("gemini");
    expect(options.onFallback).toHaveBeenCalledWith(failure);
  });

  it("falls back when the primary runs out of time", async () => {
    const primary = (signal: AbortSignal) => new Promise<string>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
    await expect(analyzeWithFallback({ ...base(), primaryTimeoutMs: 5, primary, fallback: async () => "gemini" })).resolves.toBe("gemini");
  });

  it("does not fall back after the request is cancelled", async () => {
    const request = new AbortController();
    const fallback = vi.fn();
    await expect(analyzeWithFallback({ ...base(), requestSignal: request.signal, primary: async () => { request.abort(); throw new Error("cancelled"); }, fallback })).rejects.toThrow("cancelled");
    expect(fallback).not.toHaveBeenCalled();
  });

  it("goes straight to the fallback without a primary", async () => {
    const options = base();
    await expect(analyzeWithFallback({ ...options, primary: undefined, fallback: async () => "gemini" })).resolves.toBe("gemini");
    expect(options.onFallback).not.toHaveBeenCalled();
  });
});

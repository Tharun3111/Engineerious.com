import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { env, isDbConfigured, requireEnv } from "@/lib/env";
import { complete, llmConfigured } from "@/lib/llm";

vi.mock("@/lib/env", async (original) => {
  const actual = await original<typeof import("@/lib/env")>();
  return { ...actual, env: actual.env };
});

const mutable = env as { -readonly [K in keyof typeof env]: (typeof env)[K] };
const fetchMock = vi.fn();
const ask = { system: "S", prompt: "P" };

function setKeys(anthropic?: string, openai?: string) {
  mutable.anthropicApiKey = anthropic;
  mutable.openaiApiKey = openai;
  vi.stubGlobal("fetch", fetchMock);
}
const reply = (body: unknown, status = 200) =>
  fetchMock.mockResolvedValueOnce(new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
const request = () => JSON.parse(fetchMock.mock.calls[0][1].body);

afterEach(() => {
  setKeys();
  mutable.databaseUrl = undefined;
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("LLM client", () => {
  it("refuses to run without credentials", async () => {
    setKeys();
    expect(llmConfigured()).toBe(false);
    await expect(complete(ask)).rejects.toThrow("No LLM credentials");
  });

  it("prefers Anthropic, joins text blocks, and omits temperature", async () => {
    setKeys("a-key", "o-key");
    expect(llmConfigured()).toBe(true);
    reply({ content: [{ type: "thinking" }, { type: "text", text: " one " }, { type: "text" }, { type: "text", text: "two" }] });
    expect(await complete({ ...ask, model: "m", maxTokens: 5 })).toBe("one two");
    expect(request()).toEqual({ model: "m", max_tokens: 5, system: "S", messages: [{ role: "user", content: "P" }] });
  });

  it("asks for a fixed answer format only when given one", async () => {
    setKeys("a-key");
    reply({ content: [{ type: "text", text: "{}" }] });
    await complete({ ...ask, schema: z.object({ name: z.string() }) });
    expect(request().output_config).toEqual({ format: { type: "json_schema", schema: expect.objectContaining({ required: ["name"], additionalProperties: false }) } });
  });

  it("uses the configured default model", async () => {
    setKeys("a-key");
    reply({ content: [{ type: "text", text: "x" }] });
    await complete(ask);
    expect(request()).toMatchObject({ model: env.llmModel, max_tokens: 2000 });
  });

  it.each([
    [{ content: [{ type: "thinking" }], stop_reason: "max_tokens" }, /stop_reason: max_tokens, blocks: thinking/],
    [{}, /stop_reason: unknown, blocks: none/],
  ])("explains an empty Anthropic answer", async (body, message) => {
    setKeys("a-key");
    reply(body);
    await expect(complete(ask)).rejects.toThrow(message);
  });

  it("surfaces provider errors from both APIs", async () => {
    setKeys("a-key");
    reply("overloaded", 529);
    await expect(complete(ask)).rejects.toThrow("Anthropic API 529: overloaded");
    setKeys(undefined, "o-key");
    reply("bad", 400);
    await expect(complete(ask)).rejects.toThrow("OpenAI API 400: bad");
  });

  it("falls back to OpenAI with explicit, configured, then default models", async () => {
    setKeys(undefined, "o-key");
    reply({ choices: [{ message: { content: " hi " } }] });
    expect(await complete({ ...ask, model: "explicit" })).toBe("hi");
    expect(request().model).toBe("explicit");

    fetchMock.mockReset();
    vi.stubEnv("OPENAI_MODEL", "configured");
    reply({});
    expect(await complete(ask)).toBe("");
    expect(request().model).toBe("configured");

    fetchMock.mockReset();
    vi.stubEnv("OPENAI_MODEL", undefined);
    reply({ choices: [] });
    await complete(ask);
    expect(request().model).toBe("gpt-4.1");
  });
});

describe("environment access", () => {
  it("returns set values and names missing ones", () => {
    mutable.databaseUrl = "postgresql://x";
    expect(requireEnv("databaseUrl")).toBe("postgresql://x");
    expect(isDbConfigured()).toBe(true);
    for (const value of [undefined, ""]) {
      mutable.databaseUrl = value;
      expect(() => requireEnv("databaseUrl")).toThrow("databaseUrl");
      expect(isDbConfigured()).toBe(false);
    }
  });

  it("stays on the cheapest model whatever the environment says", async () => {
    vi.resetModules();
    vi.stubEnv("LLM_MODEL", "a");
    vi.stubEnv("LLM_MODEL_PREMIUM", "b");
    vi.stubEnv("EXPLAIN_MODEL", "c");
    vi.stubEnv("EXPLAIN_DAILY_BUDGET_USD", "5");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://x.dev");
    const { env: custom } = await vi.importActual<typeof import("@/lib/env")>("@/lib/env");
    expect([custom.llmModel, custom.llmModelPremium, custom.explainModel]).toEqual(Array(3).fill("claude-haiku-5-5"));
    expect(custom.explainDailyBudgetUsd).toBe(0.05);
    expect(custom.siteUrl).toBe("https://x.dev");
  });
});

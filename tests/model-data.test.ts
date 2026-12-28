import { describe, expect, it } from "vitest";

import { matchRatings, parseCatalogue } from "@/lib/model-data";
import { bestRating, costPerThousand, formatPrice, formatTokens, isTask, labName, taskLabel } from "@/lib/models";
import { catalogueOf, ratingRow, sourceModel } from "@/tests/model-fixtures";

const parse = (provider: string, ...list: ReturnType<typeof sourceModel>[]) => parseCatalogue(catalogueOf({ [provider]: list }));
const slugs = (provider: string, ...list: ReturnType<typeof sourceModel>[]) => parse(provider, ...list).map(({ slug }) => slug);

describe("parseCatalogue", () => {
  it("reads a model into our shape", () => {
    expect(parse("openai", sourceModel("gpt-9", "GPT-9", { cost: { input: 1, output: 4, cache_read: 0.1, tiers: [{}] } }))).toEqual([{
      slug: "gpt-9", lab: "openai",
      spec: {
        name: "GPT-9", description: "Placeholder description of GPT-9.", releasedOn: "2026-01-02", status: "current", openWeights: false,
        contextTokens: 200_000, outputTokens: 8_000, inputs: ["text", "image"], reasoning: true, tools: true, priceInput: 1, priceOutput: 4, priceCached: 0.1, longPromptsCostMore: true,
      },
    }]);
  });

  it("fills gaps honestly", () => {
    const bare = { id: "gpt-9", name: "GPT-9", modalities: { input: ["text"], output: ["text"] }, limit: { context: 1 } };
    expect(parse("openai", bare as never)[0].spec).toMatchObject({
      description: null, releasedOn: null, openWeights: false, outputTokens: null, reasoning: false, tools: false, priceInput: null, priceOutput: null, priceCached: null, longPromptsCostMore: false,
    });
    expect(parse("openai", sourceModel("gpt-9", "GPT-9", { description: " ", release_date: "2026-01", limit: { context: 5, output: 0 } }))[0].spec)
      .toMatchObject({ description: null, releasedOn: null, outputTokens: null });
  });

  it.each([[{ input: 0, output: 0 }], [null], [{ input: -1, output: 2 }], [{ input: "2", output: 2 }], [{ input: 2 }], [{ input: 2, output: 10_001 }]])(
    "shows no price for %j", (cost) => expect(parse("openai", sourceModel("gpt-9", "GPT-9", { cost }))[0].spec).toMatchObject({ priceInput: null, priceOutput: null }));

  it("ignores an unreadable cached price without losing the others", () => {
    expect(parse("openai", sourceModel("gpt-9", "GPT-9", { cost: { input: 1, output: 4, cache_read: "free" } }))[0].spec)
      .toMatchObject({ priceInput: 1, priceOutput: 4, priceCached: null });
  });

  it("keeps a price where only the answers are charged", () => {
    expect(parse("openai", sourceModel("gpt-9", "GPT-9", { cost: { input: 0, output: 2 } }))[0].spec).toMatchObject({ priceInput: 0, priceOutput: 2 });
  });

  it.each([["deprecated", "retired"], ["beta", "preview"], ["alpha", "preview"], [null, "current"]])("reads status %s as %s", (status, expected) => {
    expect(parse("openai", sourceModel("gpt-9", "GPT-9", { status }))[0].spec.status).toBe(expected);
  });

  it("leaves out other labs' models, narrow models, moving aliases and other media", () => {
    expect(slugs("alibaba", sourceModel("qwen9", "Qwen9"), sourceModel("glm-5", "GLM-5"), sourceModel("qwen-mt-plus", "Qwen-MT"), sourceModel("qwen-vl-ocr", "Qwen OCR"))).toEqual(["qwen9"]);
    expect(slugs("openai",
      sourceModel("gpt-9-healthcare", "GPT-9 Healthcare"), sourceModel("gpt-latest", "GPT"), sourceModel("gpt-8", "GPT-8 (latest)"),
      sourceModel("gpt-image", "Image", { type: "image" }), sourceModel("gpt-draw", "Draw", { modalities: { input: ["text"], output: ["image"] } }),
      sourceModel("gpt-ears", "Ears", { modalities: { input: ["audio"], output: ["text"] } }))).toEqual([]);
  });

  it("skips malformed entries and providers without losing the rest", () => {
    const raw = { ...catalogueOf({ openai: [sourceModel("gpt-9", "GPT-9")] }), google: "broken", meta: { models: { a: null, b: { id: "muse-1" }, c: sourceModel("muse-2", "Muse 2", { limit: { context: 0 } }) } } };
    expect(parseCatalogue(raw).map(({ slug }) => slug)).toEqual(["gpt-9"]);
    expect(parseCatalogue({})).toEqual([]);
    expect(() => parseCatalogue("<html>")).toThrow();
  });

  it("uses the lab's permanent id, not an API alias that can move", () => {
    expect(slugs("deepseek", sourceModel("deepseek-flash", "DeepSeek V9", { canonical_model_id: "deepseek/deepseek-v9-0101" }))).toEqual(["deepseek-v9-0101"]);
    expect(slugs("openai", sourceModel("gpt-9", "GPT-9", { canonical_model_id: "other/thing" }))).toEqual(["gpt-9"]);
    expect(slugs("openai", sourceModel("gpt-9", "GPT-9", { canonical_model_id: "openai/" }))).toEqual(["gpt-9"]);
  });

  it("lists a model once, under its own name rather than an alias's", () => {
    const own = sourceModel("gpt-9-sol", "GPT-9 Sol", { canonical_model_id: "openai/gpt-9-sol" });
    const alias = sourceModel("gpt-9", "GPT-9", { canonical_model_id: "openai/gpt-9-sol" });
    for (const order of [[own, alias], [alias, own]]) expect(parse("openai", ...order).map(({ spec }) => spec.name)).toEqual(["GPT-9 Sol"]);
    expect(slugs("cohere", sourceModel("command-9.0", "Command 9"), sourceModel("command-9-0", "Command 9"))).toEqual(["command-9-0"]);
  });

  it("makes addresses that work in a URL", () => {
    expect(slugs("amazon-bedrock", sourceModel("amazon.nova-9-lite-v1:0", "Nova 9 Lite"), sourceModel("eu.amazon.nova-9-lite-v1:0", "Nova 9 Lite (EU)"))).toEqual(["nova-9-lite"]);
    expect(slugs("nvidia", sourceModel("nvidia/nemotron-9_x", "Nemotron 9"))).toEqual(["nemotron-9-x"]);
    expect(slugs("openai", sourceModel("gpt/", "Nothing left"))).toEqual([]);
  });
});

describe("matchRatings", () => {
  const entries = [
    ...parse("openai", sourceModel("gpt-9", "GPT-9"), sourceModel("gpt-9.5", "GPT-9.5")),
    ...parse("google", sourceModel("gemma-9-it", "Gemma 9 IT")),
    ...parse("nvidia", sourceModel("nvidia/nemotron-9", "Nemotron 9")),
    ...parse("meta", sourceModel("muse-ember-1.0", "Muse Ember")),
  ];
  const match = (...rows: unknown[]) => matchRatings(entries, rows);

  it("matches by lab and exact name, in the ways the two sources write it", () => {
    const found = match(
      ratingRow("GPT-9 (High)", "openai", 1500), ratingRow("Gemma 9", "google", 1400),
      ratingRow("NVIDIA-Nemotron-9 (NVFP4)", "nvidia", 1300), ratingRow("Muse Ember 1.0 (Max)", "meta", 1450));
    expect([...found].map(([slug, ratings]) => [slug, ratings.overall![0].rating])).toEqual([["gpt-9", 1500], ["gemma-9-it", 1400], ["nemotron-9", 1300], ["muse-ember-1.0", 1450]]);
    expect(found.get("gpt-9")!.overall).toEqual([{ rating: 1500, lower: 1495, upper: 1505, votes: 1200, setting: "High" }]);
  });

  it("never guesses", () => {
    expect(match(
      ratingRow("GPT-9 Mini", "openai", 1500), ratingRow("GPT-95", "openai", 1500), ratingRow("GPT-9 Preview (High)", "openai", 1500),
      ratingRow("GPT-9", "google", 1500), ratingRow("GPT-9", "someone-new", 1500)).size).toBe(0);
  });

  it("ignores rows it cannot trust or does not use", () => {
    expect(match(
      null, {}, ratingRow("GPT-9", "openai", 1500, { category: "polish" }), ratingRow("GPT-9", "openai", 1500, { vote_count: 0 }),
      ratingRow("GPT-9", "openai", 1500, { rating_lower: 1600 }), ratingRow("GPT-9", "openai", 1500, { rating_upper: 1400 }), ratingRow("GPT-9", "openai", Number.NaN)).size).toBe(0);
  });

  it("lists each setting once, best first, trusting the entry with more votes", () => {
    const found = match(
      ratingRow("GPT-9", "openai", 1450), ratingRow("GPT-9 (xHigh)", "openai", 1500), ratingRow("GPT-9 (High, 32K, 20260102)", "openai", 1480),
      ratingRow("GPT-9 (xHigh)", "openai", 1700, { vote_count: 5 }), ratingRow("GPT-9", "openai", 1455, { vote_count: 9_000 }), ratingRow("GPT-9 ( )", "openai", 1, { rating_lower: 0.5, vote_count: 1 }));
    expect(found.get("gpt-9")!.overall!.map(({ rating, setting }) => [rating, setting])).toEqual([[1500, "Extra high"], [1480, "High, 32K, version 20260102"], [1455, null]]);
  });

  it("keeps tasks apart", () => {
    const ratings = match(ratingRow("GPT-9", "openai", 1450), ratingRow("GPT-9", "openai", 1520, { category: "coding" })).get("gpt-9")!;
    expect([ratings.overall![0].rating, ratings.coding![0].rating, ratings.maths]).toEqual([1450, 1520, undefined]);
    expect(bestRating({ ratings }, "coding")!.rating).toBe(1520);
    expect(bestRating({ ratings }, "maths")).toBeNull();
  });
});

describe("numbers and names", () => {
  it.each([[4, "$4"], [12.5, "$12.50"], [10.504, "$10.50"], [0.435, "$0.435"], [0.1, "$0.10"], [0.0375, "$0.0375"], [0.03, "$0.03"], [0, "$0"], [999.999, "$1000"]])("writes %d as %s", (value, text) => expect(formatPrice(value)).toBe(text));
  it.each([[512, "512"], [8_000, "8K"], [262_144, "262K"], [999_499, "999K"], [999_500, "1M"], [1_048_576, "1.05M"], [2_000_000, "2M"]])("writes %d tokens as %s", (value, text) => expect(formatTokens(value)).toBe(text));
  it("costs a thousand questions only when both prices are known", () => {
    expect(costPerThousand({ priceInput: 4, priceOutput: 20 })).toBe(14);
    expect(costPerThousand({ priceInput: null, priceOutput: 20 })).toBeNull();
    expect(costPerThousand({ priceInput: 4, priceOutput: null })).toBeNull();
  });
  it("names labs and tasks", () => {
    expect([labName("zai"), labName("retired-lab"), taskLabel("maths"), isTask("maths"), isTask("math"), isTask(["maths"])]).toEqual(["Z.ai", "retired-lab", "Maths", true, false, false]);
  });
});

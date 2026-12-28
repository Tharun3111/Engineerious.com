import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ModelView } from "@/lib/models";
import { makeModel, rating } from "@/tests/model-fixtures";

const m = vi.hoisted(() => ({ list: { models: [], error: null } as { models: unknown[]; error: string | null }, stories: [] as { title: string }[] }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); }, redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); } }));
vi.mock("@/lib/model-queries", async (original) => ({
  ...(await original<typeof import("@/lib/model-queries")>()),
  getModels: () => Promise.resolve(m.list),
  getModel: (slug: string) => Promise.resolve({ ...m.list, model: (m.list.models as ModelView[]).find((model) => model.slug === slug) ?? null }),
}));
vi.mock("@/lib/story-queries", () => ({ getStories: () => Promise.resolve({ stories: m.stories, hasMore: false, error: null }) }));
vi.mock("@/components/StoryFeed", () => ({ StoryFeed: ({ feed }: { feed: { stories: { title: string }[] } }) => feed.stories.map(({ title }) => <p key={title}>{title}</p>) }));
vi.mock("@/components/NewsletterCTA", () => ({ NewsletterCTA: () => null }));

import ModelPage, { generateMetadata as modelMetadata, mentions, modelJsonLd } from "@/app/models/[slug]/page";
import ComparePage, { metadata as compareMetadata } from "@/app/models/compare/page";
import ModelsPage, { generateMetadata as listMetadata } from "@/app/models/page";
import { describeChange, ModelChanges } from "@/components/ModelChanges";
import { RatingRange, ratingScale } from "@/components/RatingRange";

type Params = Record<string, string | string[]>;
/** Without tags or comments, so tests read what a person reads. */
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const list = async (params: Params = {}) => renderToStaticMarkup(await ModelsPage({ searchParams: Promise.resolve(params) }));
const compare = async (value: string | string[] = [], task?: string) => renderToStaticMarkup(await ComparePage({ searchParams: Promise.resolve({ m: value, task }) }));
const page = async (slug = "top") => renderToStaticMarkup(await ModelPage({ params: Promise.resolve({ slug }) }));
const meta = (slug = "top") => modelMetadata({ params: Promise.resolve({ slug }) });

const top = makeModel("top", { name: "Top 9", priceCached: 0.2, ratings: { overall: [rating(1500, { setting: "High" }), rating(1480, { setting: "Low" }), rating(1470)], coding: [rating(1550)] }, ratedOn: "2026-12-23" });
const rival = makeModel("rival", { name: "Rival 2", lab: "meta", openWeights: true, priceInput: null, priceOutput: null, ratings: { overall: [rating(1490)] } });
const bare = makeModel("bare", { name: "Bare 1", lab: "xai", outputTokens: null, releasedOn: null, reasoning: false, tools: false, priceInput: null, priceOutput: null });

beforeEach(() => {
  m.list = { models: [top, rival, bare], error: null };
  m.stories = [];
});

describe("models page", () => {
  it("suggests, lists and credits", async () => {
    const html = await list();
    expect(html).toContain('data-feed-state="ok"');
    expect(text(html)).toContain("Highest rated OpenAI");
    expect(text(html)).toMatch(/Highest rated OpenAI 1500 Rating, likely \d+ to \d+ Top 9/);
    expect(text(html)).toContain("Best open model Meta");
    expect(text(html)).toContain("3 models");
    expect(text(html)).toContain("Not rated");
    expect(text(html)).toContain("published December 23, 2026");
    expect(html).toContain("creativecommons.org/licenses/by/4.0/");
    expect(html).toContain('name="m" value="top"');
    expect(text(html)).not.toMatch(/What changed|Show all/);
  });

  it("answers the question asked, and keeps the form filled in", async () => {
    const html = await list({ task: "coding", budget: "mid", lab: "openai", retired: "1" });
    expect(text(html)).toContain("Good places to start for coding");
    expect(text(html)).toContain("1 model ");
    for (const value of ["coding", "mid", "openai"]) expect(html).toMatch(new RegExp(`<option value="${value}" selected`));
    expect(html).toMatch(/name="retired"[^>]*checked/);
    expect(await list({ open: "1" })).toMatch(/<option value="1" selected/);
  });

  it("sends an address that spells out untouched choices to the short one", async () => {
    await expect(list({ task: "overall", budget: "any", open: "", lab: "" })).rejects.toThrow(/^REDIRECT \/models$/);
    await expect(list({ task: "coding", budget: "any", open: "", lab: "", retired: "1" })).rejects.toThrow("REDIRECT /models?task=coding&retired=1");
  });

  it("marks previews and retired models", async () => {
    m.list.models = [makeModel("p", { status: "preview" }), makeModel("r", { status: "retired" })];
    expect(text(await list({ retired: "1" }))).toMatch(/OpenAI, preview.*OpenAI, retired/);
  });

  it("shows 25 at first and all on request", async () => {
    m.list.models = Array.from({ length: 26 }, (_, i) => makeModel(`m${i}`));
    const html = await list({ budget: "mid" });
    expect(html.match(/name="m"/g)).toHaveLength(25);
    expect(html).toContain('href="/models?budget=mid&amp;all=1"');
    const all = await list({ all: "1" });
    expect(all.match(/name="m"/g)).toHaveLength(26);
    expect(all).not.toContain("Show all");
  });

  it("shows recent changes with the model's name", async () => {
    m.list.models = [{ ...top, changes: [{ date: "2026-12-20", kind: "added" }] }];
    expect(text(await list())).toMatch(/What changed Top 9 Now available December 20, 2026/);
  });

  it("tells an outage, an empty catalogue and an impossible request apart", async () => {
    expect(text(await list({ lab: "cohere" }))).toContain("No model fits all of that.");
    m.list = { models: [], error: null };
    const empty = await list();
    expect(empty).toContain('data-feed-state="empty"');
    expect(text(empty)).toContain("No models yet.");
    expect(empty).not.toContain("creativecommons");
    m.list = { models: [], error: "down" };
    const failed = await list();
    expect(failed).toContain('data-feed-state="error"');
    expect(failed).not.toContain("down");
  });

  it("offers search engines one address per task", async () => {
    const read = (params: Params) => listMetadata({ searchParams: Promise.resolve(params) });
    expect(await read({})).toMatchObject({ title: "Compare AI models: ratings, prices and limits", alternates: { canonical: "/models" } });
    expect(await read({ task: "maths" })).toMatchObject({ title: "Best AI models for maths", alternates: { canonical: "/models?task=maths" } });
    expect(await read({ task: "maths" })).not.toHaveProperty("robots");
    expect(await read({ task: "maths", budget: "low" })).toMatchObject({ alternates: { canonical: "/models?task=maths" }, robots: { index: false } });
  });
});

describe("compare page", () => {
  it("puts models side by side", async () => {
    const html = await compare(["top", "rival", "bare"]);
    expect(html).toContain('data-feed-state="ok"');
    expect(html.match(/scope="col"/g)).toHaveLength(3);
    expect(text(html)).toMatch(/Per 1,000 questions \$7 No list price No list price/);
    expect(text(html)).toMatch(/Price in when cached, per million tokens \$0\.20 Not listed Not listed/);
    expect(text(html)).toMatch(/You can run it yourself No Yes, open No/);
    expect(text(html)).toMatch(/Thinks before answering Yes Yes No Can use tools Yes Yes No/);
    expect(text(html)).toMatch(/Writes up to 8K tokens 8K tokens Not stated/);
    expect(text(html)).toMatch(/Released January 2, 2026 January 2, 2026 Not stated/);
    expect(html).toContain('href="/models/compare?m=rival&amp;m=bare"');
    expect(compareMetadata.robots).toEqual({ index: false, follow: true });
  });
  it("leads with the rating for what the reader chose, and keeps the choice", async () => {
    expect(await list({ task: "coding" })).toContain('<input type="hidden" name="task" value="coding"/>');
    expect(await list()).not.toContain('name="task" value=');
    const html = await compare(["top", "rival", "bare"], "coding");
    expect([...text(html).matchAll(/Rating: ([a-z -]+?) (?:What you chose )?(?:\d|Not)/g)].slice(0, 3).map(([, task]) => task)).toEqual(["coding", "everyday questions", "creative writing"]);
    expect(html.match(/What you chose/g)).toHaveLength(1);
    expect(html).toContain('href="/models?task=coding"');
    expect(html).toContain('href="/models/compare?task=coding&amp;m=rival&amp;m=bare"');
    for (const task of [undefined, "overall", "nonsense"]) {
      const plain = await compare(["top", "rival"], task);
      expect(plain).not.toContain("What you chose");
      expect(text(plain)).toContain("All models");
    }
  });
  it("cannot go below two", async () => {
    m.list.models = [{ ...top, status: "retired" }, rival];
    const html = await compare(["top", "rival"]);
    expect(html).not.toContain("Remove");
    expect(text(html)).toContain("OpenAI, being retired");
  });
  it("credits undated ratings without inventing a date", async () => {
    expect(text(await compare(["rival", "bare"]))).not.toContain("published");
  });
  it("explains what to do with too few or too many", async () => {
    expect(text(await compare())).toContain("No models chosen yet. Tick two to four");
    expect(text(await compare(["top", "nope"]))).toContain("Only Top 9 is chosen.");
    m.list.models = ["a", "b", "c", "d", "e"].map((slug) => makeModel(slug));
    const html = await compare(["a", "b", "c", "d", "e"]);
    expect(text(html)).toContain("these are the first 4 you ticked");
    expect(html.match(/scope="col"/g)).toHaveLength(4);
  });
  it("says when it cannot load", async () => {
    m.list = { models: [], error: "down" };
    expect(await compare(["top"])).toContain('data-feed-state="error"');
  });
});

describe("model page", () => {
  it("shows price, limits, ratings, settings and rivals", async () => {
    const html = text(await page());
    expect(html).toContain("By OpenAI, released January 2, 2026");
    expect(html).toContain("1,000 questions cost about $7");
    expect(html).toContain("$2 in, $10 out");
    expect(html).toMatch(/Everyday questions 1,200 votes, High/);
    expect(html).toMatch(/Coding 1,200 votes 1550/);
    expect(html).toMatch(/The same model at other settings Low .*Setting not named/);
    expect(html).toMatch(/Closest rivals Rival 2 Meta/);
    expect(await page()).toContain('href="/models/compare?m=top&amp;m=rival"');
    expect(await page()).toContain('href="/models/cost#top"');
    expect(html).not.toMatch(/retiring|preview|Very long prompts|What changed|In the news|over time/);
  });

  it("admits what is not known", async () => {
    const html = text(await page("bare"));
    expect(html).toContain("Not rated. We have no Arena rating");
    expect(html.match(/No list price/g)).toHaveLength(2);
    expect(html).toContain("Thinks and uses tools Neither");
    expect(html).not.toMatch(/released|Closest rivals|Work out your monthly cost/);
  });

  it.each([[true, false, "Thinks, no tools"], [false, true, "Tools, no thinking"], [true, true, "Both"]])("describes thinking %s and tools %s", async (reasoning, tools, expected) => {
    m.list.models = [{ ...top, reasoning, tools }];
    expect(text(await page())).toContain(expected);
  });

  it("warns about retirement, previews and long prompts", async () => {
    m.list.models = [{ ...top, status: "retired", longPromptsCostMore: true, description: "Short text.", openWeights: true }];
    const html = text(await page());
    for (const part of ["The lab is retiring this model.", "Very long prompts cost more", "Short text.", "Yes, it is open"]) expect(html).toContain(part);
    expect(html).not.toContain("Work out your monthly cost");
    m.list.models = [{ ...top, status: "preview" }];
    expect(text(await page())).toContain("This is a preview.");
  });

  it("shows its history and its news", async () => {
    m.list.models = [{ ...top, changes: [{ date: "2026-12-01", kind: "retired" }], ratingHistory: [{ date: "2026-12-23", ...rating(1500) }, { date: "2026-12-10", ...rating(1490) }] }];
    m.stories = [{ title: "Top 9 is out" }, { title: "Top 9.5 is out" }, { title: "Something else" }];
    const html = text(await page());
    expect(html).toMatch(/Rating over time December 23, 2026 .*December 10, 2026/);
    expect(html).toMatch(/What changed Being retired December 1, 2026/);
    expect(html).toContain("In the news Top 9 is out");
    expect(html).not.toMatch(/Top 9\.5|Something else/);
  });

  it("tells a missing model from an outage", async () => {
    await expect(page("nope")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await meta("nope")).toMatchObject({ title: "Model not found", robots: { index: false } });
    m.list = { models: [], error: "down" };
    expect(await page()).toContain('data-feed-state="error"');
    expect(await meta()).toEqual({ title: "AI models" });
  });

  it("describes itself to search engines", async () => {
    expect(await meta()).toMatchObject({ title: "Top 9: price, rating and limits", description: expect.stringContaining("rated 1500 by people comparing answers, $7 per"), alternates: { canonical: "/models/top" }, robots: { index: true } });
    expect(await meta("bare")).toMatchObject({ description: expect.stringContaining("not rated yet, with no list price."), robots: { index: false } });
    expect(modelJsonLd(top, "https://x.dev/").itemListElement[2]).toMatchObject({ name: "Top 9", item: "https://x.dev/models/top" });
  });
});

describe("mentions", () => {
  it.each([["OpenAI ships GPT-5", true], ["GPT 5: what changed", true], ["GPT-5. And more", true], ["GPT-5.5 is here", false], ["GPT-5o is here", false], ["ChatGPT-5 rumour", false], ["Nothing", false]])("%s", (title, expected) => expect(mentions(title, "GPT-5")).toBe(expected));
});

describe("describeChange", () => {
  const price = (from: [number, number], to: [number, number]) => describeChange({ date: "d", kind: "price", from, to });
  it("says which way a price moved", () => {
    expect(price([2, 10], [1, 5])).toBe("Price cut per million tokens: $2 in, $10 out → $1 in, $5 out");
    expect(price([1, 5], [2, 10])).toContain("Price rise");
    expect(price([1, 6], [2, 4])).toContain("Price change");
  });
  it("covers every other kind", () => {
    expect(describeChange({ date: "d", kind: "context", from: 200_000, to: 1_000_000 })).toBe("Reads up to 1M tokens, was 200K");
    expect([describeChange({ date: "d", kind: "added" }), describeChange({ date: "d", kind: "retired" })]).toEqual(["Now available", "Being retired"]);
    expect(renderToStaticMarkup(<ModelChanges news={[{ model: top, change: { date: "2026-12-01", kind: "added" } }]} />)).not.toContain("Top 9");
  });
});

describe("RatingRange", () => {
  it("places the bar on the shared scale", () => {
    const scale = ratingScale([rating(1500), null, rating(1410)]);
    expect(scale).toEqual({ min: 1405, max: 1505 });
    expect(renderToStaticMarkup(<RatingRange rating={rating(1500)} scale={scale} />)).toContain("left:90%;width:10%");
    expect(renderToStaticMarkup(<RatingRange rating={null} scale={scale} />)).toContain("Not rated");
  });
  it("never divides by zero, and keeps the bar in view", () => {
    expect(ratingScale([])).toEqual({ min: 0, max: 1 });
    const exact = rating(1500, { lower: 1500, upper: 1500 });
    expect(renderToStaticMarkup(<RatingRange rating={exact} scale={ratingScale([exact])} />)).toContain("left:0%;width:0%");
    expect(renderToStaticMarkup(<RatingRange rating={exact} scale={{ min: 1400, max: 1500 }} />)).toContain("left:98%");
  });
});

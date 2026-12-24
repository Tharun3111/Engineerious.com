import { describe, expect, it } from "vitest";

import { computeScore, storyWeight } from "@/lib/ranking";
import { buildCorpus, cleanHeadline, groupStories, similarity, terms, withinWindow } from "@/lib/story-cluster";
import { isAiStory } from "@/lib/story-relevance";
import { classifyTopics, isStoryTopic, STORY_TOPICS, storyTopicLabel } from "@/lib/story-topics";
import {
  describeStory, excerptOf, itemTime, pickLead, publisherKey, storySlug, toStoryView, type StoryItem,
} from "@/lib/stories";
import { timeGap } from "@/lib/time-gap";

const T0 = new Date("2026-12-23T12:00:00Z");
const at = (hours: number) => new Date(T0.getTime() + hours * 3_600_000);
const report = (title: string, hours = 0, summary: string | null = null) => ({ title, summary, publishedAt: at(hours) });

/** Real headlines from 2026-12-24, including the pairs that are easy to confuse. */
const FEED = [
  report("OpenAI halts AI experiment after agents begin pursuing own goals", 0),
  report("OpenAI Halts Experimental AI After Agents Pursue Own Goals", 1),
  report("S&P downgrades Nvidia rating to 'AA-'", 2),
  report("Nvidia credit rating cut by S&P", 3),
  report("Friend's AI pendant now does errands, for a whopping $999 a month", 4),
  report("Friend's AI pendant is now $999 per month", 5),
  report("Advancing frontier cyber defense with Gemini Titanium", 6),
  report("Gemini Decision 2: A frontier decision model", 7),
  report("How Gemini 4 is helping scientists accelerate their research", 8),
  report("Anthropic wants to solve biology. It needs scientists' help.", 9),
  report("GLM-5.4 Weights Released", 10),
  report("Firecracker vs. GVisor for AI Agent Sandboxes", 11),
  report("McKinsey curbs 'mindless' AI spending by consultants as costs soar", 12),
  report("Claude is refusing to do a ton of math now", 13),
];

describe("grouping", () => {
  it("joins the same event and keeps lookalikes apart", () => {
    const groups = groupStories(FEED).filter((group) => group.members.length > 1);
    expect(groups.map((group) => group.members.map((member) => FEED.indexOf(member)))).toEqual([[0, 1], [2, 3], [4, 5]]);
  });

  it("does not depend on input order", () => {
    const shape = (input: typeof FEED) =>
      groupStories(input).map((group) => group.members.map((member) => member.title).sort().join("|")).sort();
    expect(shape([...FEED].reverse())).toEqual(shape(FEED));
  });

  it("adds late coverage to an existing story and leaves other stories whole", () => {
    const groups = groupStories([FEED[1], FEED[10]], [
      { id: "halt", members: [FEED[0]] },
      { id: "nvidia", members: [FEED[2], FEED[3]] },
    ]);
    expect(groups.map((group) => [group.id, group.members.length])).toEqual([["halt", 2], ["nvidia", 2], [null, 1]]);
  });

  it("starts a new story when the old one has gone quiet", () => {
    const late = report(FEED[0].title, 73);
    expect(groupStories([late], [{ id: 1, members: [FEED[0]] }])).toHaveLength(2);
    expect(withinWindow(at(0), at(72))).toBe(true);
    expect(withinWindow(at(72.01), at(0))).toBe(false);
  });

  it("chooses the closest story when several could match", () => {
    const near = report("Nvidia credit rating cut by S&P again", 4);
    const weak = { id: "weak", members: [report("S&P credit rating outlook for Nvidia suppliers", 1)] };
    const strong = { id: "strong", members: [FEED[3]] };
    for (const existing of [[weak, strong], [strong, weak]]) {
      const joined = groupStories([near], existing).find((group) => group.members.includes(near));
      expect(joined?.id).toBe("strong");
    }
  });

  it("never merges different versions of one product", () => {
    const corpus = buildCorpus(FEED);
    const compare = (a: string, b: string) => similarity(report(a), report(b), corpus);
    expect(compare("Moonshot ships Kimi 3.1 Flash", "Moonshot ships Kimi 3.2 Flash")).toBe(0);
    expect(compare("Moonshot ships Kimi 3.2 Flash", "Moonshot ships Kimi 3.2 Flash")).toBeCloseTo(1);
    // Years and shared versions are not a conflict.
    expect(compare("Robot sales in 2026 jump", "Robot sales in 2027 jump")).toBeGreaterThan(0);
    expect(compare("Kimi 3.1 and Kimi 3.2 compared", "Kimi 3.2 compared")).toBeGreaterThan(0);
  });

  it("does not mistake amounts and dates for versions", () => {
    const corpus = buildCorpus(FEED);
    const same = (a: string, b: string) => similarity(report(a), report(b), corpus);
    expect(same("Meta cuts 1,000 jobs in AI unit", "Meta cuts 1000 jobs in AI unit")).toBeCloseTo(1);
    expect(terms("1,000,000 users, 12,34")).toEqual(terms("1000000 users 12 34"));
    expect(same("Meta AI unit shuts December 23", "Meta AI unit shuts December 24")).toBeGreaterThan(0);
    expect(same("Anthropic raises 5 billion for chips", "Anthropic raises 5.2 billion for chips")).toBeGreaterThan(0);
    expect(same("Anthropic revenue grows 30% on Claude", "Anthropic revenue grows 31% on Claude")).toBeGreaterThan(0);
    expect(same("Course part 1 on Claude agents", "Course part 2 on Claude agents")).toBe(0);
  });

  it("handles empty input and headlines with no useful words", () => {
    expect(groupStories([])).toEqual([]);
    expect(groupStories([report("The new AI", 0), report("The new AI", 0), report("🤖", 0)])).toHaveLength(3);
  });

  it("weighs summaries, and never matches text without a single term", () => {
    const a = { title: "OpenAI launches Atlas browser", summary: "Atlas browser ships with agents" };
    const corpus = buildCorpus([a, { title: "The of and", summary: null }]);
    expect(similarity(a, { ...a }, corpus)).toBeCloseTo(1);
    expect(similarity(a, { title: "The of and", summary: null }, corpus)).toBe(0);
    expect(corpus.vector(a).weights.has(terms("agents")[0])).toBe(true);
  });

  it("reduces headlines to comparable terms", () => {
    expect(terms("The Company’s GPT-5.6 released café studies, 3 boxes")).toEqual(["company", "gpt-5.6", "cafe", "study", "box"]);
    expect(terms("")).toEqual([]);
  });

  it.each([
    ["Show HN: Quokka – an agent", "Quokka – an agent"],
    ["  Launch HN – Foo ", "Foo"],
    ["Big launch | The Verge", "Big launch"],
    ["Pretraining data [pdf]", "Pretraining data"],
    ["A | B", "A | B"],
  ])("cleans %j", (input, expected) => expect(cleanHeadline(input)).toBe(expected));
});

describe("AI relevance", () => {
  const about = (title: string, summary: string | null = null, sourceSlug = "hn-algolia") => isAiStory({ title, summary, sourceSlug });

  it.each([
    "GLM-5.4 Weights Released", "Moonshot Kimi 3.2 Flash", "Vibe coders take on Strava", "Open models had a moment this year",
    "4k malicious agent skills on skills.sh", "Mixture of Experts explained", "A.I. Is Coming for Your Job", "How A.I. changed schools", "The rise of A.I.", "Nvidia credit rating cut by S&P",
  ])("keeps %j", (title) => expect(about(title)).toBe(true));

  it.each([
    "Stop eating Lady Gaga's Oreos", "UK mountains in the Grand Canyon", "Baby born on passenger plane", "Loyal Puli 1.5",
    "She said the rain was fair", "U.S.A.I.D. cuts food aid", "Tech layoffs are accelerating",
  ])("drops %j", (title) => expect(about(title)).toBe(false));

  it("needs two weak hints, or one plus a clear excerpt", () => {
    expect(about("Robots build solar farms")).toBe(false);
    expect(about("Robots and chips")).toBe(true);
    expect(about("Robots build solar farms", "The machines run on a large language model.")).toBe(true);
    expect(about("Farms get cheaper", "The machines run on a large language model.")).toBe(false);
  });

  it("trusts lab feeds and leaves papers to their own section", () => {
    expect(about("A new chapter", null, "openai-news")).toBe(true);
    expect(about("A large language model", null, "arxiv-cs-ai")).toBe(false);
  });
});

describe("topics", () => {
  it("labels headlines, most mentioned first, three at most", () => {
    expect(classifyTopics(["GLM-5.4 Weights Released"])).toEqual(["models"]);
    expect(classifyTopics(["Nvidia chip lawsuit", "Court rules on Nvidia chips", "Judge delays lawsuit"])).toEqual(["policy", "hardware"]);
    expect(classifyTopics(["Researchers sue startup over agent security chips"])).toHaveLength(3);
    expect(classifyTopics(["Nothing to see"])).toEqual([]);
    expect(classifyTopics([])).toEqual([]);
  });

  it("validates slugs from the URL", () => {
    for (const topic of STORY_TOPICS) expect(storyTopicLabel(topic.slug)).toBe(topic.label);
    expect(storyTopicLabel("nope")).toBeNull();
    for (const bad of ["nope", "", undefined, ["models"], null]) expect(isStoryTopic(bad)).toBe(false);
  });
});

let nextId = 0;
function item(overrides: Partial<StoryItem> = {}): StoryItem {
  nextId += 1;
  return {
    id: nextId, title: `Title ${nextId}`, url: `https://site${nextId}.dev/a`, urlHash: "0123456789abcdef", summary: null,
    source: `Site ${nextId}`, sourceSlug: "site", sourceWeight: 2, points: 0, publishedAt: at(0), firstSeen: at(10), rawJson: null,
    ...overrides,
  };
}

describe("story facts", () => {
  it("ignores publish dates that are missing or later than our fetch", () => {
    expect(itemTime(item({ publishedAt: null }))).toEqual(at(10));
    expect(itemTime(item({ publishedAt: at(11) }))).toEqual(at(10));
    expect(itemTime(item({ publishedAt: at(10) }))).toEqual(at(10));
  });

  it("leads with authority, then votes, then the earliest", () => {
    const [press, lab] = [item(), item({ sourceWeight: 5, publishedAt: at(5) })];
    expect(pickLead([press, lab])).toBe(lab);
    const voted = item({ points: 9, publishedAt: at(5) });
    expect(pickLead([press, voted])).toBe(voted);
    const [first, second] = [item(), item()];
    expect(pickLead([second, first])).toBe(first);
  });

  it("leads with a lab's own post even when only Hacker News carried it", () => {
    const lab = item({ sourceSlug: "hn-algolia", source: "anthropic.com", sourceWeight: 1, points: 1, url: "https://www.anthropic.com/news/x", title: "Introducing X" });
    const rewrite = item({ sourceWeight: 3, points: 900 });
    const view = toStoryView({ id: 1, slug: "x-01234567", topics: [] }, [rewrite, lab])!;
    expect(view).toMatchObject({ title: "Introducing X", lead: { publisher: "Anthropic", isPrimary: true, timeBasis: "shared" } });
  });

  it("never credits a submitter's note to the publisher", () => {
    const note = { summary: "Please feature my post", url: "https://reuters.com/a" };
    const view = (sourceSlug: string) => toStoryView({ id: 1, slug: "x-01234567", topics: [] }, [item({ ...note, sourceSlug })])!;
    expect(view("submission").excerpt).toBeNull();
    expect(view("site").excerpt).toBe("Please feature my post");
  });

  it("counts one voice once", () => {
    expect(publisherKey({ url: "https://deepmind.google/x" })).toBe(publisherKey({ url: "https://blog.google/y" }));
    expect(publisherKey({ url: "https://twitter.com/a" })).toBe(publisherKey({ url: "https://x.com/b" }));
    expect(publisherKey({ url: "https://notdeepmind.google.evil.com" })).toBe("evil.com");
    expect(publisherKey({ url: "https://developers.openai.com/a" })).toBe(publisherKey({ url: "https://openai.com/b" }));
    expect(publisherKey({ url: "https://news.bbc.co.uk/a" })).toBe(publisherKey({ url: "https://www.bbc.com/b" }));
    expect(publisherKey({ url: "https://ann.substack.com/a" })).not.toBe(publisherKey({ url: "https://bob.substack.com/b" }));
    const facts = describeStory([
      item({ url: "https://deepmind.google/x", title: "Gemini Titanium | Google", sourceWeight: 4, publishedAt: at(3) }),
      item({ url: "https://blog.google/y", points: 30 }),
      item({ url: "https://wired.com/z", publishedAt: at(1) }),
    ]);
    expect(facts).toMatchObject({ title: "Gemini Titanium", publisherCount: 2, firstPublishedAt: at(0), lastPublishedAt: at(3) });
    expect(facts.rankWeight).toBe(storyWeight({ sourceWeight: 4, publishers: 2, points: 30 }));
  });

  it("does not let votes on one link outweigh a second publisher", () => {
    const viral = storyWeight({ sourceWeight: 1, publishers: 1, points: 100_000 });
    expect(viral).toBeLessThan(storyWeight({ sourceWeight: 1, publishers: 2, points: 0 }));
    expect(computeScore({ points: 1, sourceWeight: 1, publishedAt: null, firstSeen: T0 }, T0)).toBeGreaterThan(0);
  });

  it.each([
    ["Claude's café: 100% \"done\"!", "claudes-cafe-100-done-01234567"],
    ["日本語", "story-01234567"],
    ["word ".repeat(40), `${"word-".repeat(13)}word-01234567`],
    ["x".repeat(90), `${"x".repeat(70)}-01234567`],
  ])("builds a safe permalink from %j", (title, slug) => {
    expect(storySlug(title, "0123456789abcdef")).toBe(slug);
    expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{8}$/);
  });

  it("quotes only a short excerpt", () => {
    expect(excerptOf(null)).toBeNull();
    expect(excerptOf("  ")).toBeNull();
    expect(excerptOf("Short.\n Text")).toBe("Short. Text");
    expect(excerptOf("Body text. The post Big News appeared first on MarkTechPost.")).toBe("Body text.");
    const long = excerptOf("alpha, ".repeat(60))!;
    expect(long.length).toBeLessThanOrEqual(221);
    expect(long.endsWith("alpha…")).toBe(true);
  });
});

describe("story view", () => {
  const row = { id: 9, slug: "s-01234567", topics: ["models"] };

  it("lists reports oldest first with readable names", () => {
    const view = toStoryView(row, [
      item({ sourceSlug: "the-verge-ai", source: "The Verge AI", publishedAt: at(4), url: "https://theverge.com/a" }),
      item({ sourceSlug: "hn-algolia", source: "reuters.com", publishedAt: at(1), url: "https://reuters.com/a", rawJson: { discussion: "https://news.ycombinator.com/item?id=1" } }),
      item({ sourceSlug: "hn-algolia", source: "tiny.blog", publishedAt: at(2), url: "https://tiny.blog/a", rawJson: { discussion: "javascript:alert(1)" } }),
      item({ sourceSlug: "openai-news", source: "OpenAI", sourceWeight: 5, summary: "From the lab.", publishedAt: at(3), url: "https://openai.com/a", rawJson: { discussion: 7 } }),
    ])!;
    expect(view.coverage.map((entry) => entry.publisher)).toEqual(["Reuters", "tiny.blog", "OpenAI", "The Verge"]);
    expect(view.coverage.map((entry) => entry.isPrimary)).toEqual([false, false, true, false]);
    expect(view.coverage.map((entry) => entry.timeBasis)).toEqual(["shared", "shared", "published", "published"]);
    expect(toStoryView(row, [item({ publishedAt: null })])!.lead.timeBasis).toBe("found");
    expect(toStoryView(row, [item({ publishedAt: at(11) })])!.lead.timeBasis).toBe("found");
    expect(view.coverage.map((entry) => entry.discussion)).toEqual(["https://news.ycombinator.com/item?id=1", null, null, null]);
    expect(view).toMatchObject({ excerpt: "From the lab.", publisherCount: 4, lead: { publisher: "OpenAI" }, firstPublishedAt: at(1).toISOString() });
  });

  it("drops unsafe links, and the story when none remain", () => {
    expect(toStoryView(row, [item({ url: "javascript:alert(1)" })])).toBeNull();
    expect(toStoryView(row, [])).toBeNull();
  });
});

it.each([
  [0, null], [0.4, null], [45, "+45m"], [60, "+1h"], [190, "+3h 10m"], [1_440, "+1d"], [1_690, "+1d 4h"], [-5, null],
])("a gap of %d minutes reads %j", (minutes, expected) => {
  expect(timeGap(T0.toISOString(), new Date(T0.getTime() + minutes * 60_000).toISOString())).toBe(expected);
});

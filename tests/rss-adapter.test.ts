import { afterEach, describe, expect, it, vi } from "vitest";

import { createRssAdapter, createRssAdapters } from "@/lib/adapters/rss";
import { RSS_SOURCES, type FeedSource } from "@/lib/sources";

const source: FeedSource = { slug: "s", name: "Site", type: "news", url: "https://s.dev/rss", weight: 3 };
const feed = (entries: string) => `<?xml version="1.0"?><rss version="2.0"><channel><title>t</title>${entries}</channel></rss>`;
const entry = (title: string, date?: string, more = "") =>
  `<item><title>${title}</title><link>https://s.dev/${encodeURIComponent(title)}</link>${date ? `<pubDate>${date}</pubDate>` : ""}${more}</item>`;
const serve = (body: BodyInit, init?: ResponseInit) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, init)));

afterEach(() => vi.unstubAllGlobals());

describe("RSS adapter", () => {
  it("downloads with fetch, which decompresses, under a time limit", async () => {
    serve(feed(entry("A", "Wed, 23 Dec 2026 10:00:00 GMT", "<description>&lt;b&gt;Hi&lt;/b&gt; &amp;amp; bye</description>")));
    expect(await createRssAdapter(source).fetch()).toMatchObject([
      { title: "A", url: "https://s.dev/A", summary: "Hi & bye", source: "Site", sourceSlug: "s", sourceWeight: 3, points: 0, publishedAt: new Date("2026-12-23T10:00:00Z") },
    ]);
    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe(source.url);
    expect(options?.signal).toBeInstanceOf(AbortSignal);
  });

  it("leaves no gap where a link or bold text ended, but keeps paragraphs apart", async () => {
    // An Atom summary reaches us as raw HTML. The parser cleans the other fields itself.
    const html = "<p>Two <a href='https://x.dev'>new models</a>, both <STRONG>fast</STRONG>.</p><p>Out<br/>now</p>";
    serve(`<feed xmlns="http://www.w3.org/2005/Atom"><title>t</title><entry><title>A</title><link href="https://s.dev/A"/><summary type="html"><![CDATA[${html}]]></summary></entry></feed>`);
    expect((await createRssAdapter(source).fetch())[0].summary).toBe("Two new models, both fast. Out now");
  });

  it("keeps the newest 60, tolerating missing and broken dates", async () => {
    const dated = Array.from({ length: 61 }, (_, i) => entry(`n${i}`, new Date(Date.UTC(2026, 0, 1 + i)).toUTCString()));
    serve(feed([entry("undated"), entry("broken", "not a date"), entry("undated too"), ...dated, "<item><title>no link</title></item>"].join("")));
    const items = await createRssAdapter(source).fetch();
    expect(items).toHaveLength(60);
    expect(items[0].title).toBe("n60");
    expect(items.map((item) => item.title)).not.toContain("undated");
  });

  it("shortens long summaries and reads alternative fields", async () => {
    const long = "word ".repeat(100);
    serve(feed([
      entry("a", undefined, `<description>${long}</description><dc:creator xmlns:dc="http://purl.org/dc/elements/1.1/">Ann</dc:creator>`),
      entry("b", undefined, "<description>&lt;br/&gt;</description>"), entry("c"),
    ].join("")));
    const [a, b, c] = await createRssAdapter(source).fetch();
    expect(a.summary!.length).toBeLessThanOrEqual(320);
    expect(a).toMatchObject({ author: "Ann", publishedAt: null });
    expect([b.summary, c.summary, c.author]).toEqual([null, null, null]);
  });

  it("reads the name out of a structured author, as Google's feed sends", async () => {
    const author = (inner: string) => `<author xmlns:author="http://www.w3.org/2005/Atom">${inner}</author>`;
    serve(feed([
      entry("named", undefined, author("<name>Ann Lee</name><title>Engineer</title>")), entry("nameless", undefined, author("<title>Engineer</title>")),
      entry("blank", undefined, author("<name></name>")), entry("plain", undefined, "<author>ann@s.dev</author>"),
    ].join("")));
    expect((await createRssAdapter(source).fetch()).map((item) => item.author)).toEqual(["Ann Lee", null, null, "ann@s.dev"]);
  });

  it("skips an entry whose title is not text instead of losing the whole feed", async () => {
    serve(feed(`${entry("good")}<item><title a="1"><b>x</b></title><link>https://s.dev/x</link></item>`));
    expect((await createRssAdapter(source).fetch()).map((item) => item.title)).toEqual(["good"]);
  });

  it("keeps a longer private copy of the feed text for explanations", async () => {
    const long = "word ".repeat(400);
    serve(feed([
      entry("full", undefined, `<description>Short.</description><content:encoded xmlns:content="http://purl.org/rss/1.0/modules/content/">&lt;p&gt;${long}&lt;/p&gt;</content:encoded>`),
      entry("short", undefined, "<description>Only this.</description>"), entry("none"),
    ].join("")));
    const texts = (await createRssAdapter(source).fetch()).map((item) => (item.raw as { feedText: string | null }).feedText);
    expect(texts[0]).toMatch(/^word word/);
    expect(texts[0]!.length).toBeGreaterThan(1_400);
    expect(texts[0]!.length).toBeLessThanOrEqual(1_500);
    expect(texts.slice(1)).toEqual(["Only this.", null]);
  });

  it("treats an Atom summary holding only markup as no summary", async () => {
    serve(`<feed xmlns="http://www.w3.org/2005/Atom"><title>t</title><entry><title>a</title><link href="https://s.dev/a"/><summary>&lt;br/&gt;</summary></entry></feed>`);
    expect(await createRssAdapter(source).fetch()).toMatchObject([{ title: "a", summary: null }]);
  });

  it("fails loudly on an error status or a page that is not a feed", async () => {
    serve("slow down", { status: 429 });
    await expect(createRssAdapter(source).fetch()).rejects.toThrow("Status code 429");
    serve("<html>");
    await expect(createRssAdapter(source).fetch()).rejects.toThrow();
  });

  it("respects the enabled switch, and the registry has no duplicates", () => {
    expect(createRssAdapter(source).enabled()).toBe(true);
    expect(createRssAdapter({ ...source, enabled: false }).enabled()).toBe(false);
    expect(createRssAdapters(RSS_SOURCES)).toHaveLength(RSS_SOURCES.length);
    expect(new Set(RSS_SOURCES.map((feedSource) => feedSource.slug)).size).toBe(RSS_SOURCES.length);
    expect(new Set(RSS_SOURCES.map((feedSource) => feedSource.url)).size).toBe(RSS_SOURCES.length);
    for (const { url } of RSS_SOURCES) expect(url).toMatch(/^https:\/\//);
  });
});

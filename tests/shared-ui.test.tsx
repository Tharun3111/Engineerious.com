import { renderToStaticMarkup as html } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DateLeaf } from "@/components/DateLeaf";
import { HeadCount, PageHead } from "@/components/PageHead";
import { barShare, PodiumCard } from "@/components/Podium";
import { TopicTags } from "@/components/TopicTags";
import { mainTopic, topicsOf } from "@/lib/day-topics";
import { helloLinks } from "@/lib/site";

const count = (markup: string, tag: string) => markup.split(tag).length - 1;

describe("a date", () => {
  it("takes the day's topics, the main one first, and at most three", () => {
    expect(topicsOf([{ topics: ["policy", "gossip"] }, { topics: ["models", "policy", "agents", "tools"] }])).toEqual(["policy", "models", "agents"]);
    expect(topicsOf([])).toEqual([]);
    expect([mainTopic(["gossip", "models"]), mainTopic([])]).toEqual(["models", "plain"]);
  });

  it("shows them along its edge, and leaves the words to the text beside it", () => {
    const leaf = html(<DateLeaf date="2027-01-08" topics={["policy", "models"]} />);
    expect(leaf).toMatch(/^<div aria-hidden="true"/);
    expect([...leaf.matchAll(/data-topic="(\w+)"/g)].map(([, topic]) => topic)).toEqual(["policy", "models"]);
    expect(leaf.replace(/<[^>]+>/g, " ").trim().split(/\s+/)).toEqual(["Jan", "8"]);
    expect(html(<DateLeaf date="2027-01-08" topics={[]} />)).toContain('data-topic="plain"');
  });
});

it("shows a topic only when the site knows it", () => {
  expect(html(<TopicTags topics={["gossip"]} />)).toBe("");
  expect(html(<TopicTags topics={["gossip", "models"]} />)).toContain('data-topic="models"');
});

it("puts a page's choices under its title, with how much it lists", () => {
  expect(html(<PageHead aside={<i>aside</i>}><h1>About</h1></PageHead>)).toBe('<header><div class="page-head"><div><h1>About</h1></div><i>aside</i></div></header>');
  expect(html(<PageHead foot={<b>choices</b>}><h1>News</h1></PageHead>)).toContain('<div class="head-foot"><b>choices</b></div>');
  expect(html(<HeadCount value={121} label="projects" />)).toContain("<strong>121</strong> projects");
  expect(html(<HeadCount value={0} label="projects" />)).toBe("");
});

describe("the first three of a ranked list", () => {
  it("says why each is there, and what its number counts", () => {
    const first = html(<PodiumCard label="Learn" note="Rust, MIT" number={1}>x</PodiumCard>);
    expect([first.includes("Learn"), first.includes("Rust, MIT")]).toEqual([true, true]);
    const second = html(<PodiumCard label="Best open model" number={1492} unit="Rating">x</PodiumCard>);
    expect([second.includes("</span>Rating"), count(second, "<span")]).toEqual([true, 2]);
  });

  it("draws no bar longer than the first, shorter than nothing, or measured against nothing", () => {
    expect([barShare(5, 10), barShare(-2, 10), barShare(-2, -1)].map((style) => Object.values(style)[0])).toEqual([0.5, 0, 0]);
  });
});

describe("ways to say hello", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  const notice = async (values: Record<string, string>) => {
    for (const name of ["NEXT_PUBLIC_COFFEE_URL", "NEXT_PUBLIC_LINKEDIN_URL", "NEXT_PUBLIC_CONTACT_EMAIL", "NEXT_PUBLIC_GITHUB_URL", "NEXT_PUBLIC_TWITTER_URL", "NEXT_PUBLIC_INSTAGRAM_URL"]) vi.stubEnv(name, values[name] ?? "");
    vi.resetModules();
    const { SayHello } = await import("@/components/SayHello");
    return html(<SayHello />);
  };

  it("shows only the ways to say hello that are set up", async () => {
    expect(await notice({})).toBe("");
    const one = await notice({ NEXT_PUBLIC_COFFEE_URL: "https://ko-fi.com/x" });
    expect([count(one, "<li"), one.includes('href="https://ko-fi.com/x"')]).toEqual([1, true]);
    expect(one).toContain("Buy me a coffee");
    const three = await notice({ NEXT_PUBLIC_COFFEE_URL: "https://ko-fi.com/x", NEXT_PUBLIC_LINKEDIN_URL: "https://www.linkedin.com/in/x", NEXT_PUBLIC_CONTACT_EMAIL: "hello@example.com" });
    expect([count(three, "<li"), three.includes('href="/linkedin"'), three.includes("linkedin.com"), three.includes('href="/email"'), three.includes("hello@example.com")]).toEqual([3, true, false, true, false]);
    expect(count(await notice({ NEXT_PUBLIC_LINKEDIN_URL: "https://www.linkedin.com/in/x", NEXT_PUBLIC_CONTACT_EMAIL: "  " }), "<li")).toBe(1);
  });

  it("forwards to LinkedIn, and is missing until there is a profile", async () => {
    for (const [url, status] of [["https://www.linkedin.com/in/x", 307], ["", 404]] as const) {
      vi.stubEnv("NEXT_PUBLIC_LINKEDIN_URL", url);
      vi.resetModules();
      const response = (await import("@/app/linkedin/route")).GET();
      expect([response.status, response.headers.get("location") ?? "", response.headers.get("x-robots-tag")]).toEqual([status, url, "noindex, nofollow"]);
    }
  });

  it("opens a message to the address, and is missing until there is one", async () => {
    for (const [email, status, location] of [[" someone@example.com ", 307, "mailto:someone@example.com"], ["  ", 404, ""], [undefined, 404, ""]] as const) {
      vi.stubEnv("NEXT_PUBLIC_CONTACT_EMAIL", email);
      vi.resetModules();
      const response = (await import("@/app/email/route")).GET();
      expect([response.status, response.headers.get("location") ?? "", response.headers.get("x-robots-tag")]).toEqual([status, location, "noindex, nofollow"]);
    }
  });

  it("offers a coffee on the About page too", async () => {
    vi.stubEnv("NEXT_PUBLIC_COFFEE_URL", "https://ko-fi.com/x");
    vi.resetModules();
    const { default: AboutPage } = await import("@/app/about/page");
    expect(html(await AboutPage())).toContain('href="https://ko-fi.com/x"');
  });

  it("never prints the address itself", () => {
    expect(helloLinks({ contactEmail: "someone@example.com" }).map(({ label, href }) => [label, href])).toEqual([["Email", "/email"]]);
  });
});

import { renderToStaticMarkup as html } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CutNumber, FlatNumber, ScoredNumber } from "@/components/CutNumber";
import { HeadCount, PageHead } from "@/components/PageHead";
import { barShare, PodiumCard } from "@/components/Podium";
import { TopicTags } from "@/components/TopicTags";
import { cutFor } from "@/lib/day-paper";
import { helloLinks } from "@/lib/site";

const count = (markup: string, tag: string) => markup.split(tag).length - 1;

describe("the paper and cut of a day", () => {
  it.each([
    ["the main story's topic, with the others inside", [["policy", "models"], ["agents"]], { paper: "policy", inside: ["models", "agents", "plain"] }],
    ["at most three others, so the number still has a hole", [["policy", "models"], ["agents", "tools", "research"]], { paper: "policy", inside: ["models", "agents", "tools", "plain"] }],
    ["one topic", [["tools"]], { paper: "tools", inside: ["plain"] }],
    ["a story without a known topic", [["gossip"]], { paper: "plain", inside: ["step"] }],
    ["a plain main story with other topics that day", [[], ["security"]], { paper: "plain", inside: ["security"] }],
    ["nothing", [], { paper: "plain", inside: ["step"] }],
  ])("is %s", (_, topics, cut) => expect(cutFor((topics as string[][]).map((list) => ({ topics: list })))).toEqual(cut));
});

describe("numbers", () => {
  it("cuts one layer for each paper inside, and one for the hole", () => {
    for (const inside of [["plain"], ["models", "plain"], ["models", "agents", "plain"]] as const) {
      expect(count(html(<CutNumber value={25} inside={inside} />), "<mask")).toBe(inside.length + 1);
    }
  });

  it("draws every figure, with a bridge where paper would fall out", () => {
    const paths = (value: number) => count(html(<FlatNumber value={value} paper="plain" />), "<path");
    expect([1, 2, 3, 5, 7, 0, 4, 6, 8, 9].map(paths)).toEqual([1, 1, 1, 1, 1, 2, 1, 2, 2, 2]);
    expect(paths(2027)).toBe(5);
  });

  it("is hidden from screen readers, which get the date in words", () => {
    for (const number of [<CutNumber key="1" value={8} inside={["plain"]} />, <FlatNumber key="2" value={8} paper="plain" />, <ScoredNumber key="3" value={8} />]) {
      expect(html(number)).toContain('aria-hidden="true"');
    }
  });
});

it("shows a topic only when the site knows it", () => {
  expect(html(<TopicTags topics={["gossip"]} />)).toBe("");
  expect(html(<TopicTags topics={["gossip", "models"]} />)).toContain('data-topic="models"');
});

it("colours the top of a page only when it is about one topic", () => {
  expect(html(<PageHead topic="models"><h1>Models</h1></PageHead>)).toContain('data-topic="models" class="hung head-sheet paper"');
  expect(html(<PageHead aside={<i>aside</i>}><h1>About</h1></PageHead>)).toMatch(/^<header><div class="hung head-sheet"><div class="page-head"><div><h1>About<\/h1><\/div><i>aside<\/i>/);
});

it("puts a page's choices on its sheet, and cuts out how much it lists", () => {
  expect(html(<PageHead foot={<b>choices</b>}><h1>News</h1></PageHead>)).toContain('<div class="head-foot"><b>choices</b></div>');
  expect(html(<PageHead><h1>News</h1></PageHead>)).not.toContain("head-foot");
  expect(html(<HeadCount value={121} label="projects" inside={["plain"]} />)).toMatch(/<svg.*<span class="sr-only">121 <\/span>projects/);
  expect(html(<HeadCount value={0} label="projects" inside={["plain"]} />)).toBe("");
});

describe("the first three of a ranked list", () => {
  it("prints the first on full paper and the others on a tint", () => {
    const first = html(<PodiumCard topic="tools" first label="Learn" note="Rust, MIT" number={1}>x</PodiumCard>);
    expect([first.includes("ticket-lead"), first.includes("Rust, MIT"), first.includes('sr-only">1<')]).toEqual([true, true, true]);
    const second = html(<PodiumCard topic="models" first={false} label="Best open model" number={1492} unit="Rating">x</PodiumCard>);
    expect([second.includes("ticket-lead"), second.includes("</span>Rating"), count(second, "<span")]).toEqual([false, true, 2]);
  });

  it("draws no bar longer than the first, shorter than nothing, or measured against nothing", () => {
    expect([barShare(5, 10), barShare(-2, 10), barShare(-2, -1)].map((style) => Object.values(style)[0])).toEqual([0.5, 0, 0]);
  });
});

describe("the tabs at the foot of the page", () => {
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

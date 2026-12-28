// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ pathname: "/" as string | null, posts: [] as unknown[] }));
vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/content/blog", () => ({ getPublishedWritingPosts: async () => state.posts }));
vi.mock("@vercel/analytics/next", () => ({ Analytics: () => <i data-testid="analytics" /> }));

import { Nav } from "@/components/Nav";
import { AUTHOR_NAME, bylineFor, contactHref, organizationJsonLd, publicContactEmail, SITE_NAME, SITE_TAGLINE } from "@/lib/site";

const AUTHOR_WORDS = /tharun|chowdary|malepati/i;

/** env is read once at import, so each configuration needs a fresh module graph. */
async function fresh<T>(path: () => Promise<T>, vars: Record<string, string> = {}): Promise<T> {
  vi.resetModules();
  for (const [key, value] of Object.entries(vars)) vi.stubEnv(key, value);
  return path();
}

beforeEach(() => {
  state.pathname = "/";
  state.posts = [];
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("identity helpers", () => {
  it("signs human work with a person and machine drafts with the publication", () => {
    expect(bylineFor("human")).toEqual({ type: "Person", name: AUTHOR_NAME });
    expect(bylineFor("ai_assisted")).toEqual({ type: "Person", name: AUTHOR_NAME });
    expect(bylineFor("ai_generated")).toEqual({ type: "Organization", name: SITE_NAME });
  });

  it("normalises a trailing slash in the organisation id", () => {
    expect(organizationJsonLd("https://x.dev/")).toEqual(organizationJsonLd("https://x.dev"));
    expect(organizationJsonLd("https://x.dev")["@id"]).toBe("https://x.dev/#organization");
  });

  it.each([
    [undefined, null],
    ["", null],
    ["   ", null],
    ["tharun@engineerious.com", null],
    ["Tharun.C@engineerious.com", null],
    ["hello.malepati@x.dev", null],
    [" hello@engineerious.com ", "hello@engineerious.com"],
  ])("publicContactEmail(%j) is %j", (input, expected) => {
    expect(publicContactEmail(input)).toBe(expected);
  });

  it.each([
    [{}, null],
    [{ contactEmail: "  ", githubUrl: "" }, null],
    [{ contactEmail: "hello@x.dev" }, "mailto:hello@x.dev"],
    [{ contactEmail: "tharun@x.dev" }, "/about#connect"],
    [{ instagramUrl: "https://instagram.com/x" }, "/about#connect"],
  ])("contactHref(%j) is %j", (config, expected) => {
    expect(contactHref(config)).toBe(expected);
  });
});

describe("the author's name stays off site-wide surfaces", () => {
  it("has no hardcoded name in rendered source outside the identity module and About", () => {
    const allowed = new Set(["lib/site.ts", "app/about/page.tsx"]);
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.tsx?$/.test(entry.name) && !allowed.has(path)) {
          const code = readFileSync(path, "utf8")
            .replace(/\/\*[\s\S]*?\*\//g, "")
            .replace(/^\s*\/\/.*$/gm, "");
          if (AUTHOR_WORDS.test(code)) offenders.push(path);
        }
      }
    };
    ["app", "components", "lib"].forEach(walk);
    expect(offenders).toEqual([]);
  });

  it("imports AUTHOR_NAME only where a person is signing (admin records aside)", () => {
    const users: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.tsx?$/.test(entry.name) && readFileSync(path, "utf8").includes("AUTHOR_NAME")) users.push(path);
      }
    };
    ["app", "components", "lib"].forEach(walk);
    expect(users.filter((path) => !path.startsWith("app/api/admin/")).sort()).toEqual(["app/about/page.tsx", "app/ai/[kind]/[slug]/page.tsx", "lib/site.ts"]);
  });
});

describe("footer", () => {
  it("shows the brand and sends contact to About while the only address names the author", async () => {
    const { Footer } = await fresh(() => import("@/components/Footer"), {
      NEXT_PUBLIC_CONTACT_EMAIL: "tharun@engineerious.com",
    });
    const html = renderToStaticMarkup(<Footer />);
    expect(html).not.toMatch(AUTHOR_WORDS);
    expect(html).toContain('href="/about#connect"');
    expect(html).toContain(SITE_TAGLINE);
  });

  it("links a neutral address directly", async () => {
    const { Footer } = await fresh(() => import("@/components/Footer"), {
      NEXT_PUBLIC_CONTACT_EMAIL: "hello@engineerious.com",
    });
    expect(renderToStaticMarkup(<Footer />)).toContain('href="mailto:hello@engineerious.com"');
  });
});

describe("policy pages", () => {
  it("never points at contact details that do not exist", async () => {
    const none = {
      NEXT_PUBLIC_CONTACT_EMAIL: "", NEXT_PUBLIC_GITHUB_URL: "", NEXT_PUBLIC_LINKEDIN_URL: "",
      NEXT_PUBLIC_TWITTER_URL: "", NEXT_PUBLIC_INSTAGRAM_URL: "",
    };
    const { Footer } = await fresh(() => import("@/components/Footer"), none);
    expect(renderToStaticMarkup(<Footer />)).not.toContain("Contact");
    const privacy = await fresh(() => import("@/app/privacy/page"), none);
    expect(renderToStaticMarkup(<privacy.default />)).not.toContain("For a privacy question");
  });

  it.each([
    ["corrections", () => import("@/app/corrections/page")],
    ["privacy", () => import("@/app/privacy/page")],
  ] as const)("%s prints a neutral address, otherwise links to About", async (_name, load) => {
    const withAddress = await fresh(load, { NEXT_PUBLIC_CONTACT_EMAIL: "hello@engineerious.com" });
    expect(renderToStaticMarkup(<withAddress.default />)).toContain("mailto:hello@engineerious.com");

    const without = await fresh(load, { NEXT_PUBLIC_CONTACT_EMAIL: "tharun@engineerious.com" });
    const html = renderToStaticMarkup(<without.default />);
    expect(html).not.toContain("mailto:");
    expect(html).toContain('href="/about#connect"');
  });

  it("standards, ethics and links name the publication, not the person", async () => {
    for (const load of [
      () => import("@/app/editorial-standards/page"),
      () => import("@/app/ethics/page"),
      () => import("@/app/links/page"),
      () => import("@/app/projects/page"),
    ]) {
      const page = await load();
      const html = renderToStaticMarkup(<page.default />) + JSON.stringify(page.metadata);
      expect(html).not.toMatch(AUTHOR_WORDS);
      expect(html).toContain("Engineerious");
    }
  });

  it("subscribe shows the optional embed only when configured", async () => {
    const plain = await fresh(() => import("@/app/subscribe/page"));
    expect(renderToStaticMarkup(<plain.default />)).not.toContain("<iframe");
    const embedded = await fresh(() => import("@/app/subscribe/page"), {
      NEXT_PUBLIC_BEEHIIV_EMBED_URL: "https://embeds.example.com/form",
    });
    expect(renderToStaticMarkup(<embedded.default />)).toContain('src="https://embeds.example.com/form"');
  });
});

describe("about", () => {
  it("is the one page that names the author, with every configured profile", async () => {
    state.posts = [
      { slug: "pick", title: "Pick", dek: "d", featured: true, date: new Date("2026-01-01"), readingMinutes: 2 },
    ];
    const about = await fresh(() => import("@/app/about/page"), {
      NEXT_PUBLIC_CONTACT_EMAIL: "tharun@engineerious.com",
      NEXT_PUBLIC_GITHUB_URL: "https://github.com/x",
      NEXT_PUBLIC_LINKEDIN_URL: "https://linkedin.com/in/x",
      NEXT_PUBLIC_TWITTER_URL: "https://x.com/x",
      NEXT_PUBLIC_INSTAGRAM_URL: "https://instagram.com/x",
    });
    const html = renderToStaticMarkup(await about.default());
    expect(html).toContain(AUTHOR_NAME);
    expect(html).toContain('id="start-here"');
    expect(html).toContain('href="/projects"');
    expect(html).toContain("mailto:tharun@engineerious.com");
    expect(about.personJsonLd().sameAs).toEqual([
      "https://github.com/x", "https://linkedin.com/in/x", "https://x.com/x", "https://instagram.com/x",
    ]);
    for (const url of about.personJsonLd().sameAs) expect(html).toContain(`href="${url}"`);
  });

  it("says so when nothing is configured and there are no picks", async () => {
    const about = await fresh(() => import("@/app/about/page"), {
      NEXT_PUBLIC_CONTACT_EMAIL: "",
      NEXT_PUBLIC_GITHUB_URL: "",
      NEXT_PUBLIC_LINKEDIN_URL: "",
      NEXT_PUBLIC_TWITTER_URL: "",
      NEXT_PUBLIC_INSTAGRAM_URL: "",
    });
    const html = renderToStaticMarkup(await about.default());
    expect(html).toContain("Contact links have not been configured yet.");
    expect(html).not.toContain('id="start-here"');
  });
});

describe("root layout", () => {
  const load = () => import("@/app/layout");

  it("publishes brand-only metadata and structured data", async () => {
    const layout = await fresh(load);
    const html = renderToStaticMarkup(await layout.default({ children: "child" }));
    expect(html + JSON.stringify(layout.metadata)).not.toMatch(AUTHOR_WORDS);
    expect(html).toContain('"@type":"Organization"');
    expect(html).not.toContain('"@type":"Person"');
    expect(html).not.toContain("analytics");
    expect(layout.metadata.title).toMatchObject({ default: `${SITE_NAME}: AI news, model comparisons and research` });
    expect(layout.metadata.verification?.other).toBeUndefined();
  });

  it("adds analytics on Vercel and the Bing tag when configured", async () => {
    const layout = await fresh(load, { VERCEL: "1", BING_SITE_VERIFICATION: "token" });
    expect(renderToStaticMarkup(await layout.default({ children: "child" }))).toContain('data-testid="analytics"');
    expect(layout.metadata.verification?.other).toEqual({ "msvalidate.01": "token" });
  });
});

describe("navigation", () => {
  it("shows the brand and marks the current section, including nested routes", () => {
    state.pathname = "/blog/a-post";
    render(<Nav writing />);
    expect(screen.getByRole("link", { name: "Engineerious home" }).textContent).toBe(SITE_NAME);
    expect(screen.getByRole("link", { name: "Writing" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Daily brief" }).getAttribute("aria-current")).toBeNull();
    expect(screen.queryByRole("link", { name: "Projects" })).toBeNull();
  });

  it("offers Writing only once something is published, in the menu and at the foot of the page", async () => {
    const layout = await fresh(() => import("@/app/layout"));
    const links = async () => (renderToStaticMarkup(await layout.default({ children: "child" })).match(/href="\/blog"/g) ?? []).length;
    expect(await links()).toBe(0);
    state.posts = [{}];
    expect(await links()).toBe(2);
  });

  it("switches between light and dark from the header", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    render(<Nav />);
    const button = screen.getByRole("button", { name: "Switch between light and dark" });
    fireEvent.click(button);
    expect(document.documentElement.dataset.theme).toBe("dark");
    fireEvent.click(button);
    expect(document.documentElement.dataset.theme).toBe("light");
    document.documentElement.removeAttribute("data-theme");
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("opens the mobile menu, ignores other keys, and closes on Escape", () => {
    state.pathname = "/daily";
    render(<Nav />);
    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    const menu = document.getElementById("mobile-primary-menu")!;
    expect(menu.querySelector('[aria-current="page"]')?.textContent).toBe("Daily brief");
    fireEvent.keyDown(document, { key: "a" });
    expect(document.getElementById("mobile-primary-menu")).not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.getElementById("mobile-primary-menu")).toBeNull();
  });

  it("closes after choosing a link, the brand, or Subscribe, and survives a null path", () => {
    state.pathname = null;
    render(<Nav />);
    const open = () => fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    const menu = () => document.getElementById("mobile-primary-menu");
    const stop = (event: Event) => event.preventDefault();
    document.addEventListener("click", stop);

    open();
    fireEvent.click(menu()!.querySelector('a[href="/daily"]')!);
    expect(menu()).toBeNull();
    open();
    fireEvent.click(menu()!.querySelector('a[href="/subscribe"]')!);
    expect(menu()).toBeNull();
    open();
    fireEvent.click(screen.getByRole("link", { name: "Engineerious home" }));
    expect(menu()).toBeNull();
    document.removeEventListener("click", stop);
  });
});

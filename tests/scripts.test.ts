import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import matter from "gray-matter";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { errorMessage } from "@/lib/error-message";

/** The command-line scripts run on import, the way Node runs them, in an empty folder. */
let folder: string;
let output: string;
const fetchMock = vi.fn();
const originalArgv = process.argv;
const originalExitCode = process.exitCode;

async function run(script: string, ...args: string[]): Promise<{ code: number; output: string }> {
  output = "";
  process.exitCode = undefined;
  process.argv = ["node", script, ...args];
  vi.resetModules();
  let code: number | undefined;
  try {
    await SCRIPTS[script as keyof typeof SCRIPTS]();
  } catch (error) {
    const stopped = /^exit (\d)$/.exec(errorMessage(error));
    if (!stopped) throw error;
    code = Number(stopped[1]);
  }
  return { code: code ?? Number(process.exitCode ?? 0), output };
}

const SCRIPTS = {
  "run-cron": () => import("@/scripts/run-cron.mjs"),
  "qa-smoke": () => import("@/scripts/qa-smoke.mjs"),
  post: () => import("@/scripts/post"),
};

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "engineerious-scripts-"));
  vi.spyOn(process, "cwd").mockReturnValue(folder);
  vi.spyOn(process, "exit").mockImplementation((code) => {
    throw new Error(`exit ${code}`);
  });
  for (const level of ["log", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...parts) => void (output += `${parts.join(" ")}\n`));
  }
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("BASE_URL", undefined);
  vi.stubEnv("CRON_SECRET", undefined);
  vi.stubEnv("QA_GATE_CLOSED", undefined);
});

afterEach(() => {
  process.argv = originalArgv;
  process.exitCode = originalExitCode;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  rmSync(folder, { recursive: true, force: true });
});

describe("run-cron", () => {
  it("needs a secret and a known feed", async () => {
    expect(await run("run-cron")).toEqual({ code: 1, output: expect.stringContaining("CRON_SECRET is not set") });
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect(await run("run-cron", "nope")).toEqual({ code: 1, output: expect.stringContaining('Unknown feed "nope"') });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("calls every feed in order, with the secret in a header only", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    vi.stubEnv("BASE_URL", "https://preview.example/");
    fetchMock.mockImplementation(async () => Response.json({ explained: { saved: 2 } }));
    const result = await run("run-cron");
    expect(result.code).toBe(0);
    expect(fetchMock.mock.calls.map(([url]) => String(url).replace("https://preview.example/api/cron/", ""))).toEqual([
      "papers", "news", "models", "oss", "rank", "daily-digest", "daily-write", "edition",
    ]);
    expect(fetchMock.mock.calls[0][1]).toEqual({ headers: { authorization: "Bearer s3cret" } });
    expect(result.output).toContain('{"explained":{"saved":2}}');
    expect(result.output).not.toMatch(/undefined|s3cret/);
  });

  it("reads the secret from an env file, but prefers the real environment", async () => {
    writeFileSync(join(folder, ".env.local"), '# comment\nCRON_SECRET="from file"\n');
    fetchMock.mockImplementation(async () => Response.json({}));
    await run("run-cron", "rank");
    expect(fetchMock.mock.calls[0]).toEqual(["http://localhost:3000/api/cron/rank", { headers: { authorization: "Bearer from file" } }]);
    vi.stubEnv("CRON_SECRET", "real");
    await run("run-cron", "rank");
    expect(fetchMock.mock.calls[1][1]).toEqual({ headers: { authorization: "Bearer real" } });
  });

  it("fails when one source, one reply or the connection fails", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    fetchMock.mockResolvedValueOnce(
      Response.json({ ok: 1, results: [{ slug: "a", ok: true }, { slug: "b", ok: true, skipped: "no key" }, { slug: "c", ok: false, error: "timed out" }] }),
    );
    const partial = await run("run-cron", "news");
    expect(partial.code).toBe(1);
    expect(partial.output).toContain("– b: no key");
    expect(partial.output).toContain("✗ c: timed out");

    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 502, statusText: "Bad Gateway" }));
    expect(await run("run-cron", "news")).toEqual({ code: 1, output: expect.stringMatching(/✗ 502 Bad Gateway \(\d/) });

    fetchMock.mockRejectedValueOnce(new Error("refused"));
    expect(await run("run-cron", "news")).toEqual({ code: 1, output: expect.stringContaining("request failed: refused") });
  });
});

describe("qa-smoke", () => {
  /** A healthy site: every page answers as expected, with everything any check looks for. */
  const healthy = '<rss <urlset Sitemap: "entries" "kind":"project" BEGIN:VCALENDAR The AI news you should not miss AI news in December 2026 Daily AI news AI news for engineers Which AI model should you use? What will an AI model cost you? Compare models AI papers people are voting for How projects are picked only in this browser Reviewed signal Suggest a link for review Privacy, in plain language. data-testid="newsletter-cta" data-feed-state="ok"';
  const missing = /\/(papers|news|models)\/(1|not-a.*|2612\.99999)$|not-a|\/resources$|not-a-date$|\/calendar\/2026-13$/;
  const site = (path: string, init: RequestInit = {}): [number, string] => {
    if (path.startsWith("/api/cron/") || path.startsWith("/admin") || path.startsWith("/api/admin/")) return [401, ""];
    if (init.method === "POST") return [process.env.QA_GATE_CLOSED && path === "/api/submit" ? 404 : 400, ""];
    if (process.env.QA_GATE_CLOSED && /^\/(open-source\/1|pillars\/|submit)/.test(path)) return [404, ""];
    return missing.test(path) ? [404, ""] : [200, healthy];
  };
  const serve = (changes: Record<string, [number, string] | Error> = {}) =>
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname;
      const answer = changes[path] ?? site(path, init);
      if (answer instanceof Error) throw answer;
      return new Response(answer[1], { status: answer[0] });
    });

  it.each([undefined, "true"])("passes a healthy site (research closed: %s)", async (closed) => {
    vi.stubEnv("QA_GATE_CLOSED", closed);
    vi.stubEnv("BASE_URL", "https://preview.example/");
    serve();
    const result = await run("qa-smoke");
    expect(result.output).toMatch(/All \d+ checks passed against https:\/\/preview\.example\./);
    expect(result.code).toBe(0);
  });

  it("only warns about a feed that has not filled yet", async () => {
    serve({ "/news": [200, healthy.replace('"ok"', '"empty"')] });
    const result = await run("qa-smoke");
    expect(result.code).toBe(0);
    expect(result.output).toContain("⚠ /news — feed is EMPTY");
  });

  it.each([
    ["/blog", new Error("refused"), "request failed: refused"],
    ["/blog", [500, ""], "expected 200, got 500"],
    ["/admin", [200, healthy], "expected 401 or 503, got 200"],
    ["/privacy", [200, "Something else"], "missing expected content"],
    ["/news", [200, healthy.replace('"ok"', '"error"')], "feed rendered an ERROR state"],
    ["/about", [200, "No form"], "newsletter CTA is missing"],
    ["/sitemap.xml", [200, "<urlset><loc>https://engineerious.com/submit</loc>"], "unexpectedly contains closed path"],
  ] as [string, [number, string] | Error, string][])("fails when %s goes wrong: %s", async (path, answer, message) => {
    serve({ [path]: answer });
    const result = await run("qa-smoke");
    expect(result.code).toBe(1);
    expect(result.output).toContain("1 check(s) failed");
    expect(result.output).toContain(`✗ ${path} — `);
    expect(result.output).toContain(message);
  });
});

describe("post", () => {
  const blog = () => join(folder, "content", "blog");
  const read = (slug: string) => readFileSync(join(blog(), `${slug}.mdx`), "utf8");
  /** A scaffold with its placeholders filled in. */
  const write = (slug: string, bold: string) => {
    const post = matter(read(slug));
    const body = `The retriever returned ${bold} after the reindex. ${"word ".repeat(700)}The fix cut it to **2%**.`;
    writeFileSync(join(blog(), `${slug}.mdx`), matter.stringify(body, { ...post.data, teaches: ["How to spot stale rows"] }));
  };

  beforeEach(() => mkdirSync(blog(), { recursive: true }));

  it.each([
    [[], "Usage: npm run post:{new,check,ship}"],
    [["new"], "Usage: npm run post:new"],
    [["new", "--pillar", "mcp"], "Usage: npm run post:new"],
    [["new", "A title", "--pillar", "nope"], "--pillar must be one of"],
    [["new", "A title", "--format", "nope"], "--format must be one of"],
    [["check", "missing"], "No post at content/blog/missing.mdx"],
    [["ship", "missing"], "Usage: npm run post:ship"],
    [["ship", "--by", "Editor"], "Usage: npm run post:ship"],
    [["ship", "missing.mdx", "--by", "Editor"], "No post at content/blog/missing.mdx"],
  ])("explains a wrong command: %j", async (args, message) => {
    expect(await run("post", ...args)).toEqual({ code: 1, output: expect.stringContaining(message) });
  });

  it("starts a draft, and never overwrites one", async () => {
    const args = ["new", "--pillar", "mcp", "Stale cache rows", "--format", "field_note", "--dek", "Why reads lied"];
    expect((await run("post", ...args)).code).toBe(0);
    expect(read("stale-cache-rows")).toMatch(/draft: true/);
    expect(read("stale-cache-rows")).toContain("Why reads lied");
    expect(read("stale-cache-rows")).toMatch(/pillar: mcp/);
    expect(await run("post", ...args)).toEqual({ code: 1, output: expect.stringContaining("already exists") });
  });

  it("checks one post, or every post", async () => {
    expect((await run("post", "check")).output).toContain("No posts in content/blog yet");
    await run("post", "new", "First finding", "--dek", "What broke and why");
    await run("post", "new", "Second finding", "--dek", "What broke and why");
    writeFileSync(join(blog(), "notes.txt"), "not a post");
    write("first-finding", "**38% stale rows**");
    expect(await run("post", "check", "first-finding.mdx")).toEqual({ code: 0, output: expect.stringContaining("READY  first-finding") });
    write("first-finding", "stale rows");
    expect(await run("post", "check", "first-finding")).toEqual({ code: 0, output: expect.stringContaining("WARN  first-finding") });
    writeFileSync(join(blog(), "second-finding.mdx"), "---\ntitle: Broken\n---\n");
    const all = await run("post", "check");
    expect(all.code).toBe(1);
    expect(all.output).toContain("BLOCKED  second-finding");
    expect(all.output).toContain("first-finding");
    expect(all.output).toContain("  ✗ ");
  });

  it("marks a post verified only through a named person, and not when it is broken", async () => {
    await run("post", "new", "First finding", "--dek", "What broke and why");
    write("first-finding", "**38% stale rows**");
    const shipped = await run("post", "ship", "first-finding", "--by", "Editor");
    expect(shipped).toEqual({ code: 0, output: expect.stringContaining('reviewedBy "Editor"') });
    expect(read("first-finding")).toMatch(/draft: false/);

    writeFileSync(join(blog(), "broken.mdx"), "---\ntitle: Broken\n---\n");
    expect((await run("post", "ship", "broken", "--by", "Editor")).code).toBe(1);
    expect(read("broken")).toBe("---\ntitle: Broken\n---\n");
  });
});

/**
 * Solo publishing loop. Run via npm:
 *
 *   npm run post:new -- "Title of the finding" --pillar mcp --format article
 *   npm run post:check -- <slug>            # omit slug to check every post
 *   npm run post:ship -- <slug> --by "Tharun Chowdary Malepati"
 *
 * `ship` is the human act that sets draft:false + authenticityStatus:verified.
 * Never call it from an automated pipeline (see docs/daily-codex-editorial-task.md).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  checkPost,
  isPillarSlug,
  scaffoldPost,
  shipPost,
  slugify,
  type PostFormat,
} from "@/lib/content/post-workflow";
import { PILLAR_SLUGS } from "@/lib/pillars";

const BLOG_DIR = join(process.cwd(), "content", "blog");
const FORMATS: readonly PostFormat[] = ["article", "field_note", "model_note"];

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

function positional(args: string[]): string[] {
  return args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function fileFor(slug: string): string {
  const path = join(BLOG_DIR, `${slug.replace(/\.mdx$/, "")}.mdx`);
  if (!existsSync(path)) fail(`No post at content/blog/${slug}.mdx`);
  return path;
}

function cmdNew(args: string[]) {
  const [title] = positional(args);
  if (!title) fail('Usage: npm run post:new -- "Title" --pillar <slug> [--format article]');
  const pillar = flag(args, "pillar") ?? "rag-mlops";
  if (!isPillarSlug(pillar)) fail(`--pillar must be one of: ${PILLAR_SLUGS.join(", ")}`);
  const format = (flag(args, "format") ?? "article") as PostFormat;
  if (!FORMATS.includes(format)) fail(`--format must be one of: ${FORMATS.join(", ")}`);

  const slug = slugify(title);
  const path = join(BLOG_DIR, `${slug}.mdx`);
  if (existsSync(path)) fail(`content/blog/${slug}.mdx already exists.`);
  writeFileSync(path, scaffoldPost({ title, pillar, format, date: new Date(), dek: flag(args, "dek") }));
  console.log(`Created content/blog/${slug}.mdx (draft, origin: human, pending).`);
  console.log(`Write it, then: npm run post:check -- ${slug}`);
}

function report(slug: string): boolean {
  const result = checkPost(readFileSync(fileFor(slug), "utf8"), `content/blog/${slug}.mdx`);
  const status = result.errors.length ? "BLOCKED" : result.warnings.length ? "WARN" : "READY";
  console.log(`\n${status}  ${slug}  (${result.words} words, ${result.bolds} bold)`);
  for (const e of result.errors) console.log(`  ✗ ${e}`);
  for (const w of result.warnings) console.log(`  ! ${w}`);
  return result.errors.length === 0;
}

function cmdCheck(args: string[]) {
  const [slug] = positional(args);
  const slugs = slug
    ? [slug.replace(/\.mdx$/, "")]
    : readdirSync(BLOG_DIR).filter((f) => f.endsWith(".mdx")).map((f) => f.replace(/\.mdx$/, ""));
  if (slugs.length === 0) return console.log("No posts in content/blog yet. Start one: npm run post:new");
  const ok = slugs.map(report).every(Boolean);
  if (!ok) process.exit(1);
}

function cmdShip(args: string[]) {
  const [slug] = positional(args);
  const by = flag(args, "by");
  if (!slug || !by) fail('Usage: npm run post:ship -- <slug> --by "Your Name"');
  const path = fileFor(slug);
  report(slug);
  try {
    writeFileSync(path, shipPost(readFileSync(path, "utf8"), `content/blog/${slug}.mdx`, by, new Date()));
  } catch (error) {
    fail((error as Error).message);
  }
  console.log(`\nShipped ${slug}: draft:false, verified, reviewedBy "${by}".`);
  console.log("Next: npm run build && git commit && git push  →  then /admin → Repurpose for LinkedIn + X.");
}

const [command, ...rest] = process.argv.slice(2);
if (command === "new") cmdNew(rest);
else if (command === "check") cmdCheck(rest);
else if (command === "ship") cmdShip(rest);
else fail("Usage: npm run post:{new,check,ship}");

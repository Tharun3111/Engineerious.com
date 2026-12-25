#!/usr/bin/env node
/**
 * Trigger an ingestion or editorial cron against a running server.
 *
 *   npm run cron:news
 *   npm run cron:all
 *   BASE_URL=https://engineerious-xyz.vercel.app npm run cron:all
 *
 * Reads CRON_SECRET from .env.local / .env so you do not paste it into a shell
 * history. Exits non-zero if any adapter in the run failed — usable as a CI step.
 */
import { join } from "node:path";

const FEEDS = ["papers", "news", "models", "oss", "rank", "daily-digest", "daily-write", "edition"];

for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(join(process.cwd(), file)); // Never replaces a value that is already set.
  } catch {
    // No env file is fine: the value may come from the real environment.
  }
}

const target = process.argv[2] ?? "all";
const baseUrl = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const secret = process.env.CRON_SECRET;

if (!secret) {
  console.error("CRON_SECRET is not set. Add it to .env.local (see .env.example).");
  process.exit(1);
}

const feeds = target === "all" ? FEEDS : [target];
if (feeds.some((feed) => !FEEDS.includes(feed))) {
  console.error(`Unknown feed "${target}". Use one of: ${FEEDS.join(", ")}, all`);
  process.exit(1);
}

let failed = false;

for (const feed of feeds) {
  const url = `${baseUrl}/api/cron/${feed}`;
  console.log(`→ ${url}`);

  const started = Date.now();
  try {
    const res = await fetch(url, { headers: { authorization: `Bearer ${secret}` } });
    const { results = [], ...summary } = await res.json().catch(() => ({}));
    const seconds = ((Date.now() - started) / 1000).toFixed(1);

    // Each run reports its own fields, so print them as they are.
    if (res.ok) {
      console.log(`  ✓ (${seconds}s)`, JSON.stringify(summary));
    } else {
      failed = true;
      console.error(`  ✗ ${res.status} ${res.statusText} (${seconds}s)`, JSON.stringify(summary));
    }

    for (const result of results) {
      if (!result.ok) {
        failed = true;
        console.error(`    ✗ ${result.slug}: ${result.error}`);
      } else if (result.skipped) {
        console.log(`    – ${result.slug}: ${result.skipped}`);
      }
    }
  } catch (error) {
    failed = true;
    console.error(`  ✗ request failed: ${error.message}`);
  }
}

if (failed) process.exitCode = 1;

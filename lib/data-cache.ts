import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import { after } from "next/server";

/**
 * How long public database reads are kept. Public data changes only when a cron run or
 * an admin action changes it, and both clear these entries by tag, so this is a
 * backstop. A short lifetime is expensive: every expiry wakes the Neon database, which
 * then bills for at least five minutes. Pages still re-render more often than this, from
 * these entries, to keep "2 hours ago" labels right.
 */
export const DATA_CACHE_SECONDS = 86_400;

/**
 * Caches a database read inside Next, and reads directly in scripts and tests, where
 * there is no Next cache. Failures are never cached. Dates come back as ISO strings.
 */
export function cachedRead<T>(key: string[], tag: string, read: () => Promise<T>): Promise<T> {
  if (!process.env.NEXT_RUNTIME) return read();
  return unstable_cache(read, key, { revalidate: DATA_CACHE_SECONDS, tags: [tag] })();
}

/** Longer than any read here takes. */
const IN_FLIGHT_MS = 5_000;

/**
 * Takes public data down at once. A page that read the old rows just before the change
 * can still save them just after this runs, and they would then last a day, so it
 * clears a second time once any such read has finished.
 */
export function expireNow(tags: readonly string[], paths: readonly string[]): void {
  const clear = () => {
    for (const tag of tags) revalidateTag(tag, { expire: 0 });
    for (const path of paths) revalidatePath(path);
  };
  clear();
  after(async () => {
    await new Promise((resolve) => setTimeout(resolve, IN_FLIGHT_MS));
    clear();
  });
}

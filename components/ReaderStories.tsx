"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import { StoryFeed } from "@/components/StoryFeed";
import { useReader } from "@/components/useReader";
import { hasPreferences, type Reader } from "@/lib/reader";
import { notesFor, rankForReader, type ReaderFeed } from "@/lib/reader-feed";
import { getRole } from "@/lib/roles";
import { storyTopicLabel } from "@/lib/story-topics";

const list = new Intl.ListFormat("en");

function describeOrder({ role, topics }: Reader): string {
  const readers = role && `Ordered for ${getRole(role).readers}`;
  if (topics.length === 0) return `${readers}.`;
  const names = list.format(topics.map((topic) => storyTopicLabel(topic)!));
  return readers ? `${readers}, with more on ${names}.` : `Ordered with more on ${names}.`;
}

/**
 * The home page's stories. Everyone is sent the same top stories (`children`); a reader
 * who has chosen a role or topics gets them reordered here, in their own browser. Neither
 * list repeats a story already on the page (`shown`).
 */
export function ReaderStories({ count, shown, children }: { count: number; shown: readonly number[]; children: ReactNode }) {
  const reader = useReader();
  const personal = hasPreferences(reader);
  const [feed, setFeed] = useState<ReaderFeed | "failed" | null>(null);

  useEffect(() => {
    if (!personal || feed) return;
    const request = new AbortController();
    fetch("/api/reader-feed", { signal: request.signal })
      .then((response) => (response.ok ? (response.json() as Promise<ReaderFeed>) : Promise.reject(new Error(String(response.status)))))
      .then(setFeed)
      .catch(() => {
        if (!request.signal.aborted) setFeed("failed");
      });
    return () => request.abort();
  }, [personal, feed]);

  const picks = personal && feed !== null && feed !== "failed" 
    ? rankForReader({ ...feed, entries: feed.entries.filter(({ story }) => !shown.includes(story.id)) }, reader, count)
    : [];
  const ready = picks.length > 0;
  const status = !personal
    ? "Choose your role or topics, and stories that matter to you come first."
    : feed === null
      ? "Loading your stories…"
      : ready
        ? describeOrder(reader)
        : feed === "failed"
          ? "Your stories could not load, so these are the top stories."
          : "Your choice is saved. There are no stories to put in order yet.";

  return (
    <section aria-labelledby="top-stories-title">
      <h2 id="top-stories-title" className="font-display text-[24px] leading-[1.15] sm:text-[36px]">
        {ready ? "More stories for you" : "More top stories"}
      </h2>
      <p className="mb-5 mt-2 flex flex-wrap items-center gap-x-3 text-[16px] text-muted ">
        <span role="status">{status}</span>
        <Link href="/you" className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
          Choose topics
        </Link>
      </p>
      {ready ? (
        <StoryFeed
          feed={{ stories: picks.map(({ story }) => story), hasMore: false, error: null }}
          notes={reader.role ? notesFor(picks, [getRole(reader.role).audiences[0]]) : undefined}
          headingLevel="h3"
          emptyMessage=""
        />
      ) : (
        children
      )}
    </section>
  );
}

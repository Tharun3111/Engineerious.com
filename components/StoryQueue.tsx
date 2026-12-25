"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { errorMessage } from "@/lib/error-message";
import type { AdminStory } from "@/lib/story-queries";

/** News publishes without review, so this is the way to take a story down. */
export function StoryQueue({ stories, emptyMessage }: { stories: AdminStory[]; emptyMessage: string }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function change(story: AdminStory, path: string, body: Record<string, unknown>) {
    setBusyId(story.id);
    setError(null);
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `${response.status} ${response.statusText}`);
      }
      router.refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusyId(null);
    }
  }

  if (stories.length === 0) return <p className="text-[13.5px] text-muted">{emptyMessage}</p>;

  return (
    <div>
      {error && <p role="alert" className="mb-2 text-[13px] text-alarm">{error}</p>}
      <ul className="divide-y divide-rule">
        {stories.map((story) => (
          <li key={story.id} className="flex flex-wrap items-start gap-3 py-2">
            <div className="min-w-[12rem] flex-1">
              <p className={`text-[14.5px] ${story.hidden ? "text-muted line-through" : ""}`}>{story.title}</p>
              <p className="font-mono text-[12px] text-muted">
                {story.publisherCount} {story.publisherCount === 1 ? "publisher" : "publishers"}
                {story.hidden && " · hidden"}
                {story.explanation && ` · AI text ${story.explanation}`}
              </p>
            </div>
            {story.explanation && (
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => change(story, "/api/admin/explanations", { storyId: story.id, action: story.explanation === "hidden" ? "restore" : "hide" })}
                aria-label={`${story.explanation === "hidden" ? "Restore" : "Hide"} the AI text on ${story.title}`}
                className="btn btn-secondary btn-sm disabled:opacity-60"
              >
                {story.explanation === "hidden" ? "Restore AI text" : "Hide AI text"}
              </button>
            )}
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => change(story, "/api/admin/stories", { id: story.id, action: story.hidden ? "restore" : "hide" })}
              aria-label={`${story.hidden ? "Restore" : "Hide"} ${story.title}`}
              className="btn btn-secondary btn-sm disabled:opacity-60"
            >
              {story.hidden ? "Restore" : "Hide"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

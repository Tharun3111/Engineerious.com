"use client";

import Link from "next/link";
import { useRef } from "react";

import { RolePicker, TopicPicker } from "@/components/ReaderChoices";
import { useReader } from "@/components/useReader";
import { hasPreferences, NEW_READER, toggleSaved, updateReader } from "@/lib/reader";
import { getRole } from "@/lib/roles";

const HEADING = "font-display text-[21px] font-semibold";

/** Everything the site remembers about a reader, and the way to change or clear it. */
export function ReaderDesk() {
  const reader = useReader();
  const { role, saved } = reader;
  // A removed row takes its button with it, so keyboard focus needs somewhere to go.
  const savedHeading = useRef<HTMLHeadingElement>(null);

  return (
    <>
      <section aria-labelledby="your-role">
        <h2 id="your-role" className={HEADING}>What describes you?</h2>
        <p className="mb-4 mt-2 max-w-[58ch] text-[16px] leading-7 text-muted">Your home page puts stories for this role first and shows what each one means for you.</p>
        <RolePicker />
        {role && (
          <Link href={`/for/${role}`} className="mt-2 inline-flex min-h-11 items-center text-[16px] text-accent underline underline-offset-2">
            See AI news for {getRole(role).readers}
          </Link>
        )}
      </section>

      <section aria-labelledby="your-topics">
        <h2 id="your-topics" className={HEADING}>Topics you follow</h2>
        <p className="mb-4 mt-2 max-w-[58ch] text-[16px] leading-7 text-muted">Stories on these topics move up your home page. Big news still appears whatever you choose.</p>
        <TopicPicker />
      </section>

      <section aria-labelledby="your-saved">
        <h2 id="your-saved" ref={savedHeading} tabIndex={-1} className={HEADING}>Saved stories</h2>
        {saved.length === 0 ? (
          <p className="mt-2 max-w-[58ch] text-[16px] leading-7 text-muted">
            Nothing saved yet. Open a story in <Link href="/news" className="text-accent underline underline-offset-2">AI news</Link> and choose Save story.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-rule border-y border-rule">
            {saved.map((story) => (
              <li key={story.slug} className="flex items-center justify-between gap-4 py-2">
                <Link href={`/news/${story.slug}`} className="inline-flex min-h-11 min-w-0 items-center text-[16px] font-medium leading-6 [overflow-wrap:anywhere] hover:text-accent">{story.title}</Link>
                <button
                  type="button"
                  aria-label={`Remove ${story.title}`}
                  onClick={() => {
                    updateReader((current) => toggleSaved(current, story));
                    savedHeading.current?.focus();
                  }}
                  className="btn btn-secondary btn-sm shrink-0"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {(hasPreferences(reader) || saved.length > 0) && (
        <section aria-labelledby="your-data">
          <h2 id="your-data" className={HEADING}>Start again</h2>
          <p className="mb-4 mt-2 max-w-[58ch] text-[16px] leading-7 text-muted">This removes your role, topics, and saved stories from this browser. It cannot be undone.</p>
          <button
            type="button"
            onClick={() => {
              updateReader(() => NEW_READER);
              savedHeading.current?.focus();
            }}
            className="btn btn-secondary"
          >
            Clear everything
          </button>
        </section>
      )}
    </>
  );
}

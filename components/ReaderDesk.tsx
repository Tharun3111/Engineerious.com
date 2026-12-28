"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { RolePicker, TopicPicker } from "@/components/ReaderChoices";
import { useReader, useStorageRead } from "@/components/useReader";
import { hasPreferences, toggleSaved, updateReader, type Reader } from "@/lib/reader";
import { getRole } from "@/lib/roles";

const HEADING = "font-display text-[21px]";

/** Asks once more before removing something that cannot be brought back. */
function Remove({ label, warning, confirm, onConfirm }: { label: string; warning: string; confirm: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <button type="button" aria-expanded={asking} onClick={() => setAsking(!asking)} className="btn btn-secondary">{label}</button>
      {asking && (
        <>
          <p role="status" className="text-[16px]">{warning}</p>
          <button type="button" onClick={onConfirm} className="btn btn-primary">{confirm}</button>
        </>
      )}
    </li>
  );
}

/** Everything the site remembers about a reader, and the way to change or clear it. */
export function ReaderDesk() {
  const reader = useReader();
  const { role, saved, punched } = reader;
  const known = useStorageRead();
  // A removed row takes its button with it, so keyboard focus needs somewhere to go.
  const savedHeading = useRef<HTMLHeadingElement>(null);
  const change = (next: (current: Reader) => Reader) => {
    updateReader(next);
    savedHeading.current?.focus();
  };

  return (
    <>
      <section aria-labelledby="your-role">
        <h2 id="your-role" className={HEADING}>What describes you?</h2>
        <p className="mb-4 mt-2 max-w-[58ch] text-[16px] leading-7 text-muted">Your home page and calendar put stories for this role first and show the note written for it. Nothing is hidden, and you can change it at any time.</p>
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
        {!known ? (
          <p className="mt-2 text-[16px] leading-7 text-muted">Looking in this browser…</p>
        ) : saved.length === 0 ? (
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
                  onClick={() => change((current) => toggleSaved(current, story))}
                  className="btn btn-secondary btn-sm shrink-0"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {(hasPreferences(reader) || saved.length + punched.length > 0) && (
        <section aria-labelledby="your-data">
          <h2 id="your-data" className={HEADING}>Start again</h2>
          <p className="mb-4 mt-2 max-w-[58ch] text-[16px] leading-7 text-muted">Each of these is kept only in this browser, so removing one cannot be undone.</p>
          <ul className="space-y-3">
            {hasPreferences(reader) && (
              <Remove label="Reset role and topics" warning="Your home page goes back to the order everyone sees." confirm="Yes, reset" onConfirm={() => change((current) => ({ ...current, role: null, topics: [] }))} />
            )}
            {saved.length > 0 && (
              <Remove
                label="Delete saved stories"
                warning={`This deletes ${saved.length} saved ${saved.length === 1 ? "story" : "stories"}.`}
                confirm="Yes, delete"
                onConfirm={() => change((current) => ({ ...current, saved: [] }))}
              />
            )}
            {punched.length > 0 && (
              <Remove label="Forget days marked as read" warning="Every day on the calendar goes back to unread." confirm="Yes, forget" onConfirm={() => change((current) => ({ ...current, punched: [] }))} />
            )}
          </ul>
        </section>
      )}
    </>
  );
}

"use client";

import { useState } from "react";

import { useReader } from "@/components/useReader";
import { toggleRole, toggleSaved, toggleTopic, updateReader, type Reader, type SavedStory } from "@/lib/reader";
import { getRole, ROLES, type RoleSlug } from "@/lib/roles";
import { STORY_TOPICS, storyTopicLabel, type StoryTopic } from "@/lib/story-topics";

/** Runs a change, and says so when the browser will not keep it. */
export function useChange() {
  const [lost, setLost] = useState(false);
  const change = (next: (reader: Reader) => Reader) => setLost(!updateReader(next));
  const warning = lost && (
    <p role="alert" className="mt-2 text-[14px] text-muted">
      Your browser blocks storage for this site, so this choice lasts only until you close the page.
    </p>
  );
  return { change, warning };
}

function Choices<T extends string>({ label, options, chosen, topics, onToggle }: {
  label: string;
  options: readonly { slug: T; label: string }[];
  chosen: readonly T[];
  /** Whether each option is a topic, which has a colour. */
  topics?: boolean;
  onToggle: (slug: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const on = chosen.includes(option.slug);
        return (
          <button key={option.slug} type="button" aria-pressed={on} onClick={() => onToggle(option.slug)} data-topic={topics ? option.slug : undefined} className="chip">
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function RolePicker() {
  const { role } = useReader();
  const { change, warning } = useChange();
  return (
    <div>
      <Choices label="What describes you?" options={ROLES} chosen={role ? [role] : []} onToggle={(slug) => change((reader) => toggleRole(reader, slug))} />
      {warning}
    </div>
  );
}

export function TopicPicker() {
  const { topics } = useReader();
  const { change, warning } = useChange();
  return (
    <div>
      <Choices label="Topics you follow" topics options={STORY_TOPICS} chosen={topics} onToggle={(slug) => change((reader) => toggleTopic(reader, slug))} />
      {warning}
    </div>
  );
}

function Toggle({ on, labels, change }: { on: boolean; labels: { on: string; off: string }; change: (reader: Reader) => Reader }) {
  const { change: apply, warning } = useChange();
  return (
    <div>
      <button type="button" onClick={() => apply(change)} className="btn btn-secondary btn-sm">
        {on ? labels.on : labels.off}
      </button>
      {warning}
    </div>
  );
}

export function RoleToggle({ role }: { role: RoleSlug }) {
  const { readers } = getRole(role);
  return (
    <Toggle
      on={useReader().role === role}
      labels={{ on: "Stop using this for my home page", off: `Order my home page for ${readers}` }}
      change={(reader) => toggleRole(reader, role)}
    />
  );
}

export function FollowTopic({ topic }: { topic: StoryTopic }) {
  const label = storyTopicLabel(topic)!;
  return (
    <Toggle on={useReader().topics.includes(topic)} labels={{ on: `Unfollow ${label}`, off: `Follow ${label}` }} change={(reader) => toggleTopic(reader, topic)} />
  );
}

export function SaveStory({ story }: { story: SavedStory }) {
  return (
    <Toggle
      on={useReader().saved.some(({ slug }) => slug === story.slug)}
      labels={{ on: "Remove from saved", off: "Save story" }}
      change={(reader) => toggleSaved(reader, story)}
    />
  );
}

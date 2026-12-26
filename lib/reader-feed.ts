import { AUDIENCES, MIN_EXPLAINED, type ExplanationView } from "@/lib/explanations";
import { storyScore } from "@/lib/ranking";
import { getRole, type Role, type RoleSlug } from "@/lib/roles";
import type { StoryTopic } from "@/lib/story-topics";
import type { StoryView } from "@/lib/stories";

/** Shared with the browser, which does the ordering itself so choices stay on the device. */
export type StoryNotes = Pick<ExplanationView, "engineers" | "leaders" | "everyone">;
export type ReaderEntry = { story: StoryView; rankWeight: number; notes: StoryNotes | null };
export type ReaderFeed = { createdAt: string; entries: ReaderEntry[] };
export type Preferences = { role: RoleSlug | null; topics: readonly StoryTopic[] };

/**
 * A topic the reader follows counts for more than one we assume from their role.
 * Neither hides anything: big news still reaches everyone.
 */
const FOLLOWED_BOOST = 3;
const ROLE_BOOST = 2;

export function rankForReader({ createdAt, entries }: ReaderFeed, { role, topics }: Preferences, limit: number): ReaderEntry[] {
  const now = new Date(createdAt);
  const usual: readonly string[] = role ? getRole(role).topics : [];
  const about = (story: StoryView, list: readonly string[]) => story.topics.some((topic) => list.includes(topic));
  return entries
    .map((entry) => ({
      entry,
      rank:
        storyScore(entry.rankWeight, new Date(entry.story.firstPublishedAt), now) *
        (about(entry.story, topics) ? FOLLOWED_BOOST : 1) *
        (about(entry.story, usual) ? ROLE_BOOST : 1),
    }))
    .sort((a, b) => b.rank - a.rank || b.entry.story.id - a.entry.story.id)
    .slice(0, limit)
    .map(({ entry }) => entry);
}

export type StoryNote = { label: string; text: string };

/** The notes to print on each story's card, by story id. */
export function notesFor(entries: readonly ReaderEntry[], audiences: Role["audiences"]): Record<number, StoryNote[]> {
  return Object.fromEntries(
    entries.flatMap(({ story, notes }) =>
      notes ? [[story.id, audiences.map((key) => ({ label: AUDIENCES.find((audience) => audience.key === key)!.label, text: notes[key] }))]] : [],
    ),
  );
}

/** Two in the first row, then three rows of three. */
export const ROLE_PAGE_STORIES = 11;
export const storiesForRole = (feed: ReaderFeed, role: RoleSlug) => rankForReader(feed, { role, topics: [] }, ROLE_PAGE_STORIES);

/** Without enough notes a role page is only the news in another order, too thin for search engines. */
export const isIndexableRole = (feed: ReaderFeed, role: RoleSlug) => storiesForRole(feed, role).filter(({ notes }) => notes).length >= MIN_EXPLAINED;

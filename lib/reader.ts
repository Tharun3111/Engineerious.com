import { isRoleSlug, type RoleSlug } from "@/lib/roles";
import { STORY_TOPICS, type StoryTopic } from "@/lib/story-topics";

/**
 * What a reader told us about themselves. It is kept in their browser and nothing here
 * sends it anywhere: /privacy promises that, so keep it true.
 */
export const READER_KEY = "engineerious-reader";
export const MAX_SAVED = 100;

/** More than two months of days, longer than any calendar page. */
export const MAX_PUNCHED = 70;

export type SavedStory = { slug: string; title: string };
/** A day marked as read, and the role whose punch was used. */
export type Punch = { date: string; role: RoleSlug };
export type Reader = { role: RoleSlug | null; topics: StoryTopic[]; saved: SavedStory[]; punched: Punch[] };

export const NEW_READER: Reader = { role: null, topics: [], saved: [], punched: [] };

function isSaved(value: unknown): value is SavedStory {
  const { slug, title } = (value ?? {}) as Partial<Record<keyof SavedStory, unknown>>;
  return typeof slug === "string" && /^[a-z0-9-]{1,120}$/.test(slug) && typeof title === "string" && title.length > 0 && title.length <= 500;
}

function isPunch(value: unknown): value is Punch {
  const { date, role } = (value ?? {}) as Partial<Record<keyof Punch, unknown>>;
  return typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && isRoleSlug(role);
}

/** Anything can be in browser storage: an older format, an edit by hand, or damage. */
export function parseReader(raw: string | null): Reader {
  let value: unknown;
  try {
    value = JSON.parse(raw ?? "null");
  } catch {
    return NEW_READER;
  }
  const { role, topics, saved, punched } = (value ?? {}) as Partial<Record<keyof Reader, unknown>>;
  const stories = Array.isArray(saved) ? saved.filter(isSaved).map(({ slug, title }) => ({ slug, title })) : [];
  return {
    role: isRoleSlug(role) ? role : null,
    topics: Array.isArray(topics) ? STORY_TOPICS.map(({ slug }) => slug).filter((slug) => topics.includes(slug)) : [],
    saved: stories.filter((story, index) => stories.findIndex(({ slug }) => slug === story.slug) === index).slice(0, MAX_SAVED),
    punched: (Array.isArray(punched) ? punched.filter(isPunch) : []).map(({ date, role: by }) => ({ date, role: by })).slice(0, MAX_PUNCHED),
  };
}

/** Choosing the current role again clears it. */
export const toggleRole = (reader: Reader, role: RoleSlug): Reader => ({ ...reader, role: reader.role === role ? null : role });

export const chooseRole = (reader: Reader, role: RoleSlug): Reader => ({ ...reader, role });

export const toggleTopic = (reader: Reader, topic: StoryTopic): Reader => ({
  ...reader,
  topics: reader.topics.includes(topic) ? reader.topics.filter((other) => other !== topic) : [...reader.topics, topic],
});

/** Newest first. Past the limit the oldest is dropped. */
export const toggleSaved = (reader: Reader, story: SavedStory): Reader => {
  const others = reader.saved.filter(({ slug }) => slug !== story.slug);
  return { ...reader, saved: others.length < reader.saved.length ? others : [{ slug: story.slug, title: story.title }, ...others].slice(0, MAX_SAVED) };
};

/** Newest first, like saved stories. */
export const togglePunch = (reader: Reader, punch: Punch): Reader => {
  const others = reader.punched.filter(({ date }) => date !== punch.date);
  return { ...reader, punched: others.length < reader.punched.length ? others : [punch, ...others].slice(0, MAX_PUNCHED) };
};

export const hasPreferences = ({ role, topics }: Reader): boolean => role !== null || topics.length > 0;

const CHANGE = "engineerious-reader-change";
/** Used instead of storage once a write has failed, so choices still work until the page closes. */
let memory: string | null = null;
let last: { raw: string | null; reader: Reader } = { raw: null, reader: NEW_READER };

function readRaw(): string | null {
  if (memory !== null) return memory;
  try {
    return localStorage.getItem(READER_KEY);
  } catch {
    return null;
  }
}

/** The same object until something changes, as useSyncExternalStore requires. */
export function readReader(): Reader {
  const raw = readRaw();
  if (raw !== last.raw) last = { raw, reader: parseReader(raw) };
  return last.reader;
}

/** Applies a change, tells every component on the page, and reports whether it will last. */
export function updateReader(change: (reader: Reader) => Reader): boolean {
  const next = change(readReader());
  const raw = JSON.stringify(next);
  const isNew = next.saved.length + next.punched.length === 0 && !hasPreferences(next);
  try {
    if (isNew) localStorage.removeItem(READER_KEY);
    else localStorage.setItem(READER_KEY, raw);
    memory = null;
  } catch {
    memory = raw;
  }
  window.dispatchEvent(new Event(CHANGE));
  return memory === null;
}

export function subscribeToReader(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE, onChange);
  };
}

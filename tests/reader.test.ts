// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

import { hasPreferences, MAX_PUNCHED, MAX_SAVED, NEW_READER, parseReader, READER_KEY, readReader, subscribeToReader, togglePunch, toggleRole, toggleSaved, toggleTopic, updateReader } from "@/lib/reader";
import { isIndexableRole, notesFor, rankForReader, storiesForRole, type ReaderEntry, type ReaderFeed } from "@/lib/reader-feed";
import { getRole, isRoleSlug, ROLES } from "@/lib/roles";
import { makeStory } from "@/tests/explanation-fixtures";

const saved = (n: number) => ({ slug: `story-${n}-01234567`, title: `Story ${n}` });

describe("reading stored choices", () => {
  it.each([
    [null], [""], ["{"], ["null"], ["7"], ['"text"'], ["[]"], ["{}"],
    [JSON.stringify({ role: "boss", topics: "models", saved: { 0: saved(1) } })],
    [JSON.stringify({ role: ["engineer"], topics: ["nope", 3, null], saved: [null, 5, {}, { slug: "a" }, { slug: "../x", title: "X" }, { slug: "a", title: "" }, { slug: "a", title: "x".repeat(501) }, { slug: 1, title: "X" }] })],
  ])("treats %j as a new reader", (raw) => expect(parseReader(raw)).toEqual(NEW_READER));

  it("keeps what is valid, once each, and drops extra fields", () => {
    const raw = JSON.stringify({ role: "manager", topics: ["policy", "models", "policy", "x"], saved: [{ ...saved(1), html: "<b>" }, saved(2), saved(1)], punched: [{ date: "2026-12-25", role: "curious", x: 1 }, { date: "25 Dec", role: "curious" }, { date: "2026-12-25", role: "boss" }, null], other: 1 });
    expect(parseReader(raw)).toEqual({ role: "manager", topics: ["models", "policy"], saved: [saved(1), saved(2)], punched: [{ date: "2026-12-25", role: "curious" }] });
  });

  it("limits how many stories it keeps", () => {
    const many = Array.from({ length: MAX_SAVED + 5 }, (_, i) => saved(i));
    expect(parseReader(JSON.stringify({ saved: many })).saved).toEqual(many.slice(0, MAX_SAVED));
    const full = { ...NEW_READER, saved: many.slice(0, MAX_SAVED) };
    const next = toggleSaved(full, saved(999)).saved;
    expect([next.length, next[0], next.at(-1)]).toEqual([MAX_SAVED, saved(999), saved(MAX_SAVED - 2)]);
  });
});

describe("changing choices", () => {
  it("turns each one on and off", () => {
    const chosen = toggleSaved(toggleTopic(toggleRole(NEW_READER, "engineer"), "agents"), saved(1));
    expect(chosen).toEqual({ role: "engineer", topics: ["agents"], saved: [saved(1)], punched: [] });
    expect(toggleRole(chosen, "manager").role).toBe("manager");
    expect(toggleSaved(toggleTopic(toggleRole(chosen, "engineer"), "agents"), saved(1))).toEqual(NEW_READER);
  });

  it("punches a day once, newest first, and keeps about two months", () => {
    const punch = (day: number) => ({ date: new Date(Date.UTC(2026, 0, day)).toISOString().slice(0, 10), role: "manager" as const });
    const all = Array.from({ length: MAX_PUNCHED + 3 }, (_, i) => punch(i + 1)).reduce(togglePunch, NEW_READER);
    expect([all.punched.length, all.punched[0]]).toEqual([MAX_PUNCHED, punch(MAX_PUNCHED + 3)]);
    expect(togglePunch(togglePunch(NEW_READER, punch(1)), { ...punch(1), role: "engineer" })).toEqual(NEW_READER);
  });

  it("counts a role or a topic as a preference, but not a saved story", () => {
    expect([NEW_READER, { ...NEW_READER, saved: [saved(1)] }, { ...NEW_READER, role: "curious" as const }, { ...NEW_READER, topics: ["models" as const] }].map(hasPreferences)).toEqual([false, false, true, true]);
  });
});

describe("browser storage", () => {
  beforeEach(() => {
    updateReader(() => NEW_READER);
    localStorage.clear();
  });

  it("saves, tells listeners, and leaves nothing behind when cleared", () => {
    const heard = vi.fn();
    const stop = subscribeToReader(heard);
    expect(updateReader((reader) => toggleRole(reader, "engineer"))).toBe(true);
    expect(readReader()).toBe(readReader());
    expect(JSON.parse(localStorage.getItem(READER_KEY)!).role).toBe("engineer");
    window.dispatchEvent(new Event("storage"));
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    updateReader(() => NEW_READER);
    expect(heard).toHaveBeenCalledTimes(2);
    expect(localStorage.length).toBe(0);
  });

  it("sees a change made in another tab", () => {
    expect(readReader()).toEqual(NEW_READER);
    localStorage.setItem(READER_KEY, JSON.stringify({ role: "curious" }));
    expect(readReader().role).toBe("curious");
  });

  it("works for this page when storage is blocked, then recovers", () => {
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    expect(updateReader((reader) => toggleRole(reader, "manager"))).toBe(false);
    expect(readReader().role).toBe("manager");
    write.mockRestore();
    expect(updateReader((reader) => toggleTopic(reader, "policy"))).toBe(true);
    expect(parseReader(localStorage.getItem(READER_KEY))).toMatchObject({ role: "manager", topics: ["policy"] });
    const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(readReader()).toEqual(NEW_READER);
    read.mockRestore();
  });
});

describe("roles", () => {
  it("have unique addresses and complete wording", () => {
    expect(new Set(ROLES.map(({ slug }) => slug)).size).toBe(4);
    for (const role of ROLES) {
      expect(getRole(role.slug)).toBe(role);
      expect(role.next).toHaveLength(3);
    }
    expect([isRoleSlug("engineer"), isRoleSlug("ENGINEER"), isRoleSlug(null)]).toEqual([true, false, false]);
  });
});

describe("ordering stories for a reader", () => {
  const notes = { engineers: "For E", leaders: "For L", everyone: "For P" };
  const entry = (id: number, topics: string[], rankWeight = 5, explained = true): ReaderEntry => ({
    story: makeStory(id, { topics, firstPublishedAt: "2026-12-25T00:00:00.000Z" }), rankWeight, notes: explained ? notes : null,
  });
  const feed = (...entries: ReaderEntry[]): ReaderFeed => ({ createdAt: "2026-12-25T06:00:00.000Z", entries });
  const ids = (entries: ReaderEntry[]) => entries.map(({ story }) => story.id);
  const all = feed(entry(1, []), entry(2, ["business"]), entry(3, ["models"]), entry(4, ["hardware"]));

  it("puts followed topics above the role's usual ones, and both above the rest", () => {
    expect(ids(rankForReader(all, { role: null, topics: [] }, 9))).toEqual([4, 3, 2, 1]);
    expect(ids(rankForReader(all, { role: "manager", topics: [] }, 9))).toEqual([2, 4, 3, 1]);
    expect(ids(rankForReader(all, { role: "manager", topics: ["models"] }, 9))).toEqual([3, 2, 4, 1]);
    expect(ids(rankForReader(all, { role: "manager", topics: ["business"] }, 2))).toEqual([2, 4]);
  });

  it("still leads with much bigger news", () => {
    expect(ids(rankForReader(feed(entry(1, [], 40), entry(2, ["business"])), { role: "manager", topics: ["business"] }, 2))).toEqual([1, 2]);
  });

  it("prints the notes asked for, and none where there is no explanation", () => {
    expect(notesFor([entry(1, []), entry(2, [], 5, false)], ["leaders", "engineers"])).toEqual({ 1: [{ label: "For leaders", text: "For L" }, { label: "For engineers", text: "For E" }] });
  });

  it("offers a role page to search engines from three explained stories", () => {
    const thin = feed(entry(1, []), entry(2, []), entry(3, [], 5, false));
    expect([isIndexableRole(thin, "curious"), isIndexableRole(all, "curious")]).toEqual([false, true]);
    expect(storiesForRole(feed(...Array.from({ length: 20 }, (_, i) => entry(i + 1, []))), "curious")).toHaveLength(13);
  });
});

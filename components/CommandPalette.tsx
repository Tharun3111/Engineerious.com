"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

import { MAX_RESULTS, searchItems } from "@/lib/search";
import type { SearchItem, SearchItemKind } from "@/lib/search-index";

const KIND_LABELS = {
  writing: "Writing",
  daily: "Daily",
  signal: "AI signal",
  topic: "Topic",
  project: "Project",
  concept: "Concept",
  framework: "Framework",
  model: "Model note",
  story: "News",
  catalogue: "Model",
  paper: "Paper",
  repo: "Open source",
} satisfies Record<SearchItemKind, string>;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
const EDITABLE = 'input, textarea, select, [contenteditable="true"], [contenteditable="true"] *';

const never = () => () => undefined;
/** Both keys work everywhere; the hint names the one on this keyboard. */
const modifierKey = () => (/Mac|iP/.test(navigator.platform) ? "\u2318" : "Ctrl");

/**
 * Keyboard-first search. ⌘K / Ctrl+K or "/" opens it from anywhere on the
 * site (except while typing in another field); arrow keys navigate, Enter
 * opens, Escape closes.
 *
 * This is table stakes for "tool, not magazine" — Linear, Raycast and Vercel
 * all have it — so it isn't the design's signature (see ScopeBlock for that),
 * but a personal teaching site with none of the polish this implies would
 * read as a template regardless of colour or type.
 *
 * Index loads lazily on first open from /api/search, not bundled at build
 * time — keeps the client bundle flat regardless of how many posts exist.
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SearchItem[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const listboxId = useId();
  const modifier = useSyncExternalStore(never, modifierKey, () => "Ctrl");
  const router = useRouter();

  const close = useCallback(() => {
    setOpen(false);
    window.setTimeout(() => {
      const target = restoreFocusRef.current;
      (target?.isConnected ? target : triggerRef.current)?.focus();
    }, 0);
  }, []);

  const openPalette = useCallback(() => {
    const focused = document.activeElement;
    restoreFocusRef.current = focused instanceof HTMLElement && focused.matches(FOCUSABLE) ? focused : triggerRef.current;
    setQuery("");
    setActive(0);
    setLoadError(false);
    setOpen(true);

    if (items === null) {
      fetch("/api/search")
        .then((res) => {
          if (!res.ok) throw new Error("Search index unavailable");
          return res.json();
        })
        .then((data: SearchItem[]) => setItems(data))
        .catch(() => setLoadError(true));
    }
  }, [items]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Focus after the panel mounts, not on the same tick it's requested.
    const id = window.setTimeout(() => inputRef.current?.focus(), 10);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(id);
    };
  }, [open]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const typing = event.target instanceof Element && event.target.matches(EDITABLE);

      if ((event.key === "k" || event.key === "K") && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        if (open) close();
        else openPalette();
      } else if (event.key === "/" && !typing && !open) {
        event.preventDefault();
        openPalette();
      } else if (event.key === "Escape" && open) {
        close();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close, openPalette]);

  const matches = useMemo(() => searchItems(items ?? [], query), [items, query]);
  const filtered = matches.slice(0, MAX_RESULTS);
  const activeIndex = Math.max(0, Math.min(active, filtered.length - 1));
  const optionId = (index: number) => `${listboxId}-option-${index}`;

  function moveTo(index: number) {
    setActive(index);
    document.getElementById(optionId(index))?.scrollIntoView({ block: "nearest" });
  }

  function go(item: SearchItem) {
    close();
    // router.push scrolls to an anchor but never matches :target, which marks the row on arrival.
    if (item.href.includes("#")) window.location.assign(item.href);
    else router.push(item.href);
  }

  function onInputKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveTo(Math.max(0, Math.min(activeIndex + 1, filtered.length - 1)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveTo(Math.max(activeIndex - 1, 0));
    } else if (event.key === "Enter" && filtered[activeIndex]) {
      event.preventDefault();
      go(filtered[activeIndex]);
    }
  }

  function trapFocus(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab") return;
    if (event.shiftKey && document.activeElement === closeRef.current) {
      event.preventDefault();
      inputRef.current?.focus();
    } else if (!event.shiftKey && document.activeElement === inputRef.current) {
      event.preventDefault();
      closeRef.current?.focus();
    }
  }

  const hasResults = filtered.length > 0;
  let message: string | null = null;
  if (loadError) message = "Search is unavailable right now. Close this panel and try again.";
  else if (items === null) message = "Loading search index…";
  else if (!hasResults) message = `Nothing matches “${query}”.`;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={openPalette}
        className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 nav-tool text-[14px] font-semibold lg:px-3"
        aria-label="Search Engineerious"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        {/* Full label + kbd hint from lg up; icon-only below that so the nav row
            wraps on its own terms instead of squeezing this into "S…". */}
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-4 w-4 lg:hidden" aria-hidden>
          <circle cx="9" cy="9" r="6" />
          <path d="m17 17-4.3-4.3" strokeLinecap="round" />
        </svg>
        <span className="hidden lg:inline">Search&hellip;</span>
        <span className="hidden shrink-0 items-center gap-1 lg:flex">
          <span className="kbd">{modifier}</span>
          <span className="kbd">K</span>
        </span>
      </button>

      {open && (
        <>
          <div className="cmdk-scrim" onClick={close} aria-hidden />
          <div
            className="cmdk-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${listboxId}-title`}
            onKeyDown={trapFocus}
          >
            <div className="cmdk-head">
              <label id={`${listboxId}-title`} htmlFor={`${listboxId}-input`}>
                Search Engineerious
              </label>
              <button ref={closeRef} type="button" onClick={close} className="cmdk-close">
                Close
              </button>
            </div>
            <input
              id={`${listboxId}-input`}
              ref={inputRef}
              className="cmdk-input"
              placeholder="Search news, models, papers&hellip;"
              autoComplete="off"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={hasResults}
              aria-controls={hasResults ? listboxId : undefined}
              aria-activedescendant={hasResults ? optionId(activeIndex) : undefined}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={onInputKey}
            />
            <p className={message ? "cmdk-empty" : "sr-only"} role="status">{message}</p>
            {hasResults && (
              <ul id={listboxId} className="cmdk-list" role="listbox" aria-label="Search results">
                {filtered.map((item, i) => (
                  <li
                    key={item.id}
                    id={optionId(i)}
                    className="cmdk-item"
                    role="option"
                    aria-selected={i === activeIndex}
                    data-active={i === activeIndex}
                    // Not mouseenter: that also fires when the arrow keys scroll the list under a still pointer.
                    onMouseMove={() => setActive(i)}
                    onClick={() => go(item)}
                  >
                    <span className="t">{item.title}</span>
                    <span className="g">
                      {KIND_LABELS[item.kind]}
                      {item.label ? `, ${item.label}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="cmdk-foot">
              <span className="hint">&uarr;&darr; navigate</span>
              <span className="hint">&crarr; open</span>
              <span className="hint">esc close</span>
              <span className="ml-auto" aria-live="polite">
                {items === null ? "" : matches.length > MAX_RESULTS ? `First ${MAX_RESULTS} of ${matches.length}` : `${matches.length} of ${items.length}`}
              </span>
            </div>
          </div>
        </>
      )}
    </>
  );
}

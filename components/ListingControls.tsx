"use client";

import { useState } from "react";
import { errorMessage } from "@/lib/error-message";

/** Takes one paper or project off the site, or puts it back. */
export function ListingControls() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { submitter } = event.nativeEvent as SubmitEvent;
    const target = String(new FormData(event.currentTarget).get("target"));
    const action = (submitter as HTMLButtonElement | null)?.value === "restore" ? "restore" : "hide";
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/listings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, target }),
      });
      const body = (await response.json().catch(() => ({}))) as { title?: string; error?: string };
      if (!response.ok) throw new Error(body.error ?? `${response.status} ${response.statusText}`);
      setMessage({ text: `${body.title} is ${action === "hide" ? "off the site" : "back on the site"}.`, failed: false });
    } catch (cause) {
      setMessage({ text: errorMessage(cause), failed: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send} aria-label="Take down a paper or project">
      <div className="flex flex-wrap gap-2">
        <input name="target" required minLength={3} maxLength={300} aria-label="Paper or project" placeholder="2612.39766 or owner/project" className="field min-w-0 flex-1" />
        <button type="submit" value="hide" disabled={busy} className="btn btn-secondary disabled:opacity-60">Take down</button>
        <button type="submit" value="restore" disabled={busy} className="btn btn-secondary disabled:opacity-60">Put back</button>
      </div>
      {message && (
        <p role={message.failed ? "alert" : "status"} className={`mt-2 text-[13.5px] ${message.failed ? "text-alarm" : "text-muted"}`}>{message.text}</p>
      )}
    </form>
  );
}

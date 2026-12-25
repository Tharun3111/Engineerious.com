"use client";

import { useReader } from "@/components/useReader";
import { AUDIENCES, type ExplanationView } from "@/lib/explanations";
import { getRole } from "@/lib/roles";

/** The same news for each kind of reader, with the reader's own version first. */
export function AudienceNotes({ explanation }: { explanation: Pick<ExplanationView, (typeof AUDIENCES)[number]["key"]> }) {
  const { role } = useReader();
  const first: readonly string[] = role ? getRole(role).audiences : [];
  const place = (key: string) => (first.includes(key) ? first.indexOf(key) : first.length);
  return (
    <dl className="divide-y divide-rule border-y border-rule">
      {[...AUDIENCES].sort((a, b) => place(a.key) - place(b.key)).map(({ key, label }) => (
        <div key={key} className="grid gap-1 py-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-6">
          <dt className="text-[14.5px] font-semibold leading-7">{label}</dt>
          <dd className="text-[16px] leading-7">{explanation[key]}</dd>
        </div>
      ))}
    </dl>
  );
}

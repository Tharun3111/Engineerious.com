"use client";

import { useChange } from "@/components/ReaderChoices";
import { useCalendarRole } from "@/components/useCalendarRole";
import { chooseRole } from "@/lib/reader";
import { ROLES } from "@/lib/roles";

/** One role is always on, unlike the picker on /you, because the calendar needs one. */
export function RoleTabs({ label }: { label: string }) {
  const role = useCalendarRole();
  const { change, warning } = useChange();
  return (
    <div className="w-full shrink-0 sm:w-auto">
      <div role="group" aria-label={label} className="switch">
        {ROLES.map(({ slug, label: name }) => (
          <button key={slug} type="button" aria-pressed={slug === role} onClick={() => change((reader) => chooseRole(reader, slug))}>{name}</button>
        ))}
      </div>
      {warning}
    </div>
  );
}

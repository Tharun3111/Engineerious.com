import Link from "next/link";

import { AiLabel } from "@/components/Explanation";
import { RoleShape } from "@/components/RoleShape";
import { activeDates, noteFor, storiesOn, type CalendarData, type CalendarStory } from "@/lib/calendar";
import { cutFor } from "@/lib/day-paper";
import { ROLES, type Role } from "@/lib/roles";

type Reading = { audience: string; roles: Role[]; note: string | null };
type Group = { story: CalendarStory; readings: Reading[] };

const list = new Intl.ListFormat("en");

/** The same headline is printed once, and so is a note that two roles share. */
export function groupByStory(calendar: CalendarData, date: string): Group[] {
  const groups: Group[] = [];
  for (const role of ROLES) {
    const [story] = storiesOn(calendar, date, role.slug);
    const audience = role.audiences[0];
    let group = groups.find((other) => other.story.id === story.id);
    if (!group) groups.push((group = { story, readings: [] }));
    const reading = group.readings.find((other) => other.audience === audience);
    if (reading) reading.roles.push(role);
    else group.readings.push({ audience, roles: [role], note: noteFor(story, role.slug) });
  }
  return groups;
}

/** The newest day as each role sees it: the whole idea of the site in one row. */
export function FourJobs({ calendar }: { calendar: CalendarData }) {
  const dates = activeDates(calendar, "engineer");
  const date = dates[dates.length - 1];
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(new Date(date));
  return (
    <section aria-labelledby="four-jobs-title">
      <h2 id="four-jobs-title" className="font-display text-[30px] leading-[1.05] sm:text-[48px]">One {weekday}, four jobs</h2>
      <p className="mt-3 max-w-[58ch] text-[16px] leading-7 text-muted sm:text-[18px]">The same day of news, and what each person needed from it.</p>
      <ul className="mt-7 flex flex-col gap-4 lg:flex-row">
        {groupByStory(calendar, date).map(({ story, readings }) => (
          <li key={story.id} className="card flex min-w-0 flex-col overflow-hidden lg:basis-0" style={{ flexGrow: readings.length }}>
            <h3 data-topic={cutFor([story]).paper} className="paper font-display text-balance p-5 text-[21px] leading-[1.15] sm:px-7 sm:py-6 sm:text-[24px]">
              <Link href={`/news/${story.slug}`} className="hover:text-accent">{story.title}</Link>
            </h3>
            <div className="flex flex-1 flex-col divide-y divide-rule lg:flex-row lg:divide-x lg:divide-y-0">
              {readings.map(({ audience, roles, note }) => (
                <div key={audience} className="flex-1 p-5 sm:p-7">
                  <h4 className="flex items-center gap-2 text-[16px] font-semibold leading-snug">
                    {roles.map(({ slug }) => <RoleShape key={slug} role={slug} className="h-4 w-4 shrink-0 fill-current" />)}
                    For {list.format(roles.map(({ readers }) => readers))}
                  </h4>
                  {note ? (
                    <>
                      <p className="mb-3 mt-2.5 text-[16px] leading-[1.55]">{note}</p>
                      <AiLabel />
                    </>
                  ) : (
                    <p className="mt-2.5 text-[16px] leading-[1.55] text-muted">No note written yet. Open the story for the original reports.</p>
                  )}
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

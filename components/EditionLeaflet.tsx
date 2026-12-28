import Link from "next/link";

import { AiLabel } from "@/components/Explanation";
import { TopicTags } from "@/components/TopicTags";
import { cutFor } from "@/lib/day-paper";
import type { Edition } from "@/lib/explanation-queries";

/** An automatic edition, folded into one panel a story. */
export function EditionLeaflet({ edition }: { edition: Edition }) {
  return (
    <ol className="leaflet" tabIndex={0} aria-label="Stories in this edition">
      {edition.stories.map(({ story, explanation }) => (
        <li key={story.id} data-topic={cutFor([story]).paper} className="paper">
          <TopicTags topics={story.topics.slice(0, 1)} />
          <h3 className="font-display mt-3 text-pretty text-[21px] leading-[1.18]">
            <Link href={`/news/${story.slug}`} className="hover:underline">{story.title}</Link>
          </h3>
          <p className="mt-3 text-[16px] leading-[1.5]">{explanation ? explanation.whyItMatters : story.excerpt}</p>
          {explanation && <p className="mt-3"><AiLabel /></p>}
        </li>
      ))}
    </ol>
  );
}

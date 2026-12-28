import Link from "next/link";

import { AiLabel } from "@/components/Explanation";
import { TopicTags } from "@/components/TopicTags";
import type { EditionStory } from "@/lib/explanation-queries";

/** Stories from an edition, for a page that links to the whole of it. */
export function EditionPreview({ stories }: { stories: readonly EditionStory[] }) {
  return (
    <ol className="grid gap-5 lg:auto-cols-fr lg:grid-flow-col lg:gap-6" aria-label="Stories in this edition">
      {stories.map(({ story, explanation }) => (
        <li key={story.id} className="card card-hover story">
          <TopicTags topics={story.topics.slice(0, 1)} />
          <h3 className="font-display mt-3 text-pretty text-[18px] leading-[1.3] sm:text-[21px]">
            <Link href={`/news/${story.slug}`} className="after:absolute after:inset-0 after:content-[''] hover:text-accent">{story.title}</Link>
          </h3>
          <p className="mb-4 mt-2.5 line-clamp-4 text-[16px] leading-6 text-muted">{explanation ? explanation.whyItMatters : story.excerpt}</p>
          {explanation && <p className="mt-auto"><AiLabel /></p>}
        </li>
      ))}
    </ol>
  );
}

import { notFound } from "next/navigation";

import { SHARE_CARD_SIZE, shareCard } from "@/lib/share-card";
import { getStory } from "@/lib/story-queries";
import { storyTopicLabel } from "@/lib/story-topics";

export const alt = "An AI news story on Engineerious";
export const size = SHARE_CARD_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { story, error } = await getStory((await params).slug);
  if (error) throw new Error("The story could not be read.");
  if (!story) notFound();
  const topics = story.topics.flatMap((topic) => storyTopicLabel(topic) ?? []).join(" / ");
  return shareCard({
    badge: "AI NEWS",
    kicker: topics.toUpperCase() || "STORY",
    title: story.title,
    foot: story.coverage.length === 1 ? `Reported by ${story.lead.publisher}` : `${story.coverage.length} reports in one place`,
  });
}

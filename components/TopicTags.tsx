import { storyTopicLabel } from "@/lib/story-topics";

/** A story's topics, each in the colour it has everywhere on the site. */
export function TopicTags({ topics }: { topics: readonly string[] }) {
  const known = topics.flatMap((slug) => {
    const label = storyTopicLabel(slug);
    return label ? [{ slug, label }] : [];
  });
  if (known.length === 0) return null;
  return (
    <ul aria-label="Topics" className="flex flex-wrap gap-1.5">
      {known.map(({ slug, label }) => (
        <li key={slug} data-topic={slug} className="topic-tag">{label}</li>
      ))}
    </ul>
  );
}
